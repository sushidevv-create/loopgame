// Runs the real migration in an in-memory Postgres and checks who can read and write what.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const A = "11111111-1111-1111-1111-111111111111";
const B = "22222222-2222-2222-2222-222222222222";

// exposeAll: mimic projects created with "expose new tables automatically" switched on.
async function setup({ exposeAll = false } = {}) {
  const db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth; grant usage on schema auth to anon, authenticated, service_role;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.uid', true), '')::uuid $$;
    grant execute on function auth.uid() to anon, authenticated, service_role;
    create publication supabase_realtime;
    create schema cron;
    create function cron.schedule(name text, sched text, cmd text) returns bigint language sql as $$ select 1::bigint $$;
    revoke all on schema public from public;
    alter default privileges in schema public revoke execute on functions from public;
  `);
  if (exposeAll) {
    await db.exec(`
      grant usage on schema public to anon, authenticated;
      alter default privileges in schema public grant all on tables to anon, authenticated;
      alter default privileges in schema public grant all on sequences to anon, authenticated;
      alter default privileges in schema public grant execute on functions to anon, authenticated;
    `);
  }
  // Run every migration in order, as on a fresh project.
  const dir = new URL("../migrations/", import.meta.url);
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith(".sql")).sort()) {
    const sql = fs.readFileSync(new URL(f, dir), "utf8").replace("create extension if not exists pg_cron;", "");
    await db.exec(sql);
  }
  await db.exec(`insert into auth.users values ('${A}'), ('${B}');`);
  return db;
}

async function as(db, role, uid, q) {
  await db.exec(`reset role; set request.jwt.uid = '${uid}'; set role ${role}`);
  try {
    return (await db.query(q)).rows;
  } finally {
    await db.exec("reset role");
  }
}

const denied = (p) => assert.rejects(p, /permission denied/);

test("migration runs and new riders get a profile", async () => {
  const db = await setup();
  const rows = (await db.query("select username, onboarded, color from profiles order by username")).rows;
  assert.equal(rows.length, 2);
  assert.equal(rows[0].onboarded, false);
  // New riders get the bright colours from the app's picker (latest palette migration wins).
  for (const r of rows) assert.ok(["#C6F432", "#FF8A4C", "#5AA9FF", "#A78BFA", "#F472B6", "#2DD4BF"].includes(r.color), r.color);
});

test("signed-in riders can use the game functions", async () => {
  const db = await setup();
  await db.exec(`insert into hex_ownership (round_date,h3,owner,lat,lng,boundary) select today_utc(),'t'||g,'${A}',52,4,'[]' from generate_series(1,5) g`);
  assert.equal((await as(db, "authenticated", A, "select * from get_hexes(51,3,53,5)")).length, 5);
  assert.equal((await as(db, "authenticated", A, "select * from get_today_leaderboard()"))[0].points, 100);
  assert.equal(Number((await as(db, "authenticated", A, "select * from get_my_today()"))[0].hexes), 5);
  const club = (await as(db, "authenticated", A, "select * from create_club('Test Club')"))[0];
  await as(db, "authenticated", B, `select * from join_club('${club.code.toUpperCase()}')`);
  assert.equal((await as(db, "authenticated", B, `select * from get_club_today('${club.id}')`)).length, 2);
  assert.equal((await as(db, "authenticated", B, `select * from get_club_season('${club.id}')`)).length, 2);
});

test("riders can only edit their own name, colour and onboarding flag", async () => {
  const db = await setup();
  assert.equal((await as(db, "authenticated", A, `update profiles set username='anna', onboarded=true where id='${A}' returning id`)).length, 1);
  assert.equal((await as(db, "authenticated", A, `update profiles set username='hijack' where id='${B}' returning id`)).length, 0);
  await denied(as(db, "authenticated", A, `update profiles set created_at=now() where id='${A}'`));
});

test("private data stays private", async () => {
  const db = await setup();
  for (const t of ["ride_points", "feedback", "clubs", "club_members"]) await denied(as(db, "authenticated", A, `select * from ${t}`));
  await denied(as(db, "authenticated", A, `insert into hex_ownership (round_date,h3,owner,lat,lng,boundary) values (today_utc(),'x','${A}',1,1,'[]')`));
  await denied(as(db, "authenticated", A, "select close_round(today_utc())"));
  await db.exec(`insert into rides (user_id) values ('${A}'), ('${B}')`);
  assert.equal((await as(db, "authenticated", A, "select * from rides")).length, 1); // only their own
  const club = (await as(db, "authenticated", A, "select * from create_club('Secret Club')"))[0];
  assert.equal((await as(db, "authenticated", B, `select * from get_club_today('${club.id}')`)).length, 0); // not a member
});

test("anonymous visitors only get the invite preview", async () => {
  const db = await setup();
  await denied(as(db, "anon", "", "select * from profiles"));
  await denied(as(db, "anon", "", "select * from get_hexes(0,0,1,1)"));
  await denied(as(db, "anon", "", "select * from create_club('x club')"));
  const club = (await as(db, "authenticated", A, "select * from create_club('Open Club')"))[0];
  assert.equal((await as(db, "anon", "", `select * from club_preview('${club.code}')`))[0].name, "Open Club");
});

test("projects that expose new tables automatically are locked down too", async () => {
  const db = await setup({ exposeAll: true });
  for (const t of ["ride_points", "feedback", "clubs", "club_members"]) await denied(as(db, "authenticated", A, `select * from ${t}`));
  await denied(as(db, "anon", "", "select * from profiles"));
  await denied(as(db, "anon", "", "select * from ride_points"));
  await denied(as(db, "authenticated", A, `delete from hex_ownership`));
  await denied(as(db, "authenticated", A, `update profiles set created_at=now() where id='${A}'`));
  assert.equal((await as(db, "authenticated", A, "select * from get_hexes(0,0,1,1)")).length, 0);
  await db.exec("create table public.later_table (x int)");
  await denied(as(db, "anon", "", "select * from later_table"));
});

test("the server role can write rides, points and feedback", async () => {
  const db = await setup();
  const ride = (await as(db, "service_role", "", `insert into rides (user_id) values ('${A}') returning id`))[0];
  await as(db, "service_role", "", `insert into ride_points (ride_id,lat,lng,t) values ('${ride.id}',1,1,1)`);
  await as(db, "service_role", "", `insert into feedback (user_id, message) values ('${A}', 'hello there')`);
});

test("bike and on-foot are separate games", async () => {
  const db = await setup();
  await db.exec(`insert into hex_ownership (round_date,sport,h3,owner,lat,lng,boundary) select today_utc(),'bike','b'||g,'${A}',52,4,'[]' from generate_series(1,5) g`);
  await db.exec(`insert into hex_ownership (round_date,sport,h3,owner,lat,lng,boundary) select today_utc(),'foot','f'||g,'${B}',52,4,'[]' from generate_series(1,3) g`);
  // The same hexagon can be held by different riders on the two maps.
  await db.exec(`insert into hex_ownership (round_date,sport,h3,owner,lat,lng,boundary) values (today_utc(),'foot','b1','${B}',52,4,'[]')`);
  assert.equal((await as(db, "authenticated", A, "select * from get_hexes(51,3,53,5)")).length, 5);
  assert.equal((await as(db, "authenticated", A, "select * from get_hexes(51,3,53,5,'foot')")).length, 4);
  const bike = await as(db, "authenticated", A, "select * from get_today_leaderboard()");
  const foot = await as(db, "authenticated", A, "select * from get_today_leaderboard(p_sport => 'foot')");
  assert.deepEqual(bike.map((r) => r.user_id), [A]);
  assert.deepEqual(foot.map((r) => r.user_id), [B]);
  assert.equal(Number((await as(db, "authenticated", B, "select * from get_my_today('foot')"))[0].hexes), 4);
  assert.equal(Number((await as(db, "authenticated", B, "select * from get_my_today()"))[0].hexes), 0);
  await assert.rejects(db.exec(`insert into hex_ownership (round_date,sport,h3,owner,lat,lng,boundary) values (today_utc(),'car','x','${A}',1,1,'[]')`));
});

test("closing a round awards each sport's top 10", async () => {
  const db = await setup();
  await db.exec(`insert into hex_ownership (round_date,sport,h3,owner,lat,lng,boundary) select today_utc()-1,'bike','y'||g,'${A}',1,1,'[]' from generate_series(1,3) g`);
  await db.exec(`insert into hex_ownership (round_date,sport,h3,owner,lat,lng,boundary) select today_utc()-1,'foot','y'||g,'${A}',1,1,'[]' from generate_series(1,2) g`);
  assert.equal((await db.query("select close_round(today_utc()-1) as n")).rows[0].n, 2);
  const rows = (await db.query("select sport, points, hexes from points_ledger order by sport")).rows;
  assert.deepEqual(rows.map((r) => [r.sport, r.points, r.hexes]), [["bike", 100, 3], ["foot", 100, 2]]);
});

test("closing a round awards points once", async () => {
  const db = await setup();
  await db.exec(`insert into hex_ownership (round_date,h3,owner,lat,lng,boundary) select today_utc()-1,'y'||g,'${B}',1,1,'[]' from generate_series(1,3) g`);
  assert.equal((await db.query("select close_round(today_utc()-1) as n")).rows[0].n, 1);
  assert.equal((await db.query("select close_round(today_utc()-1) as n")).rows[0].n, 0);
});

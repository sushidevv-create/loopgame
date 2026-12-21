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
  // Onboarding needs a year of birth first (the age check can't be skipped).
  await assert.rejects(as(db, "authenticated", A, `update profiles set username='anna', onboarded=true where id='${A}'`), /year you were born/);
  await as(db, "authenticated", A, "select set_birth_year(1990)");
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
  await as(db, "service_role", "", `insert into ride_points (ride_id,lat,lng,t,steps) values ('${ride.id}',1,1,2,120)`);
  await assert.rejects(as(db, "service_role", "", `insert into ride_points (ride_id,lat,lng,t,steps) values ('${ride.id}',1,1,3,-5)`), /check constraint/);
  await denied(as(db, "authenticated", A, "select steps from ride_points"));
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

test("clubs: public listing, join requests and owner controls", async () => {
  const db = await setup();
  const C = "33333333-3333-3333-3333-333333333333";
  await db.exec(`insert into auth.users values ('${C}');`);
  const club = (await as(db, "authenticated", A, "select * from create_club('Open Riders')"))[0];
  const list = (uid) => as(db, "authenticated", uid, "select * from list_public_clubs()");

  // Private by default: not listed, and requests are refused.
  assert.equal((await list(B)).length, 0);
  await assert.rejects(as(db, "authenticated", B, `select request_join_club('${club.id}')`), /isn't taking requests/);

  // Only the owner can list it publicly.
  await assert.rejects(as(db, "authenticated", B, `select set_club_public('${club.id}', true)`), /Only the club owner/);
  await as(db, "authenticated", A, `select set_club_public('${club.id}', true)`);
  const seen = await list(B);
  assert.equal(seen.length, 1);
  assert.equal(seen[0].name, "Open Riders");
  assert.equal(seen[0].requested, false);
  assert.equal((await list(A)).length, 0, "members don't see their own club in the list");
  assert.equal((await as(db, "authenticated", B, "select * from list_public_clubs('wheel')")).length, 0, "search filters by name");

  // B asks; the owner sees the request; others can't.
  await as(db, "authenticated", B, `select request_join_club('${club.id}')`);
  assert.equal((await list(B))[0].requested, true);
  assert.equal((await as(db, "authenticated", A, "select * from get_my_clubs()"))[0].requests, 1);
  assert.equal((await as(db, "authenticated", A, `select * from get_join_requests('${club.id}')`)).length, 1);
  assert.equal((await as(db, "authenticated", C, `select * from get_join_requests('${club.id}')`)).length, 0);
  await assert.rejects(as(db, "authenticated", C, `select answer_join_request('${club.id}', '${B}', true)`), /Only the club owner/);

  // Accept: B is a member, the request is gone, and B can see the board.
  await as(db, "authenticated", A, `select answer_join_request('${club.id}', '${B}', true)`);
  assert.equal((await as(db, "authenticated", B, "select * from get_my_clubs()")).length, 1);
  assert.equal((await as(db, "authenticated", A, `select * from get_join_requests('${club.id}')`)).length, 0);
  assert.equal((await as(db, "authenticated", B, `select * from get_club_members('${club.id}')`)).length, 2);
  assert.equal((await as(db, "authenticated", C, `select * from get_club_members('${club.id}')`)).length, 0, "non-members can't list members");

  // Decline: C asks, owner declines, C is not a member.
  await as(db, "authenticated", C, `select request_join_club('${club.id}')`);
  await as(db, "authenticated", A, `select answer_join_request('${club.id}', '${C}', false)`);
  assert.equal((await as(db, "authenticated", C, "select * from get_my_clubs()")).length, 0);

  // Cancel, and going private clears waiting requests.
  await as(db, "authenticated", C, `select request_join_club('${club.id}')`);
  await as(db, "authenticated", C, `select cancel_join_request('${club.id}')`);
  assert.equal((await list(C))[0].requested, false);
  await as(db, "authenticated", C, `select request_join_club('${club.id}')`);
  await as(db, "authenticated", A, `select set_club_public('${club.id}', false)`);
  assert.equal((await db.query("select count(*)::int n from club_join_requests")).rows[0].n, 0);

  // Owner: rename, new invite code (old one stops working), remove a member (not themselves).
  await as(db, "authenticated", A, `select rename_club('${club.id}', '  Night Riders ')`);
  assert.equal((await as(db, "authenticated", A, "select * from get_my_clubs()"))[0].name, "Night Riders");
  const code = (await as(db, "authenticated", A, `select reset_club_code('${club.id}') as c`))[0].c;
  assert.notEqual(code, club.code);
  await assert.rejects(as(db, "authenticated", C, `select * from join_club('${club.code}')`), /isn't valid/);
  await as(db, "authenticated", A, `select remove_club_member('${club.id}', '${B}')`);
  assert.equal((await as(db, "authenticated", B, "select * from get_my_clubs()")).length, 0);
  await assert.rejects(as(db, "authenticated", A, `select remove_club_member('${club.id}', '${A}')`), /can’t remove yourself/);
  await assert.rejects(as(db, "authenticated", B, `select rename_club('${club.id}', 'Hacked')`), /Only the club owner/);

  // Requests table is never readable directly, and anonymous visitors get none of this.
  await denied(as(db, "authenticated", B, "select * from club_join_requests"));
  await denied(as(db, "anon", "", "select * from list_public_clubs()"));
  await denied(as(db, "anon", "", `select request_join_club('${club.id}')`));
});

test("feed: followers see finished rides; strangers and visitors see nothing", async () => {
  const db = await setup();
  const C = "33333333-3333-3333-3333-333333333333";
  await db.exec(`insert into auth.users values ('${C}'); update profiles set onboarded = true;`);
  // A is private (the default). B asks to follow, A accepts.
  assert.equal((await as(db, "authenticated", B, `select follow_user('${A}') as s`))[0].s, "pending");
  await db.exec(`
    insert into rides (id, user_id, status, sport, distance_m, hexes_captured, preview, stolen, ended_at) values
      ('aaaaaaaa-0000-0000-0000-000000000001', '${A}', 'finished', 'bike', 3200, 31, '[[52.37,4.90],[52.38,4.91]]', '[{"username":"x","count":2}]', now()),
      ('aaaaaaaa-0000-0000-0000-000000000002', '${A}', 'active',   'bike', 500, 3, null, '[]', null);
    insert into rides (id, user_id, status, sport, distance_m, flagged, ended_at) values
      ('aaaaaaaa-0000-0000-0000-000000000003', '${A}', 'finished', 'foot', 900, true, now());
  `);
  const feed = (uid) => as(db, "authenticated", uid, "select * from get_feed()");
  assert.equal((await feed(A)).length, 3);
  assert.equal((await feed(B)).length, 0, "pending request sees nothing");
  assert.equal((await as(db, "authenticated", B, "select * from get_activity('aaaaaaaa-0000-0000-0000-000000000001')")).length, 0);
  assert.equal((await as(db, "authenticated", A, "select * from get_follow_requests()")).length, 1);
  await as(db, "authenticated", A, `select answer_follow_request('${B}', true)`);
  const seen = await feed(B);
  assert.equal(seen.length, 1);
  assert.deepEqual(seen[0].preview, [[52.37, 4.9], [52.38, 4.91]]);
  assert.equal(seen[0].stolen[0].count, 2);
  assert.equal((await as(db, "authenticated", B, "select * from get_activity('aaaaaaaa-0000-0000-0000-000000000002')")).length, 0, "not while recording");
  assert.equal((await as(db, "authenticated", B, `select * from get_rider_activities('${A}')`)).length, 1);
  const r = (await as(db, "authenticated", B, `select * from get_rider('${A}')`))[0];
  assert.equal(Number(r.followers), 1);
  assert.equal(r.my_status, "accepted");
  assert.equal(r.can_see, true);
  // C follows nobody: nothing, and A's profile stays closed to C.
  assert.equal((await feed(C)).length, 0);
  assert.equal((await as(db, "authenticated", C, `select * from get_rider_activities('${A}')`)).length, 0);
  assert.equal((await as(db, "authenticated", C, `select * from get_follows('${A}', 'followers')`)).length, 0);
  // Direct reads are still blocked; visitors get nothing.
  for (const t of ["follows", "follow_codes"]) await denied(as(db, "authenticated", B, `select * from ${t}`));
  assert.equal((await as(db, "authenticated", B, `select * from rides where user_id = '${A}'`)).length, 0);
  await denied(as(db, "anon", "", "select * from get_feed()"));
  await denied(as(db, "authenticated", B, "select can_see_ride('" + A + "')"));
  // A removes B: hidden again.
  await as(db, "authenticated", A, `select remove_follower('${B}')`);
  assert.equal((await feed(B)).length, 0);
});

test("followers: public profiles, follow links and the following board", async () => {
  const db = await setup();
  const C = "33333333-3333-3333-3333-333333333333";
  await db.exec(`insert into auth.users values ('${C}'); update profiles set onboarded = true;`);
  await db.exec(`insert into rides (user_id, status, ended_at) values ('${A}', 'finished', now())`);
  // Going public accepts waiting requests; new follows are accepted straight away.
  await as(db, "authenticated", B, `select follow_user('${A}')`);
  await as(db, "authenticated", A, "select set_private(false)");
  assert.equal((await as(db, "authenticated", B, `select * from get_rider('${A}')`))[0].my_status, "accepted");
  assert.equal((await as(db, "authenticated", C, `select follow_user('${A}') as s`))[0].s, "accepted");
  // Anyone signed in can see a public rider's activities, followed or not.
  await as(db, "authenticated", C, `select unfollow_user('${A}')`);
  assert.equal((await as(db, "authenticated", C, `select * from get_rider_activities('${A}')`)).length, 1);
  await denied(as(db, "authenticated", A, "update profiles set is_private = false"));
  await assert.rejects(as(db, "authenticated", A, `select follow_user('${A}')`), /yourself/);
  // Search finds riders by name.
  const name = (await db.query(`select username from profiles where id = '${B}'`)).rows[0].username;
  assert.equal((await as(db, "authenticated", A, `select * from search_riders('${name}')`))[0].id, B);
  assert.equal((await as(db, "authenticated", A, "select * from search_riders('x')")).length, 0, "two letters at least");
  // B is private, but B's own link follows B straight away. Visitors see whose link it is.
  const code = (await as(db, "authenticated", B, "select get_my_follow_code() as c"))[0].c;
  assert.equal((await as(db, "anon", "", `select * from follow_preview('${code}')`))[0].username, name);
  assert.equal((await as(db, "authenticated", C, `select * from follow_by_code('${code.toUpperCase()}')`))[0].id, B);
  assert.equal((await as(db, "authenticated", C, `select * from get_rider('${B}')`))[0].my_status, "accepted");
  // A new code stops the old link.
  await as(db, "authenticated", B, "select reset_follow_code()");
  await assert.rejects(as(db, "authenticated", A, `select * from follow_by_code('${code}')`), /doesn’t work/);
  // Old club links follow the club's creator.
  const club = (await as(db, "authenticated", A, "select * from create_club('Old Club')"))[0];
  assert.equal((await as(db, "anon", "", `select * from follow_preview('${club.code}')`)).length, 1);
  // Following board: C plus B (accepted); A isn't followed by C any more.
  await db.exec(`insert into hex_ownership (round_date,h3,owner,lat,lng,boundary) select today_utc(),'f'||g,'${B}',52,4,'[]' from generate_series(1,3) g`);
  const board = await as(db, "authenticated", C, "select * from get_following_today()");
  assert.deepEqual(board.map((x) => x.user_id), [B, C]);
  assert.equal((await as(db, "authenticated", C, "select * from get_following_season()")).length, 2);
  await denied(as(db, "anon", "", "select * from get_following_today()"));
  await denied(as(db, "anon", "", `select * from follow_by_code('${club.code}')`));
});

test("safety: age check, block, report and delete account", async () => {
  const db = await setup();
  const C = "33333333-3333-3333-3333-333333333333";
  await db.exec(`insert into auth.users values ('${C}'); update profiles set onboarded = true;`);
  // Age: 13 and older only.
  const year = new Date().getUTCFullYear();
  await assert.rejects(as(db, "authenticated", A, `select set_birth_year(${year - 10})`), /13 and older/);
  await as(db, "authenticated", A, `select set_birth_year(${year - 30})`);
  assert.equal((await db.query(`select birth_year from profiles where id = '${A}'`)).rows[0].birth_year, year - 30);
  await denied(as(db, "authenticated", A, "update profiles set birth_year = 2000"));
  // A public rider B; A follows B. Blocking ends the follow and hides each from the other.
  await as(db, "authenticated", B, "select set_private(false)");
  await db.exec(`insert into rides (user_id, status, ended_at) values ('${B}', 'finished', now())`);
  await as(db, "authenticated", A, `select follow_user('${B}')`);
  await as(db, "authenticated", B, `select block_user('${A}')`);
  assert.equal((await db.query("select count(*)::int as n from follows")).rows[0].n, 0);
  assert.equal((await as(db, "authenticated", A, `select * from get_rider('${B}')`)).length, 0);
  assert.equal((await as(db, "authenticated", B, `select * from get_rider('${A}')`)).length, 0);
  assert.equal((await as(db, "authenticated", A, `select * from get_rider_activities('${B}')`)).length, 0);
  const nameB = (await db.query(`select username from profiles where id = '${B}'`)).rows[0].username;
  assert.equal((await as(db, "authenticated", A, `select * from search_riders('${nameB}')`)).length, 0);
  await assert.rejects(as(db, "authenticated", A, `select follow_user('${B}')`), /not found/);
  const code = (await as(db, "authenticated", B, "select get_my_follow_code() as c"))[0].c;
  await assert.rejects(as(db, "authenticated", A, `select * from follow_by_code('${code}')`), /doesn’t work/);
  // C still sees B; only the blocker lists the block; unblocking restores the profile.
  assert.equal((await as(db, "authenticated", C, `select * from get_rider_activities('${B}')`)).length, 1);
  assert.equal((await as(db, "authenticated", B, "select * from get_blocks()"))[0].id, A);
  assert.equal((await as(db, "authenticated", A, "select * from get_blocks()")).length, 0);
  await as(db, "authenticated", B, `select unblock_user('${A}')`);
  assert.equal((await as(db, "authenticated", A, `select * from get_rider('${B}')`)).length, 1);
  // Reports are write-only for players; reporting can also block.
  await as(db, "authenticated", C, `select report_user('${A}', 'name', 'rude name', true)`);
  assert.equal((await db.query("select reason, reported_name is not null as named from reports")).rows[0].reason, "name");
  assert.equal((await as(db, "authenticated", C, "select * from get_blocks()"))[0].id, A);
  await denied(as(db, "authenticated", C, "select * from reports"));
  await denied(as(db, "authenticated", C, "select * from blocks"));
  await assert.rejects(as(db, "authenticated", C, `select report_user('${A}', 'nonsense')`));
  await denied(as(db, "anon", "", `select report_user('${A}', 'name')`));
  // Delete account removes the player and their rides, follows and blocks.
  await as(db, "authenticated", B, "select delete_my_account()");
  assert.equal((await db.query(`select count(*)::int as n from profiles where id = '${B}'`)).rows[0].n, 0);
  assert.equal((await db.query(`select count(*)::int as n from rides where user_id = '${B}'`)).rows[0].n, 0);
  await denied(as(db, "anon", "", "select delete_my_account()"));
});

test("privacy: birth years are hidden and walks in progress can't be followed", async () => {
  const db = await setup();
  await db.exec(`update profiles set birth_year = 2010 where id = '${B}'`);
  // Other columns are readable, birth_year is not (for anyone, including yourself via the table).
  assert.equal((await as(db, "authenticated", A, `select username, color, is_private from profiles where id = '${B}'`)).length, 1);
  await denied(as(db, "authenticated", A, "select birth_year from profiles"));
  await denied(as(db, "authenticated", A, "select * from profiles"));
  // B is walking: B sees their new hexes, A doesn't. When the walk ends, A does.
  await db.exec(`insert into rides (user_id, status, sport) values ('${B}', 'active', 'foot');
    insert into hex_ownership (round_date, sport, h3, owner, lat, lng, boundary)
    select today_utc(), 'foot', 'w' || g, '${B}', 52.37, 4.90, '[]' from generate_series(1, 3) g;`);
  const seen = async (who) => (await as(db, "authenticated", who, "select * from get_hexes(52, 4, 53, 5, 'foot')")).length;
  assert.equal(await seen(B), 3);
  assert.equal(await seen(A), 0);
  assert.equal((await as(db, "authenticated", A, "select * from hex_ownership where owner = '${B}'".replace("${B}", B))).length, 0);
  // private.walkers_now() works inside the database (the policy needs it), but the `private`
  // schema isn't exposed by the API, so players can't ask it who is walking. Visitors can't use it at all.
  await denied(as(db, "anon", "", "select * from private.walkers_now()"));
  await db.exec(`update rides set status = 'finished', ended_at = now() where user_id = '${B}'`);
  assert.equal(await seen(A), 3);
  // A walk the app never finished stops hiding after 6 hours.
  await db.exec(`insert into rides (user_id, status, sport, started_at) values ('${B}', 'active', 'foot', now() - interval '7 hours')`);
  assert.equal(await seen(A), 3);
});

test("photos and hiding: hidden ends, private hiding distance, own-folder photos", async () => {
  const db = await setup();
  // Hiding distance: private, 0–5000 m, 200 m by default.
  assert.equal((await as(db, "authenticated", A, "select * from get_my_settings()"))[0].hide_m, 200);
  await as(db, "authenticated", A, "select set_hide_distance(1500)");
  assert.equal((await as(db, "authenticated", A, "select * from get_my_settings()"))[0].hide_m, 1500);
  await assert.rejects(as(db, "authenticated", A, "select set_hide_distance(6000)"), /5 km/);
  await denied(as(db, "authenticated", B, "select hide_m from profiles"));
  await denied(as(db, "anon", "", "select * from get_my_settings()"));
  // Photos: only a file in your own folder; everyone signed in can see the path.
  await as(db, "authenticated", A, `select set_avatar('${A}/me_1.jpg')`);
  assert.equal((await as(db, "authenticated", B, `select avatar_path from profiles where id = '${A}'`))[0].avatar_path, `${A}/me_1.jpg`);
  await assert.rejects(as(db, "authenticated", A, `select set_avatar('${B}/me_1.jpg')`), /isn’t yours/);
  await assert.rejects(as(db, "authenticated", A, `select set_avatar('${A}/../x.jpg')`));
  await as(db, "authenticated", A, "select set_avatar(null)");
  // Hidden hexes: the owner sees them, nobody else does.
  await db.exec(`insert into hex_ownership (round_date, sport, h3, owner, lat, lng, boundary, hidden)
    select today_utc(), 'foot', 'h' || g, '${A}', 52.37, 4.90, '[]', g <= 2 from generate_series(1, 5) g;`);
  const seen = async (who) => (await as(db, "authenticated", who, "select * from get_hexes(52, 4, 53, 5, 'foot')")).length;
  assert.equal(await seen(A), 5);
  assert.equal(await seen(B), 3);
});

// Ride file readers for imports. Supports what Strava and Garmin Connect export:
//   .gpx   — Strava "Export GPX", Garmin Connect "Export to GPX", Komoot, Wahoo…
//   .tcx   — Garmin Connect "Export to TCX", Strava /export_tcx
//   .fit   — Garmin / Wahoo device files, Strava "Export Original" for device rides
//   .zip   — Garmin Connect "Export Original" (a zip holding the .fit)
//   .gz    — gzipped versions of any of the above (e.g. Strava bulk export)

import { Decoder, Stream } from "@garmin/fitsdk";
import { gunzipSync, unzipSync } from "fflate";
import type { Pt, Sport } from "./capture.ts";

export type TrackFile = { name: string; text?: string; base64?: string };
/** Points, plus the sport the file says it is (null when it doesn't say). */
export type Track = { points: Pt[]; sport: Sport | null };

/** Maps a file's activity label (Strava, Garmin, Wahoo…) to one of the two games. */
export function sportFromLabel(label: string | null | undefined): Sport | null {
  const v = (label ?? "").trim().toLowerCase();
  if (!v) return null;
  if (/^(1|ride)$/.test(v) || /cycl|bik|biking|ride|velo|gravel|mtb/.test(v)) return "bike";
  if (/^(9|10)$/.test(v) || /run|walk|hik|jog|trek/.test(v)) return "foot";
  return null;
}

export class TrackError extends Error {}

const SEMICIRCLE_TO_DEG = 180 / 2 ** 31;
const sortByTime = (pts: Pt[]) => pts.sort((a, b) => a.t - b.t);

export function gpxSport(xml: string): Sport | null {
  return sportFromLabel(/<trk\b[\s\S]*?<type>\s*(?:<!\[CDATA\[)?([^<\]]+)/.exec(xml)?.[1]);
}

export function tcxSport(xml: string): Sport | null {
  return sportFromLabel(/<Activity\b[^>]*\bSport\s*=\s*["']([^"']+)["']/.exec(xml)?.[1]);
}

export function parseGpx(xml: string): Pt[] {
  const out: Pt[] = [];
  const re = /<trkpt\b([^>]*?)(\/>|>([\s\S]*?)<\/trkpt>)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const attrs = m[1];
    const body = m[3] ?? "";
    const lat = Number(/\blat\s*=\s*["']([^"']+)["']/.exec(attrs)?.[1]);
    const lng = Number(/\blon\s*=\s*["']([^"']+)["']/.exec(attrs)?.[1]);
    const time = /<time>\s*([^<\s]+)\s*<\/time>/.exec(body)?.[1];
    const t = time ? Date.parse(time) : NaN;
    if (Number.isFinite(lat) && Number.isFinite(lng) && Number.isFinite(t)) out.push({ lat, lng, t, acc: null });
  }
  return sortByTime(out);
}

export function parseTcx(xml: string): Pt[] {
  const out: Pt[] = [];
  const re = /<Trackpoint\b[^>]*>([\s\S]*?)<\/Trackpoint>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const body = m[1];
    const t = Date.parse(/<Time>\s*([^<\s]+)\s*<\/Time>/.exec(body)?.[1] ?? "");
    const lat = Number(/<LatitudeDegrees>\s*([^<\s]+)\s*<\/LatitudeDegrees>/.exec(body)?.[1]);
    const lng = Number(/<LongitudeDegrees>\s*([^<\s]+)\s*<\/LongitudeDegrees>/.exec(body)?.[1]);
    if (Number.isFinite(lat) && Number.isFinite(lng) && Number.isFinite(t)) out.push({ lat, lng, t, acc: null });
  }
  return sortByTime(out);
}

export function parseFit(bytes: Uint8Array): Pt[] {
  return readFit(bytes).points;
}

function readFit(bytes: Uint8Array): Track {
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const stream = Stream.fromArrayBuffer(buffer);
  if (!Decoder.isFIT(stream)) throw new TrackError("That .fit file couldn’t be read.");
  const { messages } = new Decoder(stream).read();
  const label = ((messages.sessionMesgs ?? [])[0] as Record<string, unknown> | undefined)?.sport ??
    ((messages.sportMesgs ?? [])[0] as Record<string, unknown> | undefined)?.sport;
  const out: Pt[] = [];
  for (const r of (messages.recordMesgs ?? []) as Record<string, unknown>[]) {
    const la = r.positionLat as number | undefined;
    const ln = r.positionLong as number | undefined;
    const ts = r.timestamp as Date | number | undefined;
    if (la == null || ln == null || ts == null) continue;
    const t = ts instanceof Date ? ts.getTime() : Number(ts);
    const lat = la * SEMICIRCLE_TO_DEG;
    const lng = ln * SEMICIRCLE_TO_DEG;
    if (Number.isFinite(lat) && Number.isFinite(lng) && Number.isFinite(t) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      out.push({ lat, lng, t, acc: null });
    }
  }
  return { points: sortByTime(out), sport: sportFromLabel(typeof label === "string" ? label : null) };
}

function decodeBase64(b64: string): Uint8Array {
  const bin = atob(b64.replace(/\s/g, ""));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const ext = (name: string) => name.toLowerCase().match(/\.(gpx|tcx|fit|zip|gz)$/)?.[1] ?? "";

function fromBytes(name: string, bytes: Uint8Array, depth = 0): Track {
  if (depth > 2) throw new TrackError("That file is nested too deeply.");
  const kind = ext(name);
  if (kind === "gz") return fromBytes(name.replace(/\.gz$/i, ""), gunzipSync(bytes), depth + 1);
  if (kind === "zip") {
    const files = unzipSync(bytes, { filter: (f) => /\.(fit|gpx|tcx)(\.gz)?$/i.test(f.name) && f.originalSize < 50_000_000 });
    const first = Object.keys(files).sort()[0];
    if (!first) throw new TrackError("That zip has no .fit, .gpx or .tcx ride inside.");
    return fromBytes(first, files[first], depth + 1);
  }
  if (kind === "fit") return readFit(bytes);
  return fromText(name, new TextDecoder().decode(bytes));
}

function fromText(name: string, text: string): Track {
  const kind = ext(name);
  if (kind === "tcx" || (!kind && text.includes("<TrainingCenterDatabase"))) return { points: parseTcx(text), sport: tcxSport(text) };
  if (kind === "gpx" || text.includes("<trkpt")) return { points: parseGpx(text), sport: gpxSport(text) };
  throw new TrackError("Unsupported file. Use .gpx, .tcx, .fit or a Garmin .zip export.");
}

/** Reads any supported ride file into time-sorted GPS points and the sport it says it is. */
export function readTrackWithSport(file: TrackFile): Track {
  if (file.base64 != null) return fromBytes(file.name, decodeBase64(file.base64));
  if (file.text != null) return fromText(file.name, file.text);
  throw new TrackError("No file content received.");
}

/** Reads any supported ride file into time-sorted GPS points. */
export function readTrack(file: TrackFile): Pt[] {
  return readTrackWithSport(file).points;
}

/** Keeps at most one point every `minGapMs`, so a 1-second file doesn't blow up the work. */
export function thin(points: Pt[], minGapMs = 2000): Pt[] {
  const out: Pt[] = [];
  for (const p of points) {
    if (!out.length || p.t - out[out.length - 1].t >= minGapMs) out.push(p);
  }
  return out;
}

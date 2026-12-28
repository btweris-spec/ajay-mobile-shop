import "server-only";
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import path from "node:path";

import {localDay,summarizeAssets,timeline,type ReleaseSummary} from "./stats-report";
export {localDay,summarizeAssets,timeline};
const shared = globalThis as typeof globalThis & { comboAppStats?: DatabaseSync };

// Separate from catalog backups. Restoring a parts list must never roll back counters.
export function openStats() {
  if (shared.comboAppStats) return shared.comboAppStats;
  if (process.env.NODE_ENV === "production" && !process.env.CATALOG_DB_PATH) {
    throw Error("Missing volume path");
  }
  const file = path.resolve(process.env.CATALOG_DB_PATH || ".data/ajay-catalog.sqlite") + ".stats.sqlite";
  mkdirSync(path.dirname(file), {recursive:true, mode:0o700});
  const db = new DatabaseSync(file);
  try {
    db.exec(
      "PRAGMA busy_timeout=1200; PRAGMA journal_mode=WAL;" +
      "CREATE TABLE IF NOT EXISTS totals (day TEXT PRIMARY KEY, downloads INTEGER DEFAULT 0," +
      "instagram INTEGER DEFAULT 0, updates INTEGER DEFAULT 0, opens INTEGER DEFAULT 0);" +
      "CREATE TABLE IF NOT EXISTS receipts (digest BLOB PRIMARY KEY) WITHOUT ROWID;" +
      "CREATE TABLE IF NOT EXISTS tracking (id INTEGER PRIMARY KEY, started INTEGER NOT NULL, release_json TEXT);"
    );
    db.prepare("INSERT OR IGNORE INTO tracking(id,started) VALUES(1,?)").run(Date.now());
    shared.comboAppStats = db;
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

export type DownloadSource = "instagram" | "update" | "other";
export function recordDownload(source: DownloadSource, time = Date.now()) {
  openStats().prepare(
    "INSERT INTO totals(day,downloads,instagram,updates) VALUES(?,1,?,?) " +
    "ON CONFLICT(day) DO UPDATE SET downloads=downloads+1, instagram=instagram+excluded.instagram, updates=updates+excluded.updates"
  ).run(localDay(time), Number(source === "instagram"), Number(source === "update"));
}

export function recordOpen(receipt: string, time = Date.now()) {
  const db = openStats();
  const digest = createHash("sha256").update(receipt).digest();
  db.exec("BEGIN IMMEDIATE");
  try {
    if (db.prepare("INSERT OR IGNORE INTO receipts(digest) VALUES(?)").run(digest).changes) {
      db.prepare("INSERT INTO totals(day,opens) VALUES(?,1) ON CONFLICT(day) DO UPDATE SET opens=opens+1").run(localDay(time));
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

type Daily = Parameters<typeof timeline>[0][number];
// GitHub counts overlap downloads served by this site. Never add these two sources.
let inFlight: Promise<ReleaseSummary | null> | undefined;
let retryAt = 0;
async function releaseSummary(db: DatabaseSync, previous: ReleaseSummary | null) {
  if (previous && Date.now() - previous.checked < 5 * 60000) return previous;
  if (Date.now() < retryAt) return previous;
  if (inFlight) return inFlight;
  inFlight = (async () => {
    try {
      const result = await fetch("https://api.github.com/repos/btweris-spec/ajay-mobile-shop-app/releases/tags/latest", {
        headers: { "User-Agent": "ComboSolution", Accept:"application/vnd.github+json" },
        signal:AbortSignal.timeout(4000), cache:"no-store"
      });
      if (!result.ok) throw Error("Release unavailable");
      const versions = summarizeAssets((await result.json()).assets);
      if (!versions.length) throw Error("No APK assets");
      const data = {checked: Date.now(), versions};
      db.prepare("UPDATE tracking SET release_json=? WHERE id=1").run(JSON.stringify(data));
      return data;
    } catch {
      retryAt = Date.now() + 60000;
      return previous;
    }
  })();
  try { return await inFlight; } finally { inFlight = undefined; }
}

export async function getStats() {
  const db = openStats();
  const state = db.prepare("SELECT started,release_json FROM tracking WHERE id=1").get()!;
  const release = await releaseSummary(db, state.release_json ? JSON.parse(String(state.release_json)) : null);
  const rows = db.prepare("SELECT day,downloads,instagram,updates,opens FROM totals").all() as Daily[];
  return {...timeline(rows, Number(state.started), Date.now()), release};
}
export type AppStats = Awaited<ReturnType<typeof getStats>>;

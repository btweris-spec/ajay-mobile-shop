"use strict";

const fs = require("node:fs");
const path = require("node:path");

const mountPath = process.env.RAILWAY_VOLUME_MOUNT_PATH;
const databasePath = process.env.CATALOG_DB_PATH;
if (!mountPath || !databasePath) {
  throw new Error("Railway volume and CATALOG_DB_PATH must be configured before startup.");
}

const resolvedMount = path.resolve(mountPath);
const resolvedDatabase = path.resolve(databasePath);
const relativeDatabase = path.relative(resolvedMount, resolvedDatabase);
if (!relativeDatabase || relativeDatabase === ".." || relativeDatabase.startsWith(`..${path.sep}`) || path.isAbsolute(relativeDatabase)) {
  throw new Error("CATALOG_DB_PATH must be a file inside RAILWAY_VOLUME_MOUNT_PATH.");
}

if (typeof process.getuid !== "function" || process.getuid() !== 0) {
  throw new Error("Set RAILWAY_RUN_UID=0 so the startup shim can prepare the volume and then drop privileges.");
}

const appUid = 1000;
const appGid = 1000;
const databaseDirectory = path.dirname(resolvedDatabase);
fs.mkdirSync(databaseDirectory, { recursive: true, mode: 0o700 });
fs.chownSync(resolvedMount, appUid, appGid);
if (databaseDirectory !== resolvedMount) fs.chownSync(databaseDirectory, appUid, appGid);
if (fs.existsSync(resolvedDatabase)) fs.chownSync(resolvedDatabase, appUid, appGid);

process.setgid(appGid);
process.setuid(appUid);
if (process.getuid() !== appUid) throw new Error("Could not drop the web process to the unprivileged node user.");

require(path.join(__dirname, "server.js"));

import "server-only";
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const shared = globalThis as typeof globalThis & { comboOwnerDb?: DatabaseSync };
import { verifierFormat, gmailAddress, newVerifier } from "./owner-password";
export {checkPassword, gmailAddress} from "./owner-password";
export const getSessionSecret = () => process.env.ADMIN_SESSION_SECRET;

// Keep the owner record outside the downloadable, replaceable catalog.
function database() {
  if (shared.comboOwnerDb) return shared.comboOwnerDb;
  if (!process.env.CATALOG_DB_PATH && process.env.NODE_ENV === "production") throw Error("Missing volume");
  const file = path.resolve(process.env.CATALOG_DB_PATH || ".data/ajay-catalog.sqlite")+".owner.sqlite";
  mkdirSync(path.dirname(file),{recursive:true,mode:0o700});
  const db = new DatabaseSync(file);
  try {
    db.exec("PRAGMA busy_timeout=1200; CREATE TABLE IF NOT EXISTS owner(" +
      "id INTEGER PRIMARY KEY CHECK(id=1), baseline TEXT NOT NULL, verifier TEXT NOT NULL, revision INTEGER NOT NULL)");
    shared.comboOwnerDb = db;
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

export type Owner = { email:string; verifier:string; revision:number };

function baseline() {
  const initial = process.env.ADMIN_PASSWORD_HASH;
  if (!initial || !verifierFormat.test(initial)) throw Error("Missing admin verifier");
  return {initial, key:createHash("sha256").update(initial).digest("hex")};
}

export function owner():Owner {
  const email=gmailAddress(process.env.ADMIN_EMAIL);
  if (!email) throw Error("Missing admin email");
  const {initial,key}=baseline();
  // An explicit replacement of the deployment verifier allows owner recovery.
  const row=database().prepare("SELECT verifier,revision FROM owner WHERE id=1 AND baseline=?").get(key);
  if (!row) return {email,verifier:initial,revision:0};
  if (typeof row.verifier!=="string" || !verifierFormat.test(row.verifier)) throw Error("Invalid verifier");
  return {email,verifier:row.verifier,revision:Number(row.revision)};
}

export function changePassword(account:Owner,newPassword:string) {
  const {key}=baseline();
  const verifier=newVerifier(newPassword);
  const result=database().prepare(
    "INSERT INTO owner(id,baseline,verifier,revision) VALUES(1,?,?,?) " +
    "ON CONFLICT(id) DO UPDATE SET baseline=excluded.baseline,verifier=excluded.verifier,revision=excluded.revision " +
    "WHERE owner.baseline<>excluded.baseline OR owner.revision=?"
  ).run(key,verifier,account.revision+1,account.revision);
  if (result.changes!==1) throw Error("Account changed. Reload the page.");
  return {...account,verifier,revision:account.revision+1};
}

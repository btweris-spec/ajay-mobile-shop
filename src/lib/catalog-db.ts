import "server-only";
import { mergeSource, verifySource } from "./catalog-merge";
import { autoSync, fetchSource, intervalSeconds, type SyncStatus } from "./catalog-feed";


import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import initialCatalog from "@/data/compatibility.json";
import initSqlJs from "sql.js/dist/sql-wasm-inline.js";

export type Catalog = {
  categories: Array<{
    name: string;
    brands: Array<{ name: string; models: string[] }>;
  }>;
};

export type CatalogSnapshot = {
  catalog: Catalog;
  revision: number;
  updatedAt: string;
};

type CatalogRepository = {
  read: () => CatalogSnapshot;
  sync: () => Promise<void>;
  status: () => SyncStatus;
  save: (catalog: Catalog, expectedRevision?: number) => Promise<CatalogSnapshot>;
  backup: () => Promise<Uint8Array>;
  restore: (backupBytes: Uint8Array) => Promise<CatalogSnapshot>;
};

// Next may load different route bundles in the same Node process.
const container = globalThis as typeof globalThis & {
  ajayCatalogRepositories?: Map<string, Promise<CatalogRepository>>;
};
const repositoryPromises = container.ajayCatalogRepositories ??= new Map<string, Promise<CatalogRepository>>();
const initialData = initialCatalog as Catalog;

export function isCatalog(value: unknown): value is Catalog {
  if (!value || typeof value !== "object" || !Array.isArray((value as Catalog).categories)) return false;
  const catalog = value as Catalog;
  if (catalog.categories.length > 100) return false;

  let brandCount = 0;
  let modelCount = 0;
  for (const category of catalog.categories) {
    if (!category || typeof category.name !== "string" || category.name.length > 160 || !Array.isArray(category.brands)) return false;
    brandCount += category.brands.length;
    if (brandCount > 1000) return false;
    for (const brand of category.brands) {
      if (!brand || typeof brand.name !== "string" || brand.name.length > 160 || !Array.isArray(brand.models)) return false;
      modelCount += brand.models.length;
      if (modelCount > 100_000) return false;
      if (brand.models.some((model) => typeof model !== "string" || model.length > 4000)) return false;
    }
  }
  return true;
}

function getDatabasePath() {
  if (process.env.NODE_ENV === "production" && !process.env.CATALOG_DB_PATH) {
    throw new Error("CATALOG_DB_PATH must point to the Railway persistent volume.");
  }
  return path.resolve(process.env.CATALOG_DB_PATH ?? path.join(process.cwd(), ".data", "ajay-catalog.sqlite"));
}

async function createRepository(databasePath: string): Promise<CatalogRepository> {
  const SQL = await initSqlJs();
  await mkdir(path.dirname(databasePath), { recursive: true, mode: 0o700 });

  let fileBytes: Uint8Array | undefined;
  try {
    fileBytes = await readFile(databasePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }

  let db = new SQL.Database(fileBytes);
  let saveQueue = Promise.resolve();
  db.exec(`
    CREATE TABLE IF NOT EXISTS catalog_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      catalog_json TEXT NOT NULL,
      revision INTEGER NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  const existing = db.exec("SELECT id FROM catalog_state WHERE id = 1");
  if (existing.length === 0 || existing[0].values.length === 0) {
    db.run(
      "INSERT INTO catalog_state (id, catalog_json, revision, updated_at) VALUES (1, ?, 1, ?)",
      [JSON.stringify(initialData), new Date().toISOString()],
    );
  }

  async function persist() {
    const temporaryPath = `${databasePath}.${randomUUID()}.tmp`;
    try {
      await writeFile(temporaryPath, Buffer.from(db.export()), { mode: 0o600 });
      await rename(temporaryPath, databasePath);
    } catch (error) {
      await unlink(temporaryPath).catch(() => undefined);
      throw error;
    }
  }

  if (!fileBytes || !existing[0]?.values.length) {
    await persist();
  } else {
    // Only the reviewed old catalogs qualify. Preserve any subsequent admin edits.
    const old = readSnapshot();
    const digest = createHash("sha256").update(JSON.stringify(old.catalog)).digest("hex");
    const reviewed = (old.revision === 13 && digest === "df1ccbce3c8aafc983836055aa7d39b353d9fb1a73c5021381ad1d0cb8236706")
      || (old.revision === 12 && digest === "e08969431ddb90b5a552227bd661a52e273bef07433c22b81c2edb74925ddd59")
      || (old.revision === 1 && digest === "6943ce71bd7e4df7766565fdf130553422ee89689d9c9f8d1f70fa41dbc1454d");
    if (reviewed) {
      if (!isCatalog(initialData)) throw new Error("Invalid release catalog");
      await writeFile(databasePath + ".before-prime-3.5.1-" + randomUUID() + ".sqlite", fileBytes,
        {mode: 0o600, flag: "wx"});
      db.run("UPDATE catalog_state SET catalog_json = ?, revision = revision + 1, updated_at = ? WHERE id = 1", [
        JSON.stringify(initialData), new Date().toISOString(),
      ]);
      await persist();
      console.info("Prime Support 3.5.1 backup saved and catalog upgraded from revision", old.revision);
    }
  }

  function readSnapshot(): CatalogSnapshot {
    const rows = db.exec("SELECT catalog_json, revision, updated_at FROM catalog_state WHERE id = 1");
    const row = rows[0]?.values[0];
    if (!row || typeof row[0] !== "string") throw new Error("Catalog database is empty.");
    return {
      catalog: JSON.parse(row[0]) as Catalog,
      revision: Number(row[1]),
      updatedAt: String(row[2]),
    };
  }

  // The previous source and current shop catalog must commit together. Backups include both.
  const sourceTable = "CREATE TABLE IF NOT EXISTS combo_source (id INTEGER PRIMARY KEY CHECK(id=1), body TEXT NOT NULL, changed_at TEXT, summary TEXT)";
  db.run(sourceTable);
  const status:SyncStatus={automatic:autoSync(),intervalSeconds,running:false,checkedAt:null,successAt:null,changedAt:null,error:null,changes:null};
  let active:Promise<void>|null=null;

  function baseline() {
    const record=db.exec("SELECT body, changed_at, summary FROM combo_source WHERE id=1")[0]?.values[0];
    if(record && typeof record[0]==="string"){
      const data:unknown=JSON.parse(record[0]);
      if(!isCatalog(data)) throw new Error("Invalid source snapshot");
      return data;
    }
    const local=readSnapshot();
    // The last release predates live sync. Its reviewed public snapshot is the initial source.
    if(local.revision===14 && createHash("sha256").update(JSON.stringify(local.catalog)).digest("hex")==="598b8a6ffc1219ee6f12c62da921abfbb2934e137c93ebd0b457bbeccc006d88") return local.catalog;
    return initialData;
  }
  function loadSummary() {
    const record=db.exec("SELECT changed_at, summary FROM combo_source WHERE id=1")[0]?.values[0];
    status.changedAt=typeof record?.[0]==="string"?record[0]:null;
    status.changes=typeof record?.[1]==="string"?JSON.parse(record[1]):null;
  }
  loadSummary();
  function enqueue<T>(task:()=>Promise<T>):Promise<T> {
    const operation=saveQueue.then(task);
    saveQueue=operation.then(()=>undefined,()=>undefined);
    return operation;
  }
  async function commit(catalog:Catalog|null, source?:Catalog, summary?:SyncStatus["changes"]) {
    if(catalog && !isCatalog(catalog)) throw new Error("Invalid catalog format.");
    const previousBytes=db.export();
    const now=new Date().toISOString();
    try {
      if(catalog) db.run("UPDATE catalog_state SET catalog_json=?,revision=revision+1,updated_at=? WHERE id=1",
          [JSON.stringify(catalog),now]);
      if(source) db.run("INSERT OR REPLACE INTO combo_source (id,body,changed_at,summary) VALUES(1,?,?,?)",
          [JSON.stringify(source),catalog?now:status.changedAt,JSON.stringify(summary??status.changes)]);
      await persist();
    } catch(error) {
      db.close();
      db=new SQL.Database(previousBytes);
      throw error;
    }
    if(source) loadSummary();
  }

  async function check() {
    status.running=true;
    try {
      const incoming=await fetchSource(isCatalog);
      await enqueue(async()=>{
        const previous=baseline();
        verifySource(incoming,previous);
        const unchanged=JSON.stringify(previous)===JSON.stringify(incoming);
        const initialized=!!db.exec("SELECT id FROM combo_source WHERE id=1")[0]?.values.length;
        if(unchanged && initialized) return;
        const current=readSnapshot();
        const {catalog,changes}=mergeSource(current.catalog,previous,incoming);
        const changed=JSON.stringify(current.catalog)!==JSON.stringify(catalog);
        if (!initialized && changed) {
          await writeFile(databasePath+".before-live-"+randomUUID()+".sqlite",Buffer.from(db.export()),{flag:"wx",mode:0o600});
        }
        await commit(changed?catalog:null,incoming,unchanged?null:changes);
        if(changed) console.info("Prime Support sync published",readSnapshot().revision,changes);
      });
      if(!status.successAt || status.error) console.info("Prime Support live feed connected");
      status.successAt=new Date().toISOString();
      status.error=null;
    } catch(error) {
      if(!status.error) console.warn("Prime Support feed unavailable. Keeping last catalog.",error instanceof Error?error.message:"Unknown error");
      status.error="Source unavailable or incomplete. The last saved catalog is still live.";
    } finally {
      status.checkedAt=new Date().toISOString();
      status.running=false;
    }
  }
  function sync() {
    if(!active) active=check().finally(()=>{active=null;});
    return active;
  }
  if(status.automatic) {
    void sync();
    setInterval(()=>{void sync();},intervalSeconds*1000).unref();
  }
  return {
    read:readSnapshot,
    sync,
    status:()=>({...status}),
    save(catalog,expectedRevision) {
      return enqueue(async()=>{
        if(expectedRevision!==undefined && readSnapshot().revision!==expectedRevision) throw new Error("Revision conflict");
        await commit(catalog);
        return readSnapshot();
      });
    },
    backup() {
      return saveQueue.then(() => db.export());
    },
    restore(backupBytes) {
      const operation = saveQueue.then(async () => {
        let restored: InstanceType<typeof SQL.Database>;
        try {
          restored = new SQL.Database(backupBytes);
        } catch {
          throw new Error("Invalid database backup.");
        }

        let restoredCatalog: Catalog;
        try {
          const rows = restored.exec("SELECT catalog_json FROM catalog_state WHERE id = 1");
          const row = rows[0]?.values[0];
          if (!row || typeof row[0] !== "string") throw new Error("Missing catalog row.");
          restoredCatalog = JSON.parse(row[0]) as Catalog;
          if (!isCatalog(restoredCatalog)) throw new Error("Invalid catalog row.");
        } catch {
          restored.close();
          throw new Error("Backup is invalid or incompatible.");
        }

        restored.run("UPDATE catalog_state SET revision = ?, updated_at = ? WHERE id = 1", [
          readSnapshot().revision + 1,
          new Date().toISOString(),
        ]);
        restored.run(sourceTable);
        const previous = db;
        db = restored;
        try {
          baseline();
          loadSummary();
          await persist();
        } catch (error) {
          db = previous;
          loadSummary();
          restored.close();
          throw error;
        }
        previous.close();
        return readSnapshot();
      });
      saveQueue = operation.then(() => undefined, () => undefined);
      return operation;
    },
  };
}

export function getCatalogRepository() {
  const databasePath = getDatabasePath();
  let pending = repositoryPromises.get(databasePath);
  if (!pending) {
    pending = createRepository(databasePath);
    repositoryPromises.set(databasePath, pending);
    pending.catch(() => repositoryPromises.delete(databasePath));
  }
  return pending;
}

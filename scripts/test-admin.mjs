import assert from "node:assert/strict";
import { createServer } from "node:net";
import { spawn } from "node:child_process";
import { randomBytes, scryptSync } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require("typescript");
function loadLib(name,resolve=require) {
  const source = require("node:fs").readFileSync("src/lib/"+name+".ts", "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const compiledModule = { exports: {} };
  new Function("exports", "require", "module", compiled)(compiledModule.exports, resolve, compiledModule);
  return compiledModule.exports;
}
const search = loadLib("catalog-search");
const { searchCatalogEntries, partName } = search;
const { searchAdminCatalog } = loadLib("admin-catalog", name => name === "./catalog-search" ? search : require(name));

const seed = JSON.parse(await readFile("src/data/compatibility.json", "utf8"));
const storefrontEntries = seed.categories.flatMap((category) => category.brands.flatMap((brand) => brand.models.map((model) => ({ category, brand, model }))));
const seedCounts = {
  categories: seed.categories.length,
  brands: seed.categories.reduce((sum, category) => sum + category.brands.length, 0),
  models: seed.categories.reduce((sum, category) => sum + category.brands.reduce((brandSum, brand) => brandSum + brand.models.length, 0), 0),
  blanks: seed.categories.reduce((sum, category) => sum + category.brands.reduce((brandSum, brand) => brandSum + brand.models.filter((model) => model === "").length, 0), 0),
  newLists: seed.categories.reduce((sum, category) => sum + category.brands.reduce((brandSum, brand) => brandSum + brand.models.filter((model) => model === "New List").length, 0), 0),
};

function passwordVerifier(password) {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return `scrypt$${salt.toString("hex")}$${hash.toString("hex")}`;
}

async function reservePort() {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const port = address.port;
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function startServer(env, origin) {
  const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", new URL(origin).port], {
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  child.stdout.setEncoding("utf8").on("data", (chunk) => { output += chunk; });
  child.stderr.setEncoding("utf8").on("data", (chunk) => { output += chunk; });
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (child.exitCode !== null) throw new Error(`Next server exited early: ${output}`);
    try {
      const response = await fetch(`${origin}/api/catalog/revision`, { cache: "no-store" });
      if (response.status === 200 || response.status === 503) return child;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
  child.kill("SIGTERM");
  throw new Error(`Next server did not start: ${output}`);
}

async function stopServer(child) {
  if (child.exitCode !== null) return;
  child.kill("SIGTERM");
  await Promise.race([
    new Promise((resolve) => child.once("exit", resolve)),
    new Promise((resolve) => setTimeout(resolve, 5000)),
  ]);
  if (child.exitCode === null) child.kill("SIGKILL");
}

async function main() {
  assert.deepEqual(seedCounts, { categories: 15, brands: 104, models: 2288, blanks: 0, newLists: 0 });
  assert.equal(storefrontEntries.filter(e=>e.model==="Coming soon").length,98);
  assert.equal(searchCatalogEntries(storefrontEntries,"coming soon").length,0);
  assert.equal(searchCatalogEntries(storefrontEntries,"fingerprint").length,4);
  const flex = searchCatalogEntries(storefrontEntries,"charging flex");
  assert.equal(flex.length,8);
  for (const query of ["PCB", "p.c.b.", "charging pcb", "charging patta", "main flex"]) {
    assert.deepEqual(searchCatalogEntries(storefrontEntries,query).map(e=>e.model).sort(),flex.map(e=>e.model).sort());
    assert(searchAdminCatalog(seed,query).every(e=>/charging flex/i.test(e.category)));
    assert(searchAdminCatalog(seed,query).some(e=>/14x/i.test(e.model)));
  }
  assert.equal(partName(partName("MAIN FLEX / CHARGING FLEX")), "MAIN FLEX / CHARGING FLEX / PCB");
  assert.equal(partName("CHARGING SUB BOARD"), "CHARGING SUB BOARD");
  assert.match(searchCatalogEntries(storefrontEntries,"14x pcb")[0].model,/Realme 14x/i);
  assert.match(searchCatalogEntries(storefrontEntries,"subboard")[0].category.name,/charging sub board/i);
  assert.match(searchCatalogEntries(storefrontEntries,"charging board")[0].category.name,/charging sub board/i);
  assert.match(searchCatalogEntries(storefrontEntries,"screen guard")[0].category.name,/glass guard/i);
  assert.match(searchCatalogEntries(storefrontEntries,"finger print")[0].category.name,/fingerprint/i);
  assert(storefrontEntries.every(e=>!/\b(?:mobile|mobail|tel[ei]com|shop|spare|agency|communication|enterprise|itworld|folders)\b/i.test(e.model)), "Unexpected shop label");
  assert.match(searchCatalogEntries(storefrontEntries,"BA90 battery")[0].model,/Vivo Y300i 5G = Iqoo Z10x 5G/);
  assert(searchCatalogEntries(storefrontEntries,"villaon v45s").length>0);
  assert.match(searchCatalogEntries(storefrontEntries,"BN6D battery")[0].model,/Redmi Note 15 5G = Poco M8 5G/);
  assert(searchAdminCatalog(seed, "vivo folder").length > 0, "Admin catalog search should find an existing brand/category match.");
  assert(searchAdminCatalog(seed, "not a real catalog item").length === 0, "Admin search should return no matches for unrelated text.");
  assert.match(searchCatalogEntries(storefrontEntries, "y20 folder")[0].model, /\by20\b/i);
  assert.equal(searchCatalogEntries(storefrontEntries, "y20 folder").some(e=>/Y32 4G 2026/.test(e.model)),false);
  const queryChecks = [
    ["24 folder", (entry) => /folder|display|combo/i.test(entry.category.name) && /24/.test(entry.model)],
    ["vivo folder", (entry) => /folder|display|combo/i.test(entry.category.name) && /vivo/i.test(entry.brand.name)],
    ["redmi folder", (entry) => /folder|display|combo/i.test(entry.category.name) && /redmi/i.test(entry.brand.name)],
    ["temple glass", (entry) => /tempered|glass guard/i.test(entry.category.name)],
    ["tempered glass", (entry) => /tempered|glass guard/i.test(entry.category.name)],
    ["temper glass", (entry) => /tempered|glass guard/i.test(entry.category.name)],
    ["oca glass", (entry) => /oca glass/i.test(entry.category.name)],
    ["oc glass", (entry) => /oca glass/i.test(entry.category.name)],
    ["vivo battery", (entry) => /battery/i.test(entry.category.name) && /vivo/i.test(entry.brand.name)],
    ["samsung battery", (entry) => /battery/i.test(entry.category.name) && /samsung/i.test(entry.brand.name)],
    ["back cover", (entry) => /back cover/i.test(entry.category.name)],
    ["display connector", (entry) => /display connector/i.test(entry.category.name)],
  ];
  for (const [query, isExpected] of queryChecks) {
    const results = searchCatalogEntries(storefrontEntries, query);
    assert(results.length > 0, `Storefront search should return actual catalog results for “${query}”.`);
    assert(results.every(isExpected), `Storefront search should not return unrelated results for “${query}”.`);
    process.stdout.write(`PASS search “${query}”: ${results.length} relevant catalog results\n`);
  }
  assert.equal(searchCatalogEntries(storefrontEntries, "not a real catalog item").length, 0, "Storefront search should provide a true no-results result.");
  process.stdout.write("PASS initial catalog integrity, admin search and empty-result behavior\n");

  const tempDirectory = await mkdtemp(path.join(os.tmpdir(), "ajay-admin-check-"));
  const databasePath = path.join(tempDirectory, "catalog.sqlite");
  const port = await reservePort();
  const origin = `http://127.0.0.1:${port}`;
  const email = 'demo.owner@gmail.com';
  const password = `Test-${randomBytes(18).toString("base64url")}`;
  const env = {
    ...process.env,
    NODE_ENV: "production",
    PORT: String(port),
    CATALOG_DB_PATH: databasePath,
    ADMIN_ORIGIN: origin,
    ADMIN_EMAIL: email,
    ADMIN_PASSWORD_HASH: passwordVerifier(password),
    ADMIN_SESSION_SECRET: randomBytes(48).toString("base64url"),
  };

  let server = null;
  try {
    server = await startServer(env, origin);
    const page = await fetch(`${origin}/admin`);
    assert.equal(page.status, 200, "Admin page should load.");

    const unauthorized = await fetch(`${origin}/api/admin/catalog`);
    assert.equal(unauthorized.status, 401, "Admin catalog must reject anonymous access.");
    const appStats = await fetch(origin + "/api/admin/downloads");
    assert.equal(appStats.status, 401, "Stats require login.");
    assert.match(appStats.headers.get("cache-control"), /no-store/);
    const privateBackup = await fetch(`${origin}/api/admin/backup`);
    assert.equal(privateBackup.status, 401, "Database backups must reject anonymous access.");

    const wrongOrigin = await fetch(`${origin}/api/admin/login`, { method: "POST", headers: { Origin: "https://attacker.invalid", "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
    assert.equal(wrongOrigin.status, 403, "Login should reject cross-origin requests.");

    const wrongPassword = await fetch(`${origin}/api/admin/login`, { method: "POST", headers: { Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify({ email, password: "incorrect" }) });
    assert.equal(wrongPassword.status, 401, "Login should reject incorrect credentials.");
    const loginUrl = origin + "/api/admin/login";
    const auth = (body, method = "POST", extra = {}) => fetch(loginUrl, {
      method, headers: { Origin:origin, "Content-Type":"application/json", ...extra }, body:JSON.stringify(body)
    });
    const publicInfo = await fetch(loginUrl);
    assert.equal(publicInfo.status, 200);
    assert.deepEqual(await publicInfo.json(), {configured:true});
    assert.equal((await auth({password})).status,401);
    assert.equal((await auth({email:"different@gmail.com",password})).status,401);
    assert.equal((await auth({email:"test@example.org",password})).status,401);
    assert.equal((await auth({password,newPassword:password+"x",confirmPassword:password+"x"},"PUT")).status,401);
    const login = await fetch(`${origin}/api/admin/login`, { method: "POST", headers: { Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
    assert.equal(login.status, 200, "Valid admin password should sign in.");
    const cookie = login.headers.get("set-cookie")?.split(";")[0];
    assert(cookie?.startsWith("ajay_admin_session="), "Login should set the admin session cookie.");
    const authHeaders = { Cookie: cookie };
    const account = await fetch(loginUrl, {headers:authHeaders});
    assert.deepEqual(await account.json(), {configured:true,email});
    process.stdout.write("PASS Gmail plus admin password, no public account data or key-only login\n");

    let response = await fetch(`${origin}/api/admin/catalog`, { headers: authHeaders, cache: "no-store" });
    assert.equal(response.status, 200);
    let snapshot = await response.json();
    assert.deepEqual({
      categories: snapshot.catalog.categories.length,
      brands: snapshot.catalog.categories.reduce((sum, category) => sum + category.brands.length, 0),
      models: snapshot.catalog.categories.reduce((sum, category) => sum + category.brands.reduce((brandSum, brand) => brandSum + brand.models.length, 0), 0),
    }, { categories: 15, brands: 104, models: 2288 }, "Database seed should preserve the complete current catalog.");
    assert.equal(snapshot.catalog.categories.flatMap((category) => category.brands.flatMap((brand) => brand.models)).filter((model) => model === "").length, 0);
    assert.equal(snapshot.catalog.categories.flatMap((category) => category.brands.flatMap((brand) => brand.models)).filter((model) => model === "New List").length, 0);

    const original = snapshot.catalog;
    let catalog = structuredClone(original);
    const target = catalog.categories[0].brands[0];
    target.models.push("ADMIN QA MODEL 900001", "ADMIN QA MODEL 900002");
    response = await fetch(`${origin}/api/admin/catalog`, { method: "PUT", headers: { ...authHeaders, Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify({ catalog }) });
    assert.equal(response.status, 200, "Add models should publish.");
    snapshot = await response.json();
    assert.equal(snapshot.revision, 2, "Publishing should increment the database revision.");
    const publicAfterAdd = await (await fetch(`${origin}/api/catalog`, { cache: "no-store" })).json();
    assert(publicAfterAdd.catalog.categories[0].brands[0].models.includes("ADMIN QA MODEL 900001"), "Published model should appear in public catalog immediately.");
    assert.equal(searchAdminCatalog(snapshot.catalog, "ADMIN QA MODEL 900001").length, 1, "Admin search should find a newly added model.");
    process.stdout.write("PASS add, database save, publish and search\n");

    catalog = structuredClone(snapshot.catalog);
    catalog.categories[0].brands[0].models[catalog.categories[0].brands[0].models.length - 2] = "ADMIN QA MODEL 900001 EDITED";
    response = await fetch(`${origin}/api/admin/catalog`, { method: "PUT", headers: { ...authHeaders, Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify(catalog) });
    assert.equal(response.status, 200, "Editing a model should publish.");
    snapshot = await response.json();
    assert(searchAdminCatalog(snapshot.catalog, "900001 edited").length === 1, "Edited text should be searchable.");
    process.stdout.write("PASS edit and republish\n");

    catalog = structuredClone(snapshot.catalog);
    catalog.categories[0].brands[0].models = catalog.categories[0].brands[0].models.filter((model) => !model.startsWith("ADMIN QA MODEL 90000"));
    response = await fetch(`${origin}/api/admin/catalog`, { method: "PUT", headers: { ...authHeaders, Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify({ catalog }) });
    assert.equal(response.status, 200, "Deleting a model should publish.");
    snapshot = await response.json();
    assert.equal(searchAdminCatalog(snapshot.catalog, "ADMIN QA MODEL 900002").length, 0, "Deleted model should no longer be searchable.");
    assert.equal(searchAdminCatalog(snapshot.catalog, "ADMIN QA MODEL 900001 EDITED").length, 0, "Deleted edited model should no longer be searchable.");

    catalog = structuredClone(snapshot.catalog);
    catalog.categories[0].brands.push({ name: "ADMIN QA BRAND", models: ["ADMIN QA BRAND MODEL"] });
    response = await fetch(`${origin}/api/admin/catalog`, { method: "PUT", headers: { ...authHeaders, Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify({ catalog }) });
    assert.equal(response.status, 200, "New brand group should publish.");
    snapshot = await response.json();
    catalog = structuredClone(snapshot.catalog);
    catalog.categories[0].brands[catalog.categories[0].brands.length - 1].name = "ADMIN QA BRAND EDITED";
    response = await fetch(`${origin}/api/admin/catalog`, { method: "PUT", headers: { ...authHeaders, Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify(catalog) });
    assert.equal(response.status, 200, "Brand rename should publish.");
    snapshot = await response.json();
    catalog = structuredClone(snapshot.catalog);
    catalog.categories[0].brands = catalog.categories[0].brands.filter((brand) => brand.name !== "ADMIN QA BRAND EDITED");
    response = await fetch(`${origin}/api/admin/catalog`, { method: "PUT", headers: { ...authHeaders, Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify(catalog) });
    assert.equal(response.status, 200, "Brand deletion should publish.");
    snapshot = await response.json();
    assert.equal(snapshot.catalog.categories.length, seedCounts.categories, "Temporary category deletion should restore the original count.");
    assert.equal(snapshot.catalog.categories.reduce((sum, category) => sum + category.brands.length, 0), seedCounts.brands, "Temporary brand deletion should restore the original count.");

    catalog = structuredClone(snapshot.catalog);
    catalog.categories.push({ name: "ADMIN QA CATEGORY", brands: [{ name: "ADMIN QA CATEGORY BRAND", models: ["ADMIN QA CATEGORY MODEL"] }] });
    response = await fetch(`${origin}/api/admin/catalog`, { method: "PUT", headers: { ...authHeaders, Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify({ catalog }) });
    assert.equal(response.status, 200, "Category creation should publish.");
    snapshot = await response.json();
    catalog = structuredClone(snapshot.catalog);
    catalog.categories[catalog.categories.length - 1].name = "ADMIN QA CATEGORY EDITED";
    response = await fetch(`${origin}/api/admin/catalog`, { method: "PUT", headers: { ...authHeaders, Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify(catalog) });
    assert.equal(response.status, 200, "Category rename should publish.");
    snapshot = await response.json();
    catalog = structuredClone(snapshot.catalog);
    catalog.categories = catalog.categories.filter((category) => category.name !== "ADMIN QA CATEGORY EDITED");
    response = await fetch(`${origin}/api/admin/catalog`, { method: "PUT", headers: { ...authHeaders, Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify(catalog) });
    assert.equal(response.status, 200, "Category deletion should publish.");
    snapshot = await response.json();
    assert.equal(snapshot.catalog.categories.length, seedCounts.categories, "Temporary category deletion should restore the original count.");
    process.stdout.write("PASS category and brand create, edit and delete\n");

    const backup = await fetch(`${origin}/api/admin/backup`, { headers: authHeaders });
    assert.equal(backup.status, 200, "Authenticated backup should download.");
    const backupBytes = Buffer.from(await backup.arrayBuffer());
    assert.equal(backupBytes.subarray(0, 15).toString("utf8"), "SQLite format 3", "Backup should be a SQLite database.");
    const beforeRestoreRevision = snapshot.revision;
    catalog = structuredClone(snapshot.catalog);
    catalog.categories[0].brands[0].models.push("ADMIN QA RESTORE ROW");
    response = await fetch(`${origin}/api/admin/catalog`, { method: "PUT", headers: { ...authHeaders, Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify({ catalog }) });
    assert.equal(response.status, 200, "A temporary row should publish before restore testing.");
    response = await fetch(`${origin}/api/admin/backup`, { method: "POST", headers: { ...authHeaders, Origin: origin, "Content-Type": "application/vnd.sqlite3" }, body: backupBytes });
    assert.equal(response.status, 200, "A valid authenticated backup should restore.");
    snapshot = await response.json();
    assert.equal(snapshot.revision, beforeRestoreRevision + 2, "Restore should increment the latest revision and publish immediately.");
    assert(!JSON.stringify(snapshot.catalog).includes("ADMIN QA RESTORE ROW"), "Restore should return to the downloaded backup contents.");
    response = await fetch(`${origin}/api/admin/backup`, { method: "POST", headers: { ...authHeaders, Origin: origin, "Content-Type": "application/vnd.sqlite3" }, body: Buffer.from("not a database") });
    assert.equal(response.status, 400, "Invalid backup bytes should be rejected.");
    const afterInvalidRestore = await (await fetch(`${origin}/api/admin/catalog`, { headers: authHeaders, cache: "no-store" })).json();
    assert.deepEqual(afterInvalidRestore.catalog, snapshot.catalog, "Invalid restore must leave the catalog unchanged.");
    assert.equal((await fetch(`${origin}/api/catalog/revision`, { cache: "no-store" })).status, 200, "Public revision endpoint should signal published changes.");
    process.stdout.write("PASS authenticated backup, validated restore, invalid restore safety and public publish revision\n");

    await stopServer(server);
    server = await startServer(env, origin);
    response = await fetch(`${origin}/api/admin/catalog`, { headers: authHeaders, cache: "no-store" });
    assert.equal(response.status, 200, "Signed session should survive a process restart until expiry.");
    const afterRestart = await response.json();
    assert.equal(afterRestart.revision, snapshot.revision, "Database revision should persist across a process restart.");
    assert(!JSON.stringify(afterRestart.catalog).includes("ADMIN QA MODEL"), "Temporary test rows should be absent after cleanup.");
    const restoredModels = afterRestart.catalog.categories.flatMap((category) => category.brands.flatMap((brand) => brand.models));
    assert.equal(restoredModels.length, 2288, "Original model row count should remain intact after CRUD tests.");
    assert.equal(restoredModels.filter((model) => model === "").length, 0, "Blank rows must stay absent after CRUD tests.");
    assert.equal(restoredModels.filter((model) => model === "New List").length, 0, "New List placeholders must stay absent after CRUD tests.");
    const newPassword = "Test-" + randomBytes(20).toString("base64url");
    const change = {password,newPassword,confirmPassword:newPassword};
    assert.equal((await auth(change,"PUT",{...authHeaders,Origin:"https://example.invalid"})).status,403);
    assert.equal((await auth({...change,password:"invalid"},"PUT",authHeaders)).status,401);
    assert.equal((await auth({...change,confirmPassword:"invalid"},"PUT",authHeaders)).status,400);
    assert.equal((await auth({...change,newPassword:"short",confirmPassword:"short"},"PUT",authHeaders)).status,400);
    const changed = await auth(change,"PUT",authHeaders);
    assert.equal(changed.status,200);
    const updatedCookie = changed.headers.get("set-cookie").split(";")[0];
    assert.notEqual(cookie,updatedCookie);
    for(const section of ["downloads","catalog","backup"]) {
      assert.equal((await fetch(origin+"/api/admin/"+section,{headers:authHeaders})).status,401);
    }
    assert.equal((await fetch(origin+"/api/admin/catalog",{headers:{Cookie:updatedCookie}})).status,200);
    await stopServer(server);
    server = await startServer(env,origin);
    assert.equal((await auth({email,password})).status,401);
    const nextLogin=await auth({email:" "+email.toUpperCase()+" ",password:newPassword});
    assert.equal(nextLogin.status,200);
    authHeaders.Cookie=nextLogin.headers.get("set-cookie").split(";")[0];
    process.stdout.write("PASS password rotation, current session, old session invalidation, restart persistence\n");
    const logout = await fetch(`${origin}/api/admin/logout`, { method: "POST", headers: { ...authHeaders, Origin: origin } });
    assert.equal(logout.status, 200);
    assert.match(logout.headers.get("set-cookie") || "", /Max-Age=0/);
    const expiredSession = await fetch(`${origin}/api/admin/catalog`);
    assert.equal(expiredSession.status, 401, "Logged-out session should no longer authorize catalog access.");
    process.stdout.write("PASS persistent restart and logout\n");
  } finally {
    if (server) await stopServer(server);
    await rm(tempDirectory, { recursive: true, force: true });
  }
}

main().catch((error) => {
  process.stderr.write(`Admin test failed: ${error instanceof Error ? error.message : "unknown error"}\n`);
  process.exitCode = 1;
});

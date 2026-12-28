import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {mkdtempSync, readFileSync, rmSync} from "node:fs";
import {createRequire} from "node:module";
import {tmpdir} from "node:os";
import path from "node:path";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const tmp = mkdtempSync(path.join(tmpdir(),"combo-stats-"));
process.env.CATALOG_DB_PATH = path.join(tmp,"catalog.sqlite");
const originalFetch = globalThis.fetch;
const modules = {"server-only":{}};
function load(file){
  const src = readFileSync("src/"+file+".ts","utf8");
  const js = ts.transpileModule(src,{compilerOptions:{esModuleInterop:true,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const result = {};
  new Function("exports","require",js)(result, name=>modules[name]??require(name));
  return result;
}
modules["./stats-report"] = load("lib/stats-report");
const stats = modules["./download-stats"] = modules["@/lib/download-stats"] = load("lib/download-stats");
const source = modules["./download-source"] = load("lib/download-source");
const {apkStream} = load("lib/apk-stream");
const {POST} = load("app/api/app/first-open/route");
const base = "https://rajmobile.shop/api/app/latest";
try {
  const boundary = Date.parse("2026-12-31T18:30:00Z");
  assert.equal(stats.localDay(boundary-1),"2026-12-31");
  assert.equal(stats.localDay(boundary),"2027-01-01");
  const test = stats.timeline([
    {day:"2026-12-31",downloads:5,opens:3,updates:0,instagram:2},
    {day:"2027-01-01",downloads:1,opens:0,updates:1,instagram:0}
  ],boundary-1,boundary);
  assert.equal(test.days.at(-3).available,false);
  assert.equal(test.days.at(-2).downloads,5);
  assert.equal(test.days.at(-1).downloads,1);
  assert.equal(test.months.at(-2).instagram,2);
  assert.equal(test.months.at(-1).updates,1);
  assert.equal(test.totals.downloads,6);
  assert.equal(test.months.length,12);

  assert(source.fromInstagram(base,"https://l.instagram.com/",""));
  assert(source.fromInstagram(base,"https://rajmobile.shop/?utm_source=instagram",""));
  assert(source.fromInstagram(base,"","Instagram 368.0"));
  assert(!source.fromInstagram(base,"https://instagram.com.example.org",""));
  assert(!source.fromInstagram(base,"https://example.org/?utm_source=ig",""));
  const transfer = async (url, headers={},status=200,responseHeaders={})=>{
    const body=apkStream(new Request(url,{headers}),new Response("abc",{status,headers:responseHeaders}));
    assert.equal(await new Response(body).text(),"abc");
  };
  await transfer(base);
  await transfer(base+"?utm_source=instagram");
  await transfer(base,{"x-combo-update":"1"});
  await transfer(base,{},206,{"content-range":"bytes 0-2/3"});
  await transfer(base,{},206,{"content-range":"bytes 0-2/40"});
  await transfer(base,{},206,{"content-range":"bytes 1-3/4"});
  await transfer(base,{},200,{"content-length":"40"});
  await transfer(base,{"user-agent":"facebookexternalhit/1.1"});
  await transfer(base,{"sec-purpose":"prefetch"});
  assert.equal(apkStream(new Request(base,{method:"HEAD"}),new Response()),null);
  await apkStream(new Request(base),new Response("cancelled")).cancel();

  const send = (data,headers={}) => {
    const body=JSON.stringify(data);
    return POST(new Request("https://rajmobile.shop/api/app/first-open",{method:"POST",body,
      headers:{"content-type":"application/json","content-length":String(Buffer.byteLength(body)),"x-combo-app":"android",...headers}}));
  };
  assert.equal((await send({receipt:"wrong"})).status,400);
  assert.equal((await send({receipt:randomUUID(),extra:"ignored"})).status,400);
  const receipt=randomUUID();
  assert.equal((await send({receipt},{origin:"https://example.org"})).status,400);
  const reports=await Promise.all([send({receipt}),send({receipt}),send({receipt:randomUUID()})]);
  assert(reports.every(r=>r.status===204));
  let fetched=0;
  globalThis.fetch = async () => {
    fetched++;
    return Response.json({assets:[{name:"Combo-Solution-3.7.1.apk",download_count:6},
      {name:"latest.json",download_count:150},{name:"Previous-3.6.0.apk",download_count:9}]});
  };
  const result=await stats.getStats();
  assert.deepEqual(result.totals,{downloads:4,instagram:1,updates:1,opens:2});
  assert.equal(result.release.versions.length,2);
  assert.equal(result.release.versions[0].downloads,6);
  assert(!JSON.stringify(result).includes(receipt));
  await stats.getStats();
  assert.equal(fetched,1);
  assert.equal(stats.openStats().prepare("SELECT count(*) AS n FROM receipts").get().n,2);
  console.log("PASS IST calendar, Instagram attribution, streamed APKs, first opens, deduplication and separate GitHub totals");
} finally {
  globalThis.fetch = originalFetch;
  stats.openStats().close();
  rmSync(tmp,{recursive:true,force:true});
}

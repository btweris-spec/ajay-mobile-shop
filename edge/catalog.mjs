import initSqlJs from "sql.js/dist/sql-wasm-browser.js";
import wasm from "sql.js/dist/sql-wasm-browser.wasm";
import {isCatalog} from "./.runtime/lib/catalog-format";
import {mergeSource,verifySource} from "./.runtime/lib/catalog-merge";
import {fetchSource,intervalSeconds} from "./.runtime/lib/catalog-feed";
import {cleanCatalog} from "./.runtime/lib/catalog-clean";
import seed from "./.runtime/data/compatibility.json";
import {put,read} from "./context.mjs";

// Use the same SQLite file format as the old dashboard. Never put accounts or stats in this file.
const sqlite=()=>initSqlJs({instantiateWasm(imports,ready){
  const instance=new WebAssembly.Instance(wasm,imports);
  ready(instance);
  return instance.exports;
}});
function check(snapshot,source) {
  if(!isCatalog(snapshot?.catalog) || !Number.isSafeInteger(snapshot.revision) || snapshot.revision<1 ||
     !Number.isFinite(Date.parse(snapshot.updatedAt)) || !isCatalog(source?.catalog)) throw Error("Invalid backup data");
}
export class Catalog {
  constructor(current){
    this.current=current;
    this.snapshot=read(current.sql,"catalog");
    this.source=read(current.sql,"source");
    this.health={checkedAt:null,successAt:null,error:null,...read(current.sql,"health")};
    if(this.snapshot) check(this.snapshot,this.source);
  }
  read(){if(!this.snapshot) throw Error("Awaiting migration");return this.snapshot;}
  publicJson(){
    const s=this.read();
    return this.cached??=JSON.stringify({...s,catalog:cleanCatalog(s.catalog)});
  }
  status(){return {...this.health,running:!!this.active,automatic:this.current.live,intervalSeconds,
    changedAt:this.source?.changedAt??null,changes:this.source?.changes??null};}
  commit(catalog,source){
    const {sql,storage}=this.current;
    const next=catalog?{catalog,revision:this.read().revision+1,updatedAt:new Date().toISOString()}:this.read();
    check(next,source||this.source);
    storage.transactionSync(()=>{
      if(catalog) put(sql,"catalog",next);
      if(source) put(sql,"source",source);
    });
    if(source) this.source=source;
    this.snapshot=next;
    this.cached=null;
    return next;
  }
  save(catalog,expected){
    if(expected!==this.read().revision) throw Error("Revision conflict");
    return this.commit(catalog);
  }
  async checkSource(){
    try{
      const incoming=await fetchSource(isCatalog);
      const old=this.source.catalog;
      verifySource(incoming,old);
      if(JSON.stringify(old)!==JSON.stringify(incoming)){
        const original=this.read().catalog;
        const {catalog,changes}=mergeSource(original,old,incoming);
        const changed=JSON.stringify(catalog)!==JSON.stringify(original);
        this.commit(changed?catalog:null,{catalog:incoming,changes,changedAt:changed?new Date().toISOString():this.source.changedAt});
      }
      this.health.successAt=new Date().toISOString();
      this.health.error=null;
    }catch{
      this.health.error="Source unavailable or incomplete. The last saved catalog is still live.";
    }
    this.health.checkedAt=new Date().toISOString();
    this.current.storage.transactionSync(()=>put(this.current.sql,"health",this.health));
  }
  sync(){
    if(!this.current.live) throw Error("Preview is read only");
    return this.active??=this.checkSource().finally(()=>{this.active=null;});
  }
  async backup(){
    const SQL=await sqlite();
    const db=new SQL.Database();
    try{
      const s=this.read();
      db.run("CREATE TABLE catalog_state(id INTEGER PRIMARY KEY,catalog_json TEXT,revision INTEGER,updated_at TEXT)");
      db.run("CREATE TABLE combo_source(id INTEGER PRIMARY KEY,body TEXT,changed_at TEXT,summary TEXT)");
      db.run("INSERT INTO catalog_state VALUES(1,?,?,?)",[JSON.stringify(s.catalog),s.revision,s.updatedAt]);
      db.run("INSERT INTO combo_source VALUES(1,?,?,?)",[JSON.stringify(this.source.catalog),this.source.changedAt,JSON.stringify(this.source.changes)]);
      return db.export();
    } finally{db.close();}
  }
  async restore(data){
    const revision=this.read().revision;
    const SQL=await sqlite();
    let db;
    try{
      db=new SQL.Database(data);
      db.run("PRAGMA query_only=ON");
      const [[raw]]=db.exec("SELECT catalog_json FROM catalog_state WHERE id=1")[0].values;
      const hasSource=db.exec("SELECT 1 FROM sqlite_master WHERE type='table' AND name='combo_source'").length;
      const row=hasSource?db.exec("SELECT body,changed_at,summary FROM combo_source WHERE id=1")[0]?.values[0]:null;
      if(this.read().revision!==revision) throw Error();
      return this.commit(JSON.parse(raw),{catalog:row?JSON.parse(row[0]):seed,changedAt:row?.[1]??null,changes:row?.[2]?JSON.parse(row[2]):null});
    }catch{throw Error("Invalid backup");}finally{db?.close();}
  }
}
export {check as checkCatalog};

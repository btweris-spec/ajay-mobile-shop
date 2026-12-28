import {AsyncLocalStorage} from "node:async_hooks";
export const context = new AsyncLocalStorage();
export function shop() {
  const current=context.getStore();
  if(!current) throw Error("Store unavailable");
  return current;
}

// Split serialized documents well below the Durable Object SQLite row limit.
// All multi-page replacements use the caller's synchronous transaction.
export function put(sql, name, object) {
  const bytes=Buffer.from(JSON.stringify(object));
  if(bytes.length>12*1024*1024) throw Error("Document too large");
  sql.exec("DELETE FROM documents WHERE name=?",name);
  for(let pos=0;pos<bytes.length;pos+=524288)
    sql.exec("INSERT INTO documents VALUES (?,?,?)",name,pos,bytes.subarray(pos,pos+524288));
}
export function read(sql,name) {
  const pages=sql.exec("SELECT chunk FROM documents WHERE name=? ORDER BY pos",name).toArray();
  return pages.length?JSON.parse(Buffer.concat(pages.map(p=>Buffer.from(p.chunk))).toString()):null;
}

const http = require("http");
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "public");
const types = {".html":"text/html; charset=utf-8",".css":"text/css; charset=utf-8",".js":"application/javascript; charset=utf-8",".json":"application/json; charset=utf-8"};
http.createServer((req,res)=>{
  let pathname = decodeURIComponent((req.url || "/").split("?")[0]);
  let file = path.join(root, pathname === "/" ? "index.html" : pathname);
  if (!file.startsWith(root)) { res.writeHead(403); return res.end("Forbidden"); }
  fs.readFile(file,(err,data)=>{
    if(err){ fs.readFile(path.join(root,"index.html"),(e,d)=>{ if(e){res.writeHead(404);res.end("Not found");} else {res.writeHead(200,{"Content-Type":types[".html"]});res.end(d);} }); return; }
    res.writeHead(200,{"Content-Type":types[path.extname(file)] || "application/octet-stream","Cache-Control":"no-store"}); res.end(data);
  });
}).listen(process.env.PORT || 3000, "0.0.0.0", ()=>console.log("AJAY MOBILE SHOP running"));

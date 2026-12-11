const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const base='/quang-am/';
const root=path.resolve(__dirname,'..');
const rootFiles = new Set(['index.html','library.html','styles.css','app.js','sw.js','manifest.webmanifest','icon.svg']);
const mime = {'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.mjs':'text/javascript; charset=utf-8',
 '.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.webmanifest':'application/manifest+json',
 '.wasm':'application/wasm','.icc':'application/octet-stream','.zip':'application/zip'};
http.createServer((req,res)=>{
 const url=new URL(req.url,'http://127.0.0.1:8002');
 if (!['GET','HEAD'].includes(req.method)) return res.writeHead(405).end();
 if (['/','/quang-am'].includes(url.pathname)) return res.writeHead(302,{Location:base+url.search}).end();
 if(!url.pathname.startsWith(base)) return res.writeHead(404).end();
 const name=url.pathname.slice(base.length)||'index.html';
 const fileType=mime[path.extname(name)];
 const safe=/^library\/[\w.-]+\.(?:css|mjs)$|^vendor\/(?:pdf-assets\/)?[\w.-]+\.(?:mjs|wasm|icc|zip|js)$/.test(name);
 if(!fileType||!rootFiles.has(name)&&!safe) return res.writeHead(404).end();
 fs.readFile(path.join(root,name),(error,bytes)=>{
  if(error) return res.writeHead(404).end();
  res.writeHead(200,{'Content-Type':fileType,'Cache-Control':'no-cache'});
  res.end(req.method==='HEAD'?undefined:bytes);
 });
}).listen(8002,'127.0.0.1',()=>console.log('http://localhost:8002/quang-am/library.html'));

import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {createHash,timingSafeEqual} from 'node:crypto';
import {readFile,stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {emptyMasterStore,changeMasterStore} from '../src/services/itemMasterStoreCore.js';

const digest=value=>createHash('sha256').update(value).digest();
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8',
  '.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon','.docx':'application/vnd.openxmlformats-officedocument.wordprocessingml.document'};
export function createItemMasterServer({database=':memory:',users,allowedOrigin='',staticDir=''}) {
  if(!users||typeof users!=='object'||!Object.keys(users).length)throw Error('Configure ITEM_MASTER_USERS_JSON.');
  const principals=Object.entries(users).map(([token,user])=>{
    if(token.length<24||!user.name||!['admin','reviewer','viewer'].includes(user.role))throw Error('Each token needs 24+ characters, a name and a valid role.');
    return {hash:digest(token),name:String(user.name),role:user.role};
  });
  const db=new DatabaseSync(database);
  db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS store (id INTEGER PRIMARY KEY, data TEXT NOT NULL); CREATE TABLE IF NOT EXISTS snapshots (version TEXT PRIMARY KEY, data TEXT NOT NULL);');
  const read=db.prepare('SELECT data FROM store WHERE id=1'),write=db.prepare('INSERT OR REPLACE INTO store(id,data) VALUES(1,?)');
  const readVersion=db.prepare('SELECT data FROM snapshots WHERE version=?'),writeVersion=db.prepare('INSERT INTO snapshots(version,data) VALUES(?,?)');
  const rates=new Map();
  const server=createServer(async(req,res)=>{
    const send=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data));};
    const url=new URL(req.url,'http://localhost');
    if(!url.pathname.startsWith('/api/item-mapping/')){
      if(!staticDir||req.method!=='GET'){send(404,{error:'Not found.'});return;}
      try{
        const root=resolve(staticDir),path=resolve(root,'.'+decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname));
        if(path!==root&&!path.startsWith(root+sep))throw Error();
        const file=(await stat(path)).isDirectory()?resolve(path,'index.html'):path;
        const body=await readFile(file);res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream','X-Content-Type-Options':'nosniff'});res.end(body);
      }catch{send(404,{error:'Not found.'});}return;
    }
    const origin=req.headers.origin;
    if(origin){
      const same=origin===('https://'+req.headers.host)||origin===('http://'+req.headers.host);
      if(!same&&origin!==allowedOrigin){send(403,{error:'Origin not allowed.'});return;}
      res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Vary','Origin');
    }
    if(req.method==='OPTIONS'){res.writeHead(204,{'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Authorization, Content-Type'});res.end();return;}
    const ip=req.socket.remoteAddress||'unknown',now=Date.now(),rate=rates.get(ip)||{start:now,count:0};
    if(now-rate.start>60000){rate.start=now;rate.count=0;}rate.count++;rates.set(ip,rate);
    if(rate.count>180){send(429,{error:'Too many requests.'});return;}
    const bearer=String(req.headers.authorization||'').match(/^Bearer (.+)$/),hash=digest(bearer?.[1]||'');
    const actor=principals.find(p=>timingSafeEqual(p.hash,hash));
    if(!actor){send(401,{error:'Valid Item Master access token required.'});return;}
    try{
      if(req.method==='GET'&&url.pathname==='/api/item-mapping/state'){send(200,read.get()?JSON.parse(read.get().data):emptyMasterStore());return;}
      if(req.method!=='POST'||url.pathname!=='/api/item-mapping/action'){send(404,{error:'Not found.'});return;}
      let size=0;const chunks=[];
      for await(const chunk of req){size+=chunk.length;if(size>64*1024*1024){send(413,{error:'Request too large.'});return;}chunks.push(chunk);}
      const {action,payload={}}=JSON.parse(Buffer.concat(chunks).toString('utf8'));
      const allowed=actor.role==='admin'?['master','activate','rules','approvals','reject']:actor.role==='reviewer'?['approvals','reject']:[];
      if(!allowed.includes(action)){send(403,{error:'Your role cannot perform this action.'});return;}
      db.exec('BEGIN IMMEDIATE');
      try{
        const stored=read.get(),state=stored?JSON.parse(stored.data):emptyMasterStore();
        const snap=action==='activate'?readVersion.get(String(payload.version||'')):null;
        const changed=changeMasterStore(state,action,payload,actor,snap?JSON.parse(snap.data):null);
        if(changed.snapshot)writeVersion.run(changed.snapshot.version,JSON.stringify(changed.snapshot));
        write.run(JSON.stringify(changed.state));db.exec('COMMIT');send(200,changed.state);
      }catch(e){db.exec('ROLLBACK');throw e;}
    }catch(e){send(400,{error:e.message||'Request failed.'});}
  });
  server.on('close',()=>db.close());
  return server;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const users=JSON.parse(process.env.ITEM_MASTER_USERS_JSON||'{}');
  const server=createItemMasterServer({database:process.env.ITEM_MASTER_DB||'item-master.sqlite',users,
    allowedOrigin:process.env.ITEM_MASTER_ALLOWED_ORIGIN||'',staticDir:process.env.ITEM_MASTER_STATIC_DIR||''});
  server.listen(Number(process.env.PORT||8080),process.env.HOST||'127.0.0.1',()=>console.log('Item Master server listening.'));
}

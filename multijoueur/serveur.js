// Serveur multijoueur d'ARI Factory Tycoon — aucune dépendance (Node.js 18+).
// Lancer depuis le dossier du jeu :  node multijoueur/serveur.js   (port 8080 par défaut, ou PORT=xxxx)
//
// Modèle « hôte autoritaire » : dans chaque salle, UN navigateur (l'hôte) simule l'usine et l'économie.
//  - L'hôte envoie l'état complet (« world » + « eco ») ; le serveur le garde pour les nouveaux arrivants.
//  - Les invités envoient leurs actions (« act ») ; le serveur les transmet uniquement à l'hôte.
//  - Si l'hôte ne donne plus signe de vie (onglet fermé ou en veille), un autre joueur actif devient hôte
//    et reprend l'usine à partir du dernier état connu.
const http=require('http'),fs=require('fs'),path=require('path'),os=require('os'),zlib=require('zlib');
const ROOT=path.resolve(__dirname,'..'),PORT=Number(process.env.PORT)||8080;
const TYPES={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.mp4':'video/mp4','.txt':'text/plain; charset=utf-8','.glb':'model/gltf-binary'};
const HOST_TIMEOUT=4000,MAX_BODY=400000,MAX_PLAYERS=8;
const rooms=new Map(); // salle → {players:Map(id→{res,last,name,seen}), host, world, eco, version, worldAt}
const clean=(s,n)=>String(s||'').replace(/[^\p{L}\p{N} _\-'.]/gu,'').trim().slice(0,n);

const crypto=require('crypto');
const RolesAtelier=require('../roles-atelier.js');
const storageDir=path.resolve(process.env.ARI_SAVE_DIR||path.join(os.homedir(),'.ari-factory-tycoon','salles'));
const savePath=name=>path.join(storageDir,crypto.createHash('sha256').update(name).digest('hex')+'.json');
const validWorld=w=>w&&w.reel&&w.handling&&Number.isFinite(w.reel.length);
const validEco=e=>e&&typeof e==='object'&&Number.isFinite(e.cash);
function room(name){
  if(rooms.has(name))return rooms.get(name);
  const R={name,players:new Map(),host:null,world:null,eco:null,version:0,worldAt:0,checkpoint:null,dirty:false,storage:true,restored:false};
  try{
    fs.mkdirSync(storageDir,{recursive:true});fs.accessSync(storageDir,fs.constants.W_OK);
  }catch{R.storage=false;}
  try{
    const data=JSON.parse(fs.readFileSync(savePath(name),'utf8'));
    if(data.format===1&&validWorld(data.world)&&validEco(data.eco)){
      R.world=data.world;R.eco=data.eco;R.version=Number.isSafeInteger(data.version)?data.version:0;R.restored=true;
      Object.assign(R.world.handling,{driverId:null,autopilot:false,speed:0,turnRate:0});
    }
  }catch(e){if(e.code!=='ENOENT'){R.storage=false;console.warn('Lecture de la sauvegarde de salle impossible :',e.message);}}
  rooms.set(name,R);return R;
}
const send=(c,msg)=>c.res.write(`data: ${JSON.stringify(msg)}\n\n`);
function broadcast(R,from,msg){const data=`data: ${JSON.stringify({...msg,from})}\n\n`;for(const [id,c] of R.players)if(id!==from)c.res.write(data);}
function announceRoles(R){
  broadcast(R,'',{t:'roles',players:Array.from(R.players,([id,p])=>({id,name:p.name,role:RolesAtelier.lire(p.role)}))});
}
function saveRoom(R){
  if(!R.dirty||!R.checkpoint)return true;
  try{
    fs.mkdirSync(storageDir,{recursive:true});const file=savePath(R.name),tmp=file+'.'+process.pid+'.tmp';
    fs.writeFileSync(tmp,JSON.stringify(R.checkpoint),{mode:0o600});fs.renameSync(tmp,file);
    R.dirty=false;
    if(!R.storage){R.storage=true;broadcast(R,'',{t:'storage',ok:true});}
    return true;
  }catch(e){
    if(R.storage){R.storage=false;console.warn('Écriture de la sauvegarde de salle impossible :',e.message);broadcast(R,'',{t:'storage',ok:false});}
    return false;
  }
}
function flushRooms(){
  for(const [name,R] of rooms)if(saveRoom(R)&&!R.players.size)rooms.delete(name);
}
setInterval(flushRooms,10000).unref();
process.on('exit',flushRooms);
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>process.exit(0));
function hostMessage(R,id){
  const msg={t:'host',id:R.host,hasWorld:!!R.world,storage:R.storage};
  if(id===R.host&&R.world&&R.eco)msg.resume={world:R.world,eco:R.eco,v:R.version,restored:R.restored};
  return msg;
}
function announceHost(R){for(const [id,c] of R.players)send(c,hostMessage(R,id));}
function pickHost(R,except){
  // Le joueur le plus récemment actif devient hôte.
  let best=null;for(const [id,c] of R.players)if(id!==except&&(!best||c.seen>best[1].seen))best=[id,c];
  R.host=best?best[0]:null;R.worldAt=Date.now();announceHost(R);
  if(best)console.log(`↪ ${best[1].name} devient l’hôte`);
}

const server=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://x');
  if(url.pathname==='/favicon.ico'){res.writeHead(204,{'Cache-Control':'max-age=86400'});return res.end();} // pas d'icône : évite une erreur 404 à chaque page
  if(url.pathname==='/mp/ping'){res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});return res.end('{"ok":true}');}
  // --- Un joueur rejoint une salle (flux Server-Sent Events) ---
  if(url.pathname==='/mp/events'){
    const r=clean(url.searchParams.get('room'),24)||'ARI',id=clean(url.searchParams.get('id'),24),name=clean(url.searchParams.get('name'),18)||'Opérateur';
    if(!id){res.writeHead(400);return res.end();}
    res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-store','Connection':'keep-alive','X-Accel-Buffering':'no'});res.write('retry: 2000\n\n');
    const R=room(r);
    if(R.players.size>=MAX_PLAYERS&&!R.players.has(id)){send({res},{t:'full'});return res.end();}
    R.players.get(id)?.res.end();
    for(const [pid,c] of R.players)if(c.last)res.write(`data: ${JSON.stringify({...c.last,from:pid})}\n\n`);
    const me={res,last:null,name,seen:Date.now(),role:RolesAtelier.lire(R.players.get(id)?.role)};R.players.set(id,me);
    if(!R.host||!R.players.has(R.host)){R.host=id;R.worldAt=Date.now();}
    send(me,hostMessage(R,id));
    if(R.host===id)R.restored=false;
    if(R.world&&R.host!==id)send(me,{t:'world',v:R.version,world:R.world,eco:R.eco,from:R.host});
    broadcast(R,id,{t:'join',name});
    announceRoles(R);
    console.log(`+ ${name} a rejoint la salle ${r} (${R.players.size} joueur(s))`);
    const ping=setInterval(()=>res.write(': ping\n\n'),15000);
    req.on('close',()=>{
      clearInterval(ping);if(R.players.get(id)?.res!==res)return;
      R.players.delete(id);broadcast(R,id,{t:'leave',name});console.log(`- ${name} a quitté la salle ${r}`);
      if(!R.players.size){R.host=null;if(saveRoom(R))rooms.delete(r);else R.restored=true;}
      else {if(R.host===id)pickHost(R,id);announceRoles(R);}
    });
    return;
  }
  // --- Message d'un joueur ---
  if(url.pathname==='/mp/send'&&req.method==='POST'){
    const r=clean(url.searchParams.get('room'),24)||'ARI',id=clean(url.searchParams.get('id'),24);let body='',big=false;
    req.on('data',c=>{body+=c;if(body.length>MAX_BODY){big=true;req.destroy();}});
    req.on('end',()=>{
      if(big)return;
      let msg;try{msg=JSON.parse(body);}catch{res.writeHead(400);return res.end();}
      const R=rooms.get(r),c=R?.players.get(id);
      if(!c||typeof msg!=='object'||!msg||typeof msg.t!=='string'){res.writeHead(403);return res.end();}
      c.seen=Date.now();
      switch(msg.t){
        case 'role':{
          const result=RolesAtelier.affecter(R.players,id,msg.role);
          if(result==='complet'||result==='invalide'){
            res.writeHead(result==='complet'?409:400);return res.end();
          }
          announceRoles(R);break;}
        case 'world':{ // état complet : seul l'hôte peut l'envoyer
          if(R.host!==id){res.writeHead(409);return res.end();}
          const w=msg.world;
          if(!validWorld(w)){res.writeHead(400);return res.end();}
          if(Number.isSafeInteger(msg.seq)&&msg.seq>0){
            if(msg.seq<=(c.lastWorldSeq||0)){
              // Un paquet de mouvement peut avoir doublé la dernière transaction.
              if(validEco(msg.eco)&&msg.seq>(c.lastEcoSeq||0)){
                c.lastEcoSeq=msg.seq;R.eco=msg.eco;
                R.checkpoint={format:1,version:R.version,world:w,eco:R.eco};R.dirty=true;
                broadcast(R,id,{t:'world',v:R.version,world:R.world,eco:R.eco});
              }
              break;
            }
            c.lastWorldSeq=msg.seq;if(validEco(msg.eco))c.lastEcoSeq=msg.seq;
          }
          R.world=w;R.version++;R.worldAt=Date.now();
          if(validEco(msg.eco)){
            R.eco=msg.eco;R.checkpoint={format:1,version:R.version,world:w,eco:R.eco};R.dirty=true;
          }
          broadcast(R,id,{t:'world',v:R.version,world:w,eco:msg.eco});break;}
        case 'act':{ // action d'un invité → uniquement à l'hôte
          const h=R.players.get(R.host);
          if(h&&id!==R.host&&typeof msg.kind==='string')send(h,{t:'act',kind:msg.kind.slice(0,20),args:Array.isArray(msg.args)?msg.args.slice(0,4):[],from:id});
          break;}
        case 'note':case 'day':if(R.host===id)broadcast(R,id,msg);break;
        case 'c':msg.text=String(msg.text||'').slice(0,160);broadcast(R,id,msg);break;
        case 's':c.last=msg;broadcast(R,id,msg);break;
        case 'e':{
          const e=String(msg.e||'').slice(0,10);
          if(e==='ici'){
            if(Number.isFinite(msg.x)&&Number.isFinite(msg.z)&&Math.abs(msg.x)<=6&&msg.z>=-8&&msg.z<=6)
              broadcast(R,id,{t:'e',e,x:msg.x,z:msg.z});
          }else broadcast(R,id,{t:'e',e});
          break;}
        case 'fx': // geste visible par toute la salle (coup, portage, lancer)
          broadcast(R,id,{t:'fx',k:String(msg.k||'').slice(0,8),to:clean(msg.to,24)});break;
        case 'hit':case 'carry':case 'throw':{ // coup, portage, lancer : uniquement au joueur visé
          const to=R.players.get(clean(msg.to,24));
          if(to)send(to,{t:msg.t,from:id,dx:+msg.dx||0,dz:+msg.dz||0,vx:+msg.vx||0,vz:+msg.vz||0,vy:+msg.vy||0});
          break;}
        default:res.writeHead(400);return res.end();
      }
      res.writeHead(204);res.end();
    });
    return;
  }
  // --- Fichiers du jeu ---
  let file;try{file=path.normalize(path.join(ROOT,decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname)));}catch{res.writeHead(400);return res.end();}
  if(path.dirname(file)===storageDir&&/^[a-f0-9]{64}\.json(?:\.\d+\.tmp)?$/.test(path.basename(file))){res.writeHead(404);return res.end();}
  if(!file.startsWith(ROOT+path.sep)){res.writeHead(403);return res.end();}
  serveFile(req,res,file);
});
// Fichiers statiques : revalidation (ETag → 304), compression gzip mise en cache, lecture partielle (Range).
// Le navigateur vérifie toujours s'il y a une mise à jour (no-cache), mais ne retélécharge plus un fichier inchangé.
const COMPRESSIBLE=new Set(['.html','.js','.css','.json','.txt']);
const gzCache=new Map(); // fichier → {etag, buf}
function serveFile(req,res,file){
  fs.stat(file,(err,st)=>{
    if(err||!st.isFile()){res.writeHead(404);return res.end('Introuvable');}
    const ext=path.extname(file).toLowerCase(),head=req.method==='HEAD';
    const etag=`"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`;
    const base={'Content-Type':TYPES[ext]||'application/octet-stream','Cache-Control':'no-cache','ETag':etag,'Last-Modified':st.mtime.toUTCString(),'Vary':'Accept-Encoding'};
    if(req.headers['if-none-match']===etag){res.writeHead(304,base);return res.end();}
    const stream=(opts)=>{const r=fs.createReadStream(file,opts);r.on('error',()=>res.destroy());r.pipe(res);};
    if(COMPRESSIBLE.has(ext)&&(req.headers['accept-encoding']||'').includes('gzip')){
      const send=buf=>{res.writeHead(200,{...base,'Content-Encoding':'gzip','Content-Length':buf.length});head?res.end():res.end(buf);};
      const c=gzCache.get(file);if(c&&c.etag===etag)return send(c.buf);
      return fs.readFile(file,(e,data)=>{
        if(e){res.writeHead(500);return res.end();}
        zlib.gzip(data,{level:6},(e2,buf)=>{if(e2){res.writeHead(200,{...base,'Content-Length':data.length});return head?res.end():res.end(data);}gzCache.set(file,{etag,buf});send(buf);});
      });
    }
    const m=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range||'');
    if(m&&(m[1]||m[2])){ // vidéo : lecture partielle indispensable sur iPhone / iPad
      let start=m[1]?Number(m[1]):Math.max(0,st.size-Number(m[2])),end=m[1]&&m[2]?Number(m[2]):st.size-1;end=Math.min(end,st.size-1);
      if(start>end||start>=st.size){res.writeHead(416,{...base,'Content-Range':`bytes */${st.size}`});return res.end();}
      res.writeHead(206,{...base,'Accept-Ranges':'bytes','Content-Range':`bytes ${start}-${end}/${st.size}`,'Content-Length':end-start+1});
      return head?res.end():stream({start,end});
    }
    res.writeHead(200,{...base,'Accept-Ranges':'bytes','Content-Length':st.size});
    head?res.end():stream();
  });
}
// Hôte silencieux (onglet fermé brutalement, ordinateur en veille…) : un autre joueur actif prend le relais.
setInterval(()=>{
  const now=Date.now();
  for(const R of rooms.values()){
    if(R.players.size<2||!R.host)continue;
    const others=[...R.players].filter(([id,c])=>id!==R.host&&now-c.seen<3000);
    if(now-R.worldAt>HOST_TIMEOUT&&others.length){console.log('⚠ Hôte silencieux');pickHost(R,R.host);}
  }
},1000);
server.listen(PORT,'0.0.0.0',()=>{
  let interfaces={};
  try{interfaces=os.networkInterfaces();}catch{}
  const ips=Object.values(interfaces).flat().filter(i=>i&&i.family==='IPv4'&&!i.internal).map(i=>i.address);
  console.log('\n  ARI Factory Tycoon — serveur multijoueur prêt\n');
  console.log(`  Sur ce PC          : http://localhost:${PORT}/jeu-operateur.html`);
  for(const ip of ips)console.log(`  Pour tes amis (même réseau) : http://${ip}:${PORT}/jeu-operateur.html`);
  console.log('\n  Ctrl+C pour arrêter.\n');
});

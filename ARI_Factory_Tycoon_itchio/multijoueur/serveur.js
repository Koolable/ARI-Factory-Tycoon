// Serveur multijoueur d'ARI Factory Tycoon — aucune dépendance (Node.js 18+).
// Lancer depuis le dossier du jeu :  node multijoueur/serveur.js   (port 8080 par défaut, ou PORT=xxxx)
// Il sert les fichiers du jeu et relaie les messages entre joueurs d'une même salle (Server-Sent Events + POST).
const http=require('http'),fs=require('fs'),path=require('path'),os=require('os');
const ROOT=path.resolve(__dirname,'..'),PORT=Number(process.env.PORT)||8080;
const TYPES={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.mp4':'video/mp4','.txt':'text/plain; charset=utf-8','.glb':'model/gltf-binary'};
const rooms=new Map(); // salle → Map(id → {res, last, name})
const clean=(s,n)=>String(s||'').replace(/[^\p{L}\p{N} _\-'.]/gu,'').trim().slice(0,n);

function room(r){if(!rooms.has(r))rooms.set(r,new Map());return rooms.get(r);}
function broadcast(r,from,msg){const data=`data: ${JSON.stringify({...msg,from})}\n\n`;for(const [id,c] of room(r))if(id!==from)c.res.write(data);}

const server=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://x');
  // --- Flux d'événements : un joueur rejoint une salle ---
  if(url.pathname==='/mp/ping'){res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});return res.end('{"ok":true}');}
  if(url.pathname==='/mp/events'){
    const r=clean(url.searchParams.get('room'),24)||'ARI',id=clean(url.searchParams.get('id'),24),name=clean(url.searchParams.get('name'),18)||'Opérateur';
    if(!id){res.writeHead(400);return res.end();}
    res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-store','Connection':'keep-alive'});res.write('retry: 2000\n\n');
    const players=room(r);
    if(players.size>=8){res.write(`data: ${JSON.stringify({t:'full'})}\n\n`);return res.end();}
    players.get(id)?.res.end();
    // Le nouveau venu reçoit l'état actuel des autres joueurs.
    for(const [pid,c] of players)if(c.last)res.write(`data: ${JSON.stringify({...c.last,from:pid})}\n\n`);
    players.set(id,{res,last:null,name});broadcast(r,id,{t:'join',name});
    console.log(`+ ${name} a rejoint la salle ${r} (${players.size} joueur(s))`);
    const ping=setInterval(()=>res.write(': ping\n\n'),15000);
    req.on('close',()=>{clearInterval(ping);if(players.get(id)?.res===res){players.delete(id);broadcast(r,id,{t:'leave',name});console.log(`- ${name} a quitté la salle ${r}`);if(!players.size)rooms.delete(r);}});
    return;
  }
  // --- Envoi d'un message (position, chat, émote…) ---
  if(url.pathname==='/mp/send'&&req.method==='POST'){
    const r=clean(url.searchParams.get('room'),24)||'ARI',id=clean(url.searchParams.get('id'),24);let body='';
    req.on('data',c=>{body+=c;if(body.length>4096)req.destroy();});
    req.on('end',()=>{
      let msg;try{msg=JSON.parse(body);}catch{res.writeHead(400);return res.end();}
      const c=room(r).get(id);if(!c||typeof msg!=='object'||!msg){res.writeHead(403);return res.end();}
      if(msg.t==='c')msg.text=String(msg.text||'').slice(0,160);
      if(msg.t==='s')c.last=msg;
      broadcast(r,id,msg);res.writeHead(204);res.end();
    });
    return;
  }
  // --- Fichiers du jeu ---
  let file=path.normalize(path.join(ROOT,decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname)));
  if(!file.startsWith(ROOT+path.sep)){res.writeHead(403);return res.end();}
  fs.stat(file,(err,st)=>{
    if(err||!st.isFile()){res.writeHead(404);return res.end('Introuvable');}
    res.writeHead(200,{'Content-Type':TYPES[path.extname(file).toLowerCase()]||'application/octet-stream','Content-Length':st.size,'Cache-Control':'no-cache'});
    fs.createReadStream(file).pipe(res);
  });
});
server.listen(PORT,'0.0.0.0',()=>{
  const ips=Object.values(os.networkInterfaces()).flat().filter(i=>i&&i.family==='IPv4'&&!i.internal).map(i=>i.address);
  console.log('\n  ARI Factory Tycoon — serveur multijoueur prêt\n');
  console.log(`  Sur ce PC          : http://localhost:${PORT}/jeu-operateur.html`);
  for(const ip of ips)console.log(`  Pour tes amis (même réseau) : http://${ip}:${PORT}/jeu-operateur.html`);
  console.log('\n  Ctrl+C pour arrêter.\n');
});

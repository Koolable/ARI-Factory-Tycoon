(()=>{
'use strict';
// Éléments du DOM mémorisés : une recherche par élément au lieu de plusieurs centaines par image.
// Un élément remplacé (innerHTML) est retrouvé automatiquement grâce à isConnected.
const $=(()=>{const cache=new Map();return id=>{let e=cache.get(id);if(!e||!e.isConnected){e=document.getElementById(id);if(e)cache.set(id,e);else cache.delete(id);}return e;};})();
// Style écrit seulement s'il change (évite de relancer le calcul de mise en page à chaque image).
function sty(id,prop,val){const e=typeof id==='string'?$(id):id;if(!e)return;const c=e._sty||(e._sty={});if(c[prop]!==val){c[prop]=val;e.style[prop]=val;}}
// Décodage base64 rapide du modèle 3D (≈20 fois plus rapide qu'Uint8Array.from avec une fonction par caractère).
function decodeB64(b64){const s=atob(b64),u=new Uint8Array(s.length);for(let i=0;i<s.length;i++)u[i]=s.charCodeAt(i);return u.buffer;}
const economy=new Tycoon.Economy(), saved=Tycoon.read();economy.restore(saved?.economy);
let shopOpen=false, income=0, saveClock=0, motorParts=[], goal=null, wasFull=false, shake=0, tipTime=0, tipCooldown=0, warnClock=0;
const dispatch={x:3.8,z:4.2}, reception={x:4.45,z:-1.6,yaw:0}, dock={x:2.6,z:0};
let stockModel=null,stockColor=null;
const hasReel=()=>handling.location!=='none';
const stockReady=()=>!!economy.order&&economy.order.eta<=0;
const atReception=()=>Math.hypot(handling.cart.x-reception.x,handling.cart.z-reception.z)<.83;
const money=Tycoon.money;

const PHY=Tycoon.physics, RPM_PER_RAD=60/(2*Math.PI);
const reelMass=()=>PHY.coreMass+PHY.beltMass*reel.length;
const kmh=v=>(Math.abs(v)*3.6).toFixed(1).replace('.',',')+' km/h';
const INT_FMT=new Intl.NumberFormat('fr-FR');
const kg=m=>INT_FMT.format(Math.round(m))+' kg';
class GameMotion extends Reel.Motion {
  constructor(){super();this.manualRpm=null;this.galets=new PhysiqueAtelier.Galets();this.galets.prime(this.route);}
  get setpoint(){return Math.min(economy.maxRpm,this.manualRpm ?? super.setpoint*economy.maxRpm/10);}
  // Moment d'inertie d'une couronne pleine : I = m (R² + r²) / 2, plus le mandrin.
  get inertia(){
    const r=this.radius||.21,r0=.21;
    const guides=(this.route?.[1]?4*.5:0)+(this.route?.[10]?2.2*.5:0);
    return PHY.coreInertia+PHY.beltMass*this.length*(r*r+r0*r0)/2+guides*r*r;
  }
  get accel(){return Math.max(.6,Math.min(30,(.96*Tycoon.motors[economy.motor].torque-.12*Math.abs(this.rpm))/this.inertia*RPM_PER_RAD));}
  get brakeRate(){return Math.max(.8,Math.min(40,1.6*Tycoon.motors[economy.motor].torque/this.inertia*RPM_PER_RAD));}
  advance(dt){
    if(!(dt>0)||this.rpm*this.direction>=0)return super.advance(dt);
    const requested=this.direction,start=this.length,t=Math.min(dt,Math.abs(this.rpm)/this.brakeRate);
    this.direction=0;super.advance(t);
    this.direction=this.can(requested)?requested:0;
    if(dt-t>1e-8)super.advance(dt-t);
    this.velocity=this.moving?(this.length-start)/dt:0;return true;
  }
}
let sun=null;
const reel=new GameMotion(), player={x:2.81,z:-4.12,yaw:2.55,y:0,vy:0};
const handling=new Manutention();handling.setVehicle(Tycoon.vehicles[economy.vehicle],economy.vehicle);
if(saved){
  if(Number.isFinite(saved.length))reel.length=Math.max(0,Math.min(Reel.capacity,saved.length));reel.update();economy.peak=Math.max(reel.length,Math.min(Reel.capacity,economy.peak));
  if(Number.isFinite(saved.manualRpm))reel.manualRpm=Math.max(1,Math.min(economy.maxRpm,saved.manualRpm));
  const validPose=p=>p&&[p.x,p.z,p.yaw].every(Number.isFinite)&&Math.abs(p.x)<6&&p.z>-8&&p.z<6;
  if(validPose(saved.player))Object.assign(player,saved.player,{y:0,vy:0});
  if(validPose(saved.cart))Object.assign(handling.cart,saved.cart);
  if(saved.location==='cart'||saved.location==='none')handling.location=saved.location;
  if(saved.location==='ground'&&validPose(saved.ground)){handling.location='ground';handling.ground=saved.ground;}
}
const mounted=()=>handling.location==='machine'&&!handling.transfer;
reel.galets.restore(saved?.galets,mounted()?reel.route:null);
const station={x:2,z:-3.4}, input=new Map();
const obstacles=[[-1.02,1.26,-1.16,1.16],[-.60,.60,-2.87,-1.16],[-.40,.40,-8,-2.87],[-2.99,-2.20,1.38,1.82],[1.74,2.27,-3.64,-3.16],[-1.15,-1.02,-1.07,-.72]];
const fixtures=mobilierAtelier.map(({x,z,w,d})=>[x-w/2,x+w/2,z-d/2,z+d/2]);
const solids=[...obstacles,...fixtures];
const footVelocity={x:0,z:0};
let footing=0,pushEffort=0;
const feetDown=()=>player.vy<=.001&&player.y<=footing+.007;
const stage=$('stage'), buttons=[...document.querySelectorAll('[data-dir]')];
let panel=false,help=false,ready=false,phase=0,stride=0,last=0;
let scene,camera,renderer,actor,modelView,legs=[],arms=[],aim,desired,projected;
const distance=()=>Math.hypot(player.x-station.x,player.z-station.z);
const near=()=>distance()<=1.28;
function openPanel(open){
  if(shopOpen)return;
  if(open&&(handling.driving||!near()||!ready||help||ko.t>0||ko.carriedBy))return;
  panel=open;input.clear();footVelocity.x=footVelocity.z=0;$('panel').hidden=!open;
  if(open){Sfx.play('click');player.yaw=Math.atan2(player.x-station.x,player.z-station.z);buttons.find(b=>!b.disabled)?.focus({preventScroll:true});}
  else $('interact').focus({preventScroll:true});
  refresh();
}
function command(dir){
  if(!MP.remoteAction&&(shopOpen||!panel||help)||!mounted()||!reel.can(dir))return;
  if(powerCut&&dir!==0){notify('⚡ Coupure de courant : attends le retour de l’électricité.','warn');Sfx.play('error');return;}
  if((economy.broken||economy.repair)&&dir!==0){notify(economy.broken?'⚠ Machine en panne : répare-la d’abord.':'Entretien en cours…','warn');Sfx.play('error');return;}
  if(guestAct('command',[dir])){Sfx.play('click');press();return;}
  Sfx.play('click');press();reel.command(dir);modelView?.indicate(dir);refresh();
}
const dial=$('rpmDial');
function manual(value){
  if(!MP.remoteAction&&(!panel||help)||!Number.isFinite(value))return;
  if(guestAct('manual',[value]))return;
  reel.manualRpm=Math.min(economy.maxRpm,Math.max(1,Math.round(value)));
  worldAction('rpm',{rpm:reel.manualRpm});refresh();
}
dial.oninput=()=>manual(Number(dial.value));
$('rpmLess').onclick=()=>manual(Math.round(reel.setpoint)-1);
$('rpmMore').onclick=()=>manual(Math.round(reel.setpoint)+1);
$('rpmAuto').onclick=()=>{if(panel&&!help){if(guestAct('rpmAuto'))return;reel.manualRpm=null;worldAction('rpm',{rpm:null});refresh();}};

const requests=[
  {title:'Contrôle du marquage',detail:'Fais tourner la bobine entre 2 et 5 tr/min pendant 3 s.',low:2,high:5},
  {title:'Essai de cadence',detail:'Maintiens entre 20 et 30 tr/min pendant 3 s.',low:20,high:30},
  {title:'Contrôle de la bobine',detail:'Arrête la rotation, puis valide le contrôle au pupitre.',inspection:true}
];
let activeRequest=null, previousRequest=null, holdTime=0, noticeTime=0, completed=0;
function randomDelay(){return 10+Math.random()*12;}
let timeToRequest=randomDelay();
function resolveRequest(){
  previousRequest=activeRequest;activeRequest=null;holdTime=0;
  questEvent('check');completed++;economy.checksDone++;const reward=economy.effect('checks');economy.credit(reward);floatGain(reward);Sfx.play('cash');notify('Contrôle validé : +'+money(reward));checkGoals();persist();noticeTime=4;timeToRequest=randomDelay();
}
function updateRequests(dt){
  if(help||!mounted())return;
  noticeTime=Math.max(0,noticeTime-dt);
  const speed=Math.abs(reel.rpm);
  if(!activeRequest){
    if(speed<.1||noticeTime>0)return;
    timeToRequest-=dt;
    if(timeToRequest<=0){
      const pool=requests.filter(r=>(r.inspection||r.high<=economy.maxRpm));const available=pool.filter(r=>r!==previousRequest);
      activeRequest=(available.length?available:pool)[Math.floor(Math.random()*(available.length||pool.length))];
    }
  }else if(!activeRequest.inspection){
    holdTime=speed>=activeRequest.low-.001&&speed<=activeRequest.high+.001?holdTime+dt:0;
    if(holdTime>=3)resolveRequest();
  }
}
$('ackEvent').onclick=()=>{
  if(panel&&!help&&activeRequest?.inspection&&!reel.moving){if(guestAct('ack'))return;resolveRequest();refresh();}
};
function displayRequest(){
  const show=!!activeRequest||noticeTime>0;
  const message=activeRequest?activeRequest.title+' · '+activeRequest.detail+
    (activeRequest.inspection?'':' ('+Math.min(3,Math.floor(holdTime))+'/3 s)'):
    'Demande réussie · '+completed+' validée'+(completed>1?'s':'');
  for(const [id,visible] of [['panelEvent',panel],['fieldEvent',!panel]]){
    const box=$(id);box.hidden=!show||!visible||help;
    if(!box.hidden){
      box.classList.toggle('done',!activeRequest);
      const label=id==='panelEvent'?$('eventText'):box;
      if(label.textContent!==message)label.textContent=message;
    }
  }
  $('ackEvent').hidden=!activeRequest?.inspection;
  $('ackEvent').disabled=reel.moving;
}
function refresh(){
  goal=questGoal(objective());
  const state=!hasReel()?'Machine vide · installe une bobine':!mounted()?'Bobine déposée · moteur indisponible':reel.direction>0?(reel.rpm<0?'Inversion du sens…':'Enroulement'):reel.direction<0?(reel.rpm>0?'Inversion du sens…':'Déroulement'):reel.moving?'Freinage…':reel.percent===100?'Bobine pleine':'Machine à l’arrêt';
  function put(id,s){if($(id).textContent!==s)$(id).textContent=s;}
  const target=Math.round(reel.setpoint);
  dial.max=String(economy.maxRpm);
  if(Number(dial.value)!==target)dial.value=String(target);
  put('rpmSetting',(reel.manualRpm===null?'Auto':'Manuel')+' · '+target+' tr/min');
  dial.max=String(economy.maxRpm);$('rpmAuto').textContent='Profil automatique · '+economy.maxRpm+' → '+(economy.maxRpm/10).toFixed(1)+' tr/min';$('rpmMore').disabled=target>=economy.maxRpm;$('rpmLess').disabled=target<=1;
  $('rpmAuto').setAttribute('aria-pressed',String(reel.manualRpm===null));
  displayRequest();
  put('mission',goal.text);if(!goal.tour)put('missionStep','Production · étape '+goal.step+' / 6');
  put('state',state);put('footerState',state);$('footerState').classList.toggle('run',reel.moving);
  put('fill',reel.percent+' %');put('speed',Math.abs(reel.rpm).toFixed(1).replace('.',',')+' tr/min');sty('gauge','width',(100*reel.length/Reel.capacity)+'%');
  for(const b of buttons){const dir=Number(b.dataset.dir);b.disabled=!mounted()||!reel.can(dir);b.setAttribute('aria-pressed',String(dir===reel.direction));}
  refreshHandling();refreshTycoon();
  $('interact').hidden=panel||help||handling.driving;$('interact').disabled=!ready||!near();
  refreshTour();
  put('interact',!ready?'Chargement de l’atelier…':near()?'Utiliser le pupitre · E':'Pupitre à '+distance().toFixed(1).replace('.',',')+' m');
}
function handleAction(action){
  if(!MP.remoteAction&&(ko.t>0||ko.carriedBy))return; // KO : plus d'actions (sauf celles des amis exécutées par l'hôte)
  if(!MP.remoteAction&&(shopOpen||panel||help)||!ready||handling.transfer)return;
  if(action==='grip'&&!handling.driving&&!MP.remoteAction&&sampleOwner()===localActorId()){notify('Remets le rouleau témoin avant de prendre le timon.');return;}
  footVelocity.x=footVelocity.z=0;if(action!=='grip')press();
  if(action==='grip'&&MP.on&&!handling.driving&&MP.driverId&&MP.driverId!==MP.id){notify('Un autre joueur conduit déjà cet engin.','warn');return;}
  if(action!=='grip'&&guestAct('handle',[action]))return;
  if(action==='grip'){
    const wasDriving=handling.driving;
    handling.toggle(player,clearAt);input.clear();
    if(wasDriving&&!handling.driving){
      const c=handling.cart,sn=Math.sin(c.yaw),cs=Math.cos(c.yaw);
      for(const [side,along] of [[.85,1.12],[-.85,1.12],[0,2.1],[1,.3],[-1,.3]]){
        const x=c.x+side*cs+along*sn,z=c.z-side*sn+along*cs;
        if(overlap(x,z)<1e-8){Object.assign(player,{x,z});break;}
      }
    }
    if(handling.driving&&!wasDriving){
      notify(matchMedia('(pointer:coarse),(max-width:680px)').matches?'Flèches pour conduire · ■ pour freiner.':'Z/S : avancer ou reculer · Q/D : braquer · Maj : manœuvrer · Espace : freiner');
    }
    if(mpIsHost()){MP.driverId=handling.driving?MP.id:null;if(handling.driving&&handling.autopilot)endAuto();}
    else if(MP.on){if(handling.driving)MP.claimAt=Date.now();guestAct('drive',[{driving:handling.driving,cart:{...handling.cart},speed:handling.speed,turnRate:handling.turnRate,steer:handling.steer,wheelPhase:handling.wheelPhase}]);}
  }else if(economy.workshop.cargo){
    notify('Palette préparée à bord · V au quai pour expédier.');
  }else if(action==='transfer'&&takePack()){
    Sfx.play('load');
  }else if(action==='place'){
    if(canPlace())handling.start('ground',reel);
  }else if(handling.location==='none'){
    if(handling.driving&&!receiveStock())takeFromStock();
  }else if(handling.location==='ground'||handling.location==='machine'){
    if(handling.start('cart',reel))Sfx.play('load');
  }else if(handling.start('machine',reel))Sfx.play('load');
  worldAction('reel-handling',{world:worldSnapshot()});refresh();
}
function receiveStock(){
    if(!handling.rolling&&stockReady()&&atReception()){
      const grade=economy.receive();economy.grade=grade;economy.peak=0;reel.length=0;reel.command(0,true);reel.update();
      handling.location='ground';handling.ground={...reception};
      // Allow the same approach tolerance as the marked reception area.
      if(!handling.start('cart',reel)){notify('Bobine réceptionnée : approche les fourches puis R.');}
      else {notify('Bobine récupérée : installe-la au quai jaune.');Sfx.play('load');}
      modelView?.paint(reel);applyEquipment();worldAction('reel-handling',{world:worldSnapshot()});persist();return true;
    }
    return false;
}
function canPlace(){
  const c=handling.cart,spot=Contacts.box(c.x,c.z,1.02,1.03,c.yaw);
  return !palletBoxes().some(b=>Contacts.penetration(spot,b)>.001)&&clearAt(c.x,c.z,.79)&&(!economy.order||Math.hypot(handling.cart.x-reception.x,handling.cart.z-reception.z)>1.35);}
function refreshHandling(){
  const {driving,location,transfer}=handling, loaded=location==='cart';
  const jump=$('jumpBtn'),precision=$('touchRun');
  if(jump.dataset.drive!==String(driving)){
    jump.dataset.drive=String(driving);jump.setAttribute('aria-label',driving?'Freiner':'Sauter');
    precision.dataset.drive=String(driving);precision.setAttribute('aria-label',driving?'Vitesse de manœuvre':'Courir');
  }
  const vname=Tycoon.vehicles[economy.vehicle].name;if($('handlingTitle').textContent!==vname)$('handlingTitle').textContent=vname;
  const dock=handling.atDock(),close=handling.inReach(player);
  $('handling').hidden=!ready||panel||help||(!driving&&!close);
  const grip=$('grip'),move=$('handleReel'),place=$('placeReel');
  const cabin=economy.vehicle>=3;
  grip.textContent=cabin?(driving?'F · Descendre':'F · Monter à bord'):(driving?'F · Lâcher le timon':'F · Prendre le timon');
  grip.disabled=!!transfer||handling.rolling||(!driving&&!close);
  move.hidden=!driving;place.hidden=!driving||!loaded;
  move.textContent=loaded?'R · Charger la machine':location==='none'?'R · Récupérer la commande':location==='ground'?'R · Reprendre la palette':'R · Décharger la machine';
  move.disabled=!!transfer||handling.rolling||reel.moving||(location==='none'?(!stockReady()||!atReception()):location==='ground'?!handling.nearPallet():!dock);
  place.disabled=!!transfer||handling.rolling||!canPlace();
  const c=handling.handle(),dist=Math.hypot(player.x-c.x,player.z-c.z);
  const msg=transfer?'Transfert en cours…':driving&&handling.rolling?'Arrête l’engin pour manipuler la palette.':!driving?(close?(cabin?'Poste de conduite à portée':'Timon à portée'):'Timon à '+dist.toFixed(1).replace('.',',')+' m'):
    reel.moving&&dock?'Arrête la bobine au pupitre avant le transfert.':loaded?'Pose la palette ici ou recharge la machine dans le cercle jaune.':
    location==='none'?(stockReady()?'Zone bleue : '+Math.hypot(handling.cart.x-reception.x,handling.cart.z-reception.z).toFixed(1)+' m · R pour récupérer.':'Commande une nouvelle bobine (B).'):location==='ground'?'Amène les fourches sous la palette.':'Amène les fourches dans le cercle jaune, côté moteur.';
  const warn=(handling.location==='cart'||economy.workshop.cargo)&&handling.tip>.8&&!transfer;
  const hint=warn?'⚠ Ralentis : la charge risque de glisser !':msg;
  if($('handlingHint').textContent!==hint)$('handlingHint').textContent=hint;
  $('handlingHint').classList.toggle('danger',warn);
  const load=cargo(),phys='Masse totale · '+kg(load.mass+handling.spec.mass);
  if($('handlingPhys').textContent!==phys)$('handlingPhys').textContent=phys;
  const tip=Math.min(1.2,handling.tip);
  sty('tipFill','width',Math.round(100*(1-tip/1.2))+'%');sty('tipFill','background',tip>1?'#ff5a4e':tip>.8?'#ffb347':'#7fd69a');
}
$('grip').onclick=()=>handleAction('grip');
$('handleReel').onclick=()=>handleAction('transfer');
$('placeReel').onclick=()=>handleAction('place');
function showHelp(on){if(shopOpen)return;help=on;input.clear();$('help').hidden=!on;$('helpBtn').setAttribute('aria-expanded',on);$('panel').hidden=!panel||on;refresh();}
$('interact').onclick=()=>openPanel(true);$('leave').onclick=()=>openPanel(false);
$('helpBtn').onclick=()=>showHelp(!help);$('hideHelp').onclick=()=>showHelp(false);
for(const b of buttons)b.onclick=()=>command(Number(b.dataset.dir));
const keymap={z:'up',w:'up',arrowup:'up',s:'down',arrowdown:'down',q:'left',a:'left',arrowleft:'left',d:'right',arrowright:'right'};
addEventListener('keydown',e=>{
  if($('workBoard').open){if(e.key==='Escape')$('workBoard').close();return;}
  if(!e.repeat&&e.key.toLowerCase()==='p'&&!e.target?.closest?.('input,textarea,select')&&!menuOpen&&!dayOpen&&!shopOpen){openBoard('plan');return;}
  if(e.target?.closest?.('input,textarea,select'))return; // on tape dans un champ : pas de commandes de jeu
  if(e.ctrlKey||e.altKey||e.metaKey)return;
  if(dayOpen){if(e.key==='Enter'||e.key==='Escape'){e.preventDefault();$('dayNext').click();}return;}
  if(menuOpen){if(e.key==='Escape'){e.preventDefault();toggleMenu(false);}return;}
  if(!$('questModal').hidden){if(e.key==='Escape'||e.key.toLowerCase()==='j'){e.preventDefault();toggleQuests(false);}return;}
  if(!e.repeat&&e.key.toLowerCase()==='j'&&!shopOpen){e.preventDefault();toggleQuests(true);return;}
  if(!e.repeat&&e.key.toLowerCase()==='y'&&MP.on&&!shopOpen&&!help){e.preventDefault();pingHere();return;}
  if(e.key==='Enter'&&MP.on&&!shopOpen){e.preventDefault();openChat();return;}
  if(!e.repeat&&e.key.toLowerCase()==='x'&&!shopOpen){e.preventDefault();friendAction();return;}
  if(!e.repeat&&e.key.toLowerCase()==='k'&&!shopOpen){e.preventDefault();useRepairKit();return;}
  if(!e.repeat&&e.key.toLowerCase()==='h'&&!shopOpen){e.preventDefault();toggleDetails();return;}
  if(e.key==='Shift')runHeld=true;
  if(!e.repeat&&e.key.toLowerCase()==='c'&&!shopOpen&&!panel){camFollow=!camFollow;try{localStorage.setItem('ari-cam-follow',camFollow?'1':'0');}catch{}notify(camFollow?'🎥 Caméra : suit le personnage':'🎥 Caméra : libre (fixe)');return;}
  if(!e.repeat&&e.key.toLowerCase()==='t'&&!shopOpen){e.preventDefault();togglePhone();return;}
  if(handling.driving&&!shopOpen&&!help&&!panel){
    if(e.code==='Space'){e.preventDefault();input.set(e.code,'brake');return;}
    if(e.key.toLowerCase()==='n'){if(!e.repeat)Sfx.play('horn');return;}
  }
  if(e.code==='Space'){e.preventDefault();if(!e.repeat)jump();return;}
  if(!e.repeat&&e.key.toLowerCase()==='b'){e.preventDefault();toggleShop(!shopOpen);return;}
  if(shopOpen){if(e.key==='Escape')toggleShop(false);const n=Number(e.key);if(n>=1&&n<=8){shopTabSet(['tips','prod','usine','staff','veh','cons','style','goals'][n-1]);Sfx.play('click');}return;}
  if(!e.repeat&&e.key.toLowerCase()==='v'&&!panel&&!help){e.preventDefault();ship();return;}

  const k=e.key.toLowerCase(),dir=keymap[k];
  if(dir){if(!help&&!panel){e.preventDefault();input.set(e.code,dir);}else if(panel&&(dir==='left'||dir==='right')){e.preventDefault();guideInput[dir==='left'?'l':'r']=true;}}
  else if(!e.repeat&&['f','r','g'].includes(k)&&!panel&&!help){e.preventDefault();handleAction({f:'grip',r:'transfer',g:'place'}[k]);}
  else if(!e.repeat&&k==='e'&&!help){e.preventDefault();if(!pressTour())openPanel(!panel);}
  else if(!e.repeat&&k==='escape'){if(help)showHelp(false);else if(panel)openPanel(false);else if(phoneOpen)togglePhone(false);else toggleMenu(true);}
});
addEventListener('keyup',e=>{if(e.key.toLowerCase()==='e')releaseTour();input.delete(e.code);{const d=keymap[e.key.toLowerCase()];if(d==='left')guideInput.l=false;if(d==='right')guideInput.r=false;}if(e.key==='Shift')runHeld=false;if(e.code==='Space')e.preventDefault();});
function resetInput(){tourUI.held=null;input.clear();last=0;runHeld=false;$('touchRun').classList.remove('on');}
addEventListener('blur',resetInput);document.addEventListener('visibilitychange',resetInput);
$('jumpBtn').onpointerdown=e=>{
  e.preventDefault();
  if(!handling.driving){jump();return;}
  e.currentTarget.setPointerCapture(e.pointerId);input.set(e.pointerId,'brake');
};
$('jumpBtn').onpointerup=$('jumpBtn').onpointercancel=$('jumpBtn').onlostpointercapture=e=>input.delete(e.pointerId);
for(const b of document.querySelectorAll('[data-move]')){
  b.onpointerdown=e=>{e.preventDefault();if(panel||help||shopOpen)return;b.setPointerCapture(e.pointerId);input.set(e.pointerId,b.dataset.move);};
  b.onpointerup=b.onpointercancel=b.onlostpointercapture=e=>input.delete(e.pointerId);
}
const fixedBoxes=solids.map(Contacts.fromEdges);
function palletBoxes(){
  const pallets=[];
  if(handling.location==='ground'&&handling.ground){const p=handling.ground;pallets.push(Contacts.box(p.x,p.z,1.02,1.03,p.yaw));}
  if(stockReady())pallets.push(Contacts.box(reception.x,reception.z,1.05,1));
  economy.workshop.slots.forEach((v,i)=>{if(v){const p=slotPos(i);pallets.push(Contacts.box(p.x,p.z,.92,.95));}});
  return pallets;
}
function fixedDepth(x,z,r,walk=false){
  let depth=Math.max(0,-6+r-x,x-6+r,-7.6+r-z,z-5.2+r);
  for(let i=0;i<fixedBoxes.length;i++){
    if(walk&&i===2)continue;
    depth=Math.max(depth,Contacts.circle(x,z,r,fixedBoxes[i]));
  }
  return depth;
}
function supportAt(x,z,fromHeight){
  if(handling.driving||fromHeight<.37)return null;
  return props.find(p=>p.kind==='box'&&fromHeight>=p.height-.017&&Math.abs(x-p.x)<.235&&Math.abs(z-p.z)<.235)||null;
}
function overlap(x,z,r=.22){
  let depth=fixedDepth(x,z,r,true);
  const c=handling.cart,cart=Contacts.vehicle(c.x,c.z,c.yaw,economy.vehicle,cargo().mass);
  const boxes=[...cart.body,...palletBoxes()];
  if(player.y<.24||cargo().mass>25)boxes.push(...cart.forks);
  if(course.visible&&player.y<.34)boxes.push(...course.hurdles.map(Contacts.fromEdges));
  for(const b of boxes)depth=Math.max(depth,Contacts.circle(x,z,r,b));
  for(const n of Object.values(npcs)){
    if(n.pos&&n.obj?.visible&&!n.riding&&Math.abs(n.obj.position.y-player.y)<.8)
      depth=Math.max(depth,r+.19-Math.hypot(n.pos.x-x,n.pos.z-z));
  }
  if(MP.on)for(const peer of MP.players.values()){
    const n=peer.target;if(n&&!n.drv&&!n.cr&&!n.ko&&Math.abs((n.y||0)-player.y)<.75)
      depth=Math.max(depth,r+.19-Math.hypot(n.x-x,n.z-z));
  }
  return depth;
}
function moveFoot(dx,dz){
  const before=overlap(player.x,player.z);
  const ok=(x,z,depth)=>{const d=overlap(x,z);return d<=1e-8||d<depth-1e-8;};
  if(ok(player.x+dx,player.z+dz,before)){player.x+=dx;player.z+=dz;return;}
  if(dx&&ok(player.x+dx,player.z,before))player.x+=dx;else if(dx)footVelocity.x=0;
  if(dz&&ok(player.x,player.z+dz,overlap(player.x,player.z)))player.z+=dz;else if(dz)footVelocity.z=0;
}
function clearAt(x,z,r=.22){return fixedDepth(x,z,r)===0;}
function vehicleContact(pallets,load){
  const obstacles=course.visible?[...fixedBoxes,...course.hurdles.map(Contacts.fromEdges)]:fixedBoxes;
  const people=[];
  if(handling.autopilot&&!handling.driving)people.push(player);
  for(const n of Object.values(npcs))if(n.pos&&n.obj.visible&&!n.riding)people.push({x:n.pos.x,z:n.pos.z,y:n.obj.position.y});
  if(MP.on)for(const peer of MP.players.values()){
    const p=peer.target;
    if(p&&!p.drv&&!p.cr&&peer.id!==MP.driverId)people.push(p);
  }
  return (x,z,yaw)=>{
    const parts=Contacts.vehicle(x,z,yaw,economy.vehicle,load);
    let depth=0;
    for(const group of [parts.forks,parts.body])for(const part of group){
      depth+=Contacts.wallDepth(part);
      for(const person of people){
        if(group===parts.body||person.y<(load>25?1.2:.24))depth+=Contacts.circle(person.x,person.z,.22,part);
      }
      for(const b of obstacles)depth+=Contacts.penetration(part,b);
      // Seules des fourches libres peuvent entrer sous une palette à reprendre.
      if(group===parts.body||load>25)for(const b of pallets)depth+=Contacts.penetration(part,b);
    }
    return depth;
  };
}
// --- Déplacement à pied : marche, course (Maj) et saut (Espace) avec gravité ---
let camion=null,runHeld=false,jumpQueued=0,spine=null,headGroup=null,decor=null;
const GRAVITY=9.81,JUMP_SPEED=4.0;
const anim={t:0,land:0,squash:0,focus:0,step:0};
function walk(dt){
  if(koTick(dt))return; // porté par un ami : il ne contrôle plus son personnage
  const directions=new Set(ko.t>0?[]:input.values()),horizontal=Number(directions.has('right'))-Number(directions.has('left')),vertical=Number(directions.has('up'))-Number(directions.has('down'));
  const len=Math.hypot(horizontal,vertical),ox=player.x,oz=player.z;
  jumpQueued=Math.max(0,jumpQueued-dt);
  const support=supportAt(player.x,player.z,player.y);footing=support?.height||0;
  const grounded=feetDown();pushEffort*=Math.exp(-5*dt);
  if(support&&grounded)moveFoot(support.vx*dt,support.vz*dt);
  if(!panel&&!help&&!shopOpen&&!handling.transfer){
    let dx=len?(-.83205*horizontal-.55470*vertical)/len:0,dz;
    const dz0=len?(-.55470*horizontal+.83205*vertical)/len:0,dx0=dx;[dx,dz]=panel?[dx0,dz0]:rot(dx0,dz0,camYaw);
    if(handling.driving){
      const load=cargo();
      handling.move(player,vertical,horizontal,dt,vehicleContact(palletBoxes(),load.mass),load,directions.has('brake'),runHeld);
      footVelocity.x=footVelocity.z=0;
    }else{
      if(grounded&&jumpQueued>0){player.vy=JUMP_SPEED;jumpQueued=0;anim.squash=.45;Sfx.play('jump');}
      // En l'air, on garde son élan : très peu de contrôle de trajectoire.
      const carryingSample=sampleOwner()===localActorId();
      const top=(runHeld?3.6:2.15)*(carryingSample?.88:1),accel=(grounded?(len?(runHeld?10:8):12):1.6)*(onBelt()?.22:1); // le tapis glisse
      const ax=dx*top-footVelocity.x,az=dz*top-footVelocity.z;
      const ratio=Math.min(1,accel*dt/Math.max(.00001,Math.hypot(ax,az)));
      if(grounded||len){footVelocity.x+=ax*ratio;footVelocity.z+=az*ratio;}
      moveFoot(footVelocity.x*dt,footVelocity.z*dt);
    }
  }
  footing=supportAt(player.x,player.z,player.y)?.height||0;
  if(player.y>footing+.0001||player.vy>0){
    player.y+=player.vy*dt-.5*GRAVITY*dt*dt;player.vy-=GRAVITY*dt;
    if(player.y<=footing){
      const impact=-player.vy;player.y=footing;player.vy=0;
      anim.land=Math.min(1,impact/4.2);if(impact>2.5&&footing===0)dust(player.x,player.z,6);
      if(impact>.75)Sfx.play(impact>3?'land':'step');
    }
  }else if(!ko.carriedBy)player.y=footing;
  const travel=Math.hypot(player.x-ox,player.z-oz);
  if(travel>.00001){
    const target=Math.atan2(ox-player.x,oz-player.z);
    const difference=target-player.yaw;
    if(!handling.driving&&!(ko.t>0))player.yaw+=Math.atan2(Math.sin(difference),Math.cos(difference))*(1-Math.exp(-15*dt));
    if(feetDown()){const run=handling.driving?0:Math.min(1,Math.max(0,(travel/dt-2.15)/1.45));phase+=travel*2*Math.PI/AnimationAtelier.cycle(run);}
  }
  stride+=((dt>0&&feetDown()?Math.min(1,travel/dt/1.35):0)-stride)*(1-Math.exp(-13*dt));
  // Bruit de pas à chaque appui au sol.
  const step=Math.floor(phase/Math.PI);
  if(step!==anim.step){anim.step=step;const seated=handling.driving&&economy.vehicle>=2;if(stride>.4&&feetDown()&&!seated)Sfx.play('step');}
  beltTick(dt);
}
function jump(){
  if(panel||help||shopOpen||ko.t>0||ko.carriedBy)return;
  if(handling.driving)return;
  jumpQueued=.15;
}
// --- Squelette : bassin, colonne (buste), tête, épaules, coudes, hanches, genoux ---
let localRig;
function rig(){
  localRig=AnimationAtelier.rig(actor);
  ({legs,arms,spine,head:headGroup}=localRig);
}
const ease=(v,target,rate,dt)=>v+(target-v)*(1-Math.exp(-rate*dt));
const gestureTime={take:.85,give:.9,scan:.82,adjust:.95,lever:.44,celebrate:1.55};
const localGesture={kind:'',start:0};
function playGesture(kind){
  if(MP.remoteAction||!gestureTime[kind])return;
  localGesture.kind=kind;localGesture.start=tourTime();
}
function actorWork(){
  const elapsed=tourTime()-localGesture.start,duration=gestureTime[localGesture.kind]||1;
  let gesture=elapsed<=duration?localGesture.kind:'',gestureT=gesture?elapsed/duration:0;
  let tool='',carry=sampleOwner()===localActorId();
  if(tourUI.held){gesture='adjust';gestureT=.5;}
  if(gesture==='give'&&gestureT<.58)carry=true;
  if(gesture==='take'&&gestureT<.34)carry=false;
  if(!handling.driving&&!ko.t){
    if(phoneOpen)tool='phone';
    else if(tourUI.key){const act=Tournees.current(economy.tour)?.action;tool=act==='scan'?'scanner':act==='adjust'?'wrench':'';}
  }
  return {gesture,gestureT,tool,carry};
}
function animateActor(dt){
  anim.t+=dt;
  const drive=handling.driving,sp=Math.hypot(footVelocity.x,footVelocity.z);
  const run=Math.min(1,Math.max(0,(sp-2.15)/1.45));
  anim.land=Math.max(0,anim.land-dt*3.1);anim.squash=Math.max(0,anim.squash-dt*4);
  const a=goal?.target?Math.atan2(player.x-goal.target.x,player.z-goal.target.z)-player.yaw:0;
  const look=goal?.target?Math.atan2(Math.sin(a),Math.cos(a))*(1-.65*stride):Math.sin(anim.t*.45)*.34*(1-stride);
  AnimationAtelier.pose(localRig,{...actorWork(),x:player.x,y:player.y,z:player.z,yaw:player.yaw,time:anim.t,phase,
    move:drive?Math.min(1,Math.abs(handling.speed)/1.1):stride,run,air:!feetDown(),vy:player.vy,push:pushEffort,drive,
    ...(drive?handling.driverPose():null),
    effort:drive?Math.min(1,cargo().mass/900)*Math.min(1,Math.abs(handling.speed)*2):0,
    land:Math.max(anim.squash,.85*anim.land),look,panel},dt);
}

const debugRotation=new URLSearchParams(location.search).get('debug')==='rotation';
let mpVisualStatusAt=0;
const rotationReseau=new RotationReseau();
function mpVisualStatus(now=performance.now()){
  const sync=$('mwSync');
  const stale=mpGuest()&&MP.worldReady&&rotationReseau.stale(now);
  sync.hidden=!MP.on;
  if(MP.on){
    const label=mpIsHost()?'Hôte':!MP.worldReady?'Synchro…':stale?'Signal en attente':'Synchronisé';
    if(sync.textContent!==label)sync.textContent=label;
    sync.classList.toggle('sync-wait',stale||!MP.worldReady);
  }
  let chip=$('ariSyncVisual');
  if(!MP.on||!debugRotation){if(chip)chip.remove();return;}
  if(!chip){
    chip=document.createElement('div');chip.id='ariSyncVisual';
    chip.style.cssText='position:fixed;bottom:57px;right:9px;z-index:1000;background:#142b31e8;color:#ffe267;border:1px solid #ffe267;border-radius:8px;padding:5px 8px;font:12px system-ui;pointer-events:none';
    document.body.append(chip);
  }
  const age=rotationReseau.age(now), rpm=mpIsHost()?reel.rpm:MP.remoteRpm;
  chip.textContent='⚙ Rotation '+(mpIsHost()?'HÔTE':MP.worldReady?'REÇUE':'EN ATTENTE')+' · '+Number(rpm||0).toFixed(1)+' tr/min'+(!mpIsHost()&&Number.isFinite(age)?' · '+(age/1000).toFixed(1)+'s':'')+(stale?' · signal en attente':'');
  if(modelView)chip.dataset.rotation=String(modelView.rotors[0]?.rotation.x??'');
  else chip.dataset.rotation=String(mpVisualAngle(now));
}
function mpVisualAngle(now=performance.now()){
  return mpGuest()&&MP.worldReady&&mounted()?rotationReseau.angle(now)??reel.angle:reel.angle;
}
function draw3(dt){
  const w=stage.clientWidth,h=stage.clientHeight,pr=renderer.getPixelRatio();
  if(renderer.domElement.width!==Math.floor(w*pr)||renderer.domElement.height!==Math.floor(h*pr)){renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();}
  handling.paint(reel.radius);
  followCamera(dt);animateActor(dt);animateExtras(dt);friendPose(actor,ko.t>0,!!ko.carriedBy,player.yaw,anim.t);if(carrying&&!handling.driving)for(const a of arms){a.arm.rotation.x=2.7;a.elbow.rotation.x=.5;}
  anim.throwT=Math.max(0,(anim.throwT||0)-dt);if(anim.throwT>0&&!handling.driving)for(const a of arms){a.arm.rotation.x=2.3;a.elbow.rotation.x=.15;}
  if(anim.punch>0&&!handling.driving){const R=arms.find(a=>a.side===-1);if(R){R.arm.rotation.x=1.6;R.elbow.rotation.x=.05;}spine.rotation.y-=.25;}updateNpcs(dt);updatePuffs(dt);drawMinimap();camion?.update(dt,economy.truck,GRADE_COLORS,economy.effect('fleet'),handling.cart);decor?.tick(dt,{broken:!!economy.broken,running:mounted()&&reel.moving,full:mounted()&&reel.percent===100,empty:!hasReel()});
  const t=1-Math.exp(-4.2*dt),narrow=Math.max(1,Math.min(1.7,1.18/camera.aspect));
  const driving=handling.driving&&!panel,lead=driving?Math.max(-.55,Math.min(.9,handling.speed*.38)):0;
  const work=goal?.tour&&tourUI.key&&!panel&&!driving?goal.target:null;
  anim.focus=ease(anim.focus,work?1:0,3.8,dt);
  const fx=driving?handling.cart.x-Math.sin(handling.cart.yaw)*lead:panel?.3:player.x+.13*footVelocity.x+(work?(work.x-player.x)*.25*anim.focus:0);
  const fz=driving?handling.cart.z-Math.cos(handling.cart.yaw)*lead:panel?-1.35:player.z+.13*footVelocity.z+(work?(work.z-player.z)*.25*anim.focus:0);
  desired.set(fx,.88+player.y*.35,fz);aim.lerp(desired,t);
  const zoom=panel?1:camZoom*(1-.15*anim.focus),dist=(panel?5.7:5)*narrow*zoom,[ox,oz]=panel?[.5547,-.83205]:rot(.5547,-.83205,camYaw);
  desired.set(fx+ox*dist,(panel?3.7:3.35)*narrow*zoom,fz+oz*dist);camera.position.lerp(desired,t);protectCamera?.(aim,camera.position,camion);camera.lookAt(aim);
  if(shake>0){const k=shake*shake*.09;camera.position.x+=(Math.random()-.5)*k;camera.position.y+=(Math.random()-.5)*k;camera.position.z+=(Math.random()-.5)*k;shake=Math.max(0,shake-dt*2.2);}
  applySway();updateWorld(dt);
  if(stockModel){stockModel.visible=stockReady();if(stockReady())stockColor.color.setHex(Tycoon.grades[economy.order.grade].color===0xffffff?0x9ca9ad:Tycoon.grades[economy.order.grade].color);}
  if(modelView){
    modelView.paintGuides(guideAngles());
    if(mpGuest()&&MP.worldReady)modelView.paintRotation(mpVisualAngle());
  }
  renderer.render(scene,camera);
  if(goal?.target){projected.set(goal.target.x,1.5,goal.target.z).project(camera);placePin((projected.x+1)*w/2,(1-projected.y)*h/2,projected.z>=-1&&projected.z<=1);}else placePin(0,0,false);
}
function placePin(x,y,visible=true){
  const pin=$('pin'),arrow=$('offArrow'),label=goal?.target?.label||'';if(pin.textContent!==label)pin.textContent=label;
  const W=stage.clientWidth,H=stage.clientHeight,blocked=!label||panel||help||shopOpen||menuOpen||(goal.tour&&!$('tourPrompt').hidden);
  // Ne pas poser l'étiquette sur la jauge machine ni sur la mini-carte.
  const over=id=>{const e=$(id);if(!e||e.hidden)return false;const r=e.getBoundingClientRect(),sr=stage.getBoundingClientRect();return x>=r.left-sr.left-10&&x<=r.right-sr.left+10&&y>=r.top-sr.top-10&&y<=r.bottom-sr.top+24;};
  const on=visible&&x>=35&&x<=W-35&&y>=40&&y<=H-12&&!over('mwidget')&&!over('minimap');
  pin.hidden=blocked||!on;pin.style.left=x+'px';pin.style.top=y+'px';
  // Objectif hors de l'écran : flèche au bord qui indique la direction.
  if(blocked||on||!arrow){if(arrow)arrow.hidden=true;return;}
  let dx=x-W/2,dy=y-H/2;if(!visible){dx=-dx;dy=-dy;}
  const a=Math.atan2(dy,dx),mx=W/2-54,my=H/2-60,k=Math.min(Math.abs(mx/(Math.cos(a)||1e-6)),Math.abs(my/(Math.sin(a)||1e-6)));
  arrow.hidden=false;arrow.style.left=(W/2+Math.cos(a)*k)+'px';arrow.style.top=(H/2+Math.sin(a)*k)+'px';
  arrow.querySelector('b').style.transform='rotate('+a+'rad)';const sp=arrow.querySelector('span');if(sp.textContent!==label)sp.textContent=label;
}
function fallback(){
  if(ready&&!renderer)return;
  renderer=null;modelView=null;$('world').hidden=true;$('plan').hidden=false;ready=true;refresh();
}
function drawPlan(){
  drawMinimap();
  const c=$('plan');if(panel&&mounted()){const visual=Object.create(reel);visual.angle=mpVisualAngle();visual.guideAngles=guideAngles();Reel.drawSide(c,visual);$('pin').hidden=true;return;}
  const w=c.clientWidth,h=c.clientHeight,pr=Math.min(devicePixelRatio,2);
  if(c.width!==Math.round(w*pr)||c.height!==Math.round(h*pr)){c.width=Math.round(w*pr);c.height=Math.round(h*pr);}
  const g=c.getContext('2d');g.setTransform(pr,0,0,pr,0,0);g.fillStyle='#253b49';g.fillRect(0,0,w,h);
  const s=Math.min(w/14,h/12),P=(x,z)=>[w*.5+s*(-.83205*x-.5547*(z+1.6)),h*.53+s*(.5547*x-.83205*(z+1.6))];
  function path(coords,fill){g.beginPath();coords.forEach(([x,z],i)=>{const a=P(x,z);if(i)g.lineTo(...a);else g.moveTo(...a);});g.closePath();g.fillStyle=fill;g.fill();}
  const rect=(l,r,t,b,col)=>path([[l,t],[r,t],[r,b],[l,b]],col);
  rect(-6.12,6.12,-7.75,5.35,'#38515c');rect(-3.6,3.6,-4.8,3.6,'#3a6367');
  for(let i=-12;i<=12;i++){rect(i,i+.018,-15,15,'#46606b');rect(-15,15,i,i+.018,'#46606b');}
  const markLine=(l,r,t,b,color)=>{g.beginPath();[[l,t],[r,t],[r,b],[l,b]].forEach(([x,z],i)=>{if(i)g.lineTo(...P(x,z));else g.moveTo(...P(x,z));});g.closePath();g.strokeStyle=color;g.lineWidth=1.2;g.stroke();};
  markLine(-6.12,6.12,-7.75,5.35,'#8fa6ad');markLine(-3.6,3.6,-4.8,3.6,'#ccac65');
  obstacles.forEach(([l,r,t,b],i)=>rect(l,r,t,b,['#375b58','#627776','#393e41','#738782','#deb357','#536568'][i]));
  for(const [i,f] of fixtures.entries()){
    rect(...f,mobilierAtelier[i].color);
    const [l,r,t,b]=f;
    if(i===0)for(let k=0;k<4;k++)rect(l+.15+k*.86,l+.76+k*.86,t+.12,b-.12,'#b99b71');
    else rect(l+.15,l+.58,t+.17,b-.15,'#556e73');
  }
  if(mounted()){
    rect(-.42,.42,-reel.radius,reel.radius,'#1d2829');
    // Repère de rotation visible en vue de dessus, y compris sur les appareils sans WebGL.
    const [mx,my]=P(0,0), a=mpVisualAngle();
    const r=Math.max(5,s*.31);
    g.strokeStyle='#f6d164';g.lineWidth=Math.max(3,s*.045);g.lineCap='round';
    g.beginPath();g.moveTo(mx,my);g.lineTo(mx+Math.cos(a)*r,my+Math.sin(a)*r);g.stroke();
    g.fillStyle='#f6d164';g.beginPath();g.arc(mx,my,Math.max(3,s*.045),0,Math.PI*2);g.fill();
  }
  drawWorkPlan(g,P);drawDeliveryLine(g,P);drawSurvey(g,P);drawSignals(g,P);
  const shipZone=P(dispatch.x,dispatch.z);g.beginPath();g.strokeStyle='#218754';g.lineWidth=4;g.arc(...shipZone,s*1.05,0,Math.PI*2);g.stroke();g.fillStyle='#17613c';g.font='bold 12px system-ui';g.fillText('EXPÉDITION',shipZone[0]-34,shipZone[1]);
  const rZone=P(reception.x,reception.z);g.beginPath();g.strokeStyle='#227ac9';g.lineWidth=4;g.arc(...rZone,s*.95,0,Math.PI*2);g.stroke();g.fillStyle='#175b9d';g.fillText('RÉCEPTION',rZone[0]-35,rZone[1]-s*.8);
  const dock=P(2.6,0);g.beginPath();g.strokeStyle='#c38d20';g.lineWidth=3;g.arc(...dock,s*.72,0,Math.PI*2);g.stroke();
  function shape(c,l,r,t,b,col){
    const sn=Math.sin(c.yaw),cs=Math.cos(c.yaw);
    path([[l,t],[r,t],[r,b],[l,b]].map(([x,z])=>[c.x+x*cs+z*sn,c.z-x*sn+z*cs]),col);
  }
  const cpos=handling.cart;
  if(stockReady()){shape(reception,-.53,.53,-.54,.54,'#ac875b');shape(reception,-.42,.42,-.33,.33,'#438ac7');}
  if(hasReel()&&!mounted()){
    const load=handling.cargoPose(reel.radius);
    shape(load,-.53,.53,-.54,.54,'#ac875b');
    shape(load,-.42,.42,-reel.radius,reel.radius,'#354244');
  }
  for(const x of [-.32,.19])shape(cpos,x,x+.13,-.61,.62,'#efa938');
  shape(cpos,-.37,.37,.45,.70,'#d8871e');shape(cpos,-.055,.055,.65,1.10,'#505856');
  for(const p of props){
    if(p.course&&!course.visible)continue;
    const [x,y]=P(p.x,p.z);g.fillStyle={box:'#c89966',barrel:'#72a9c5',cone:'#f0974a',roll:'#a8d1d1'}[p.kind];
    if(p.kind==='box'){g.fillRect(x-s*p.r*.75,y-s*p.r*.75,s*p.r*1.5,s*p.r*1.5);}
    else{g.beginPath();g.arc(x,y,Math.max(2,s*p.r*.82),0,Math.PI*2);g.fill();if(p.kind==='roll'){
      g.strokeStyle='#273d46';g.beginPath();g.moveTo(x,y);g.lineTo(x+Math.cos(p.roll)*p.r*s*.72,y+Math.sin(p.roll)*p.r*s*.72);g.stroke();}}
  }
  const [x,y0]=P(player.x,player.z),y=y0-player.y*s*.6;
  g.fillStyle='#304f57';g.beginPath();g.ellipse(x,y+3,s*.30,s*.19,0,0,Math.PI*2);g.fill();
  g.fillStyle='#f6b742';g.beginPath();g.arc(x,y,s*.18,0,Math.PI*2);g.fill();
  if(goal?.target){const [px,py]=P(goal.target.x,goal.target.z);placePin(px,py-6);}else placePin(0,0,false);
}
async function startup(){
  seedProps();
  try{
    renderer=new THREE.WebGLRenderer({canvas:$('world'),antialias:true,powerPreference:'high-performance'});
    renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
    renderer.outputEncoding=THREE.sRGBEncoding;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=.94;
    scene=new THREE.Scene();scene.background=new THREE.Color(0xc3cfcb);scene.fog=new THREE.Fog(0xb3c2c8,15,37);
    const pm=new THREE.PMREMGenerator(renderer),room=new THREE.RoomEnvironment();scene.environment=pm.fromScene(room,.05).texture;pm.dispose();
    hemi=new THREE.HemisphereLight(0xdbefff,0x8b7b68,.78);scene.add(hemi);sun=new THREE.DirectionalLight(0xffedcd,1.65);
    sun.position.set(-4,8,-2);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-8,right:8,top:8,bottom:-8,far:26});sun.shadow.bias=-.00035;sun.shadow.normalBias=.012;scene.add(sun);
    buildWorkshop(scene);decor=amenagerUsine(scene);protectCamera=AmbianceAtelier.protectionCamera(scene);camion=new Camion(scene);upgradeGraphics();buildProps();buildCourse();buildTools();const startStock=scene.children.length;buildStock();rackGroup=new THREE.Group();for(const obj of scene.children.slice(startStock))rackGroup.add(obj);scene.add(rackGroup);buildWorkWorld();buildTourMarker();
    const shipMark=AmbianceAtelier.quai('EXPÉDITION','#7adba7',1.05);
    shipMark.position.x=dispatch.x;shipMark.position.z=dispatch.z;scene.add(shipMark);quayMarks=[shipMark];
    const receiveMark=AmbianceAtelier.quai('RÉCEPTION','#75bdec',.95);
    receiveMark.position.x=reception.x;receiveMark.position.z=reception.z;scene.add(receiveMark);
    stockModel=new THREE.Group();stockModel.position.set(reception.x,0,reception.z);scene.add(stockModel);
    const wood=new THREE.MeshStandardMaterial({color:0xb99163,roughness:.8});stockColor=AmbianceAtelier.flasque(new THREE.MeshStandardMaterial({color:0x9ca9ad}));
    const stockPart=(geometry,material,x,y,z,rotate=false)=>{const mesh=new THREE.Mesh(geometry,material);mesh.position.set(x,y,z);if(rotate)mesh.rotation.z=Math.PI/2;mesh.castShadow=mesh.receiveShadow=true;stockModel.add(mesh);};
    for(let i=-2;i<=2;i++)stockPart(new THREE.BoxGeometry(1.05,.08,.17),wood,0,.15,i*.205);
    for(const x of [-.42,0,.42])stockPart(new THREE.BoxGeometry(.13,.12,1),wood,x,.06,0);
    stockPart(new THREE.CylinderGeometry(.20,.20,.8,48),stockColor,0,.54,0,true);
    for(const x of [-.43,.43])stockPart(new THREE.CylinderGeometry(.34,.34,.045,48),stockColor,x,.54,0,true);
    stockModel.visible=false;
    const bin=decodeB64(window.MACHINE_GLB);
    const gl=await new Promise((ok,fail)=>new THREE.GLTFLoader().parse(bin,'',ok,fail));const model=gl.scene;scene.add(model);
    model.traverse(o=>{if(o.isMesh){o.castShadow=o.receiveShadow=true;o.material=o.material.clone();finishPart(o);AmbianceAtelier.machine(o);}});
    updateCabinet=AmbianceAtelier.afficheur(model);
    {const old=model.getObjectByName('op');old?.parent?.remove(old);}actor=Humain.build(playerLook());scene.add(actor);rig();buildNpcs();modelView=new Reel.ModelView(model,reel);handling.build(scene,model);model.getObjectByName("motor")?.traverse(o=>{if(o.isMesh)motorParts.push(o);});applyEquipment();
    camera=new THREE.PerspectiveCamera(49,stage.clientWidth/stage.clientHeight,.05,80);aim=new THREE.Vector3();desired=new THREE.Vector3();projected=new THREE.Vector3();
    $('world').addEventListener('webglcontextlost',e=>{e.preventDefault();fallback();});
    buildLines();applySettings();
    ready=true;draw3(5);refresh();
  }catch(error){console.warn('Vue de dessus activée',error);fallback();}
}
function productionClock(){return Tournees.clock(economy.maxRpm,reel.direction>0?economy.tour.boost:0);}
function advanceProduction(dt){
  const f=economy.tour,installed=mounted(),boosted=installed&&reel.direction>0?Math.min(f.boost,dt):0;
  f.boost-=boosted;
  const time=(dt+.5*boosted)*Tournees.clock(economy.maxRpm,0);
  reel.galets.prime(installed?reel.route:null);
  const changed=installed&&reel.advance(time);
  reel.galets.advance(installed?reel.route:null,time,reel.moving);
  return changed;
}
function guideAngles(){
  const elapsed=mpGuest()&&MP.worldReady&&rotationReseau.packet?Math.min(.45,rotationReseau.age(performance.now())/1000)*(MP.remoteClock||1):0;
  return reel.galets.items.map(g=>g.angle+g.omega*elapsed);
}
function animate(now){
  if(!animate.bg)requestAnimationFrame(animate);if(!ready||(document.hidden&&!animate.bg)){last=0;return;}
  const dt=last?Math.min(.5,Math.max(0,(now-last)/1000)):0;last=now;
  if(paused){if(renderer)draw3(0);return;}
  const steps=Math.ceil(dt*30),before=reel.direction;let changed=false;
  let gain=0;
  const sim=!MP.on||mpIsHost(),hold=!MP.on&&(shopOpen||help);
  for(let i=0;i<steps;i++){
    if(sim||handling.driving){handling.tick(dt/steps);}
    walk(dt/steps);
    if(sim||handling.driving)physicsEvents(dt/steps);
    if(sim)propsTick(dt/steps);
    if(sim&&!hold){
      if(advanceProduction(dt/steps)){changed=true;gain+=economy.produce(reel.length);}
      updateRequests(dt/steps);
    }
    // Les invités ne font jamais avancer localement l'état de la bobine.
    // La phase visuelle suit l'angle reçu de l'hôte, indépendamment du taux de production.
  }
  if(sim){
    if(!hold)handleLogistics(economy.tickLogistics(dt));
    staffTick(dt);questTick(dt);guideTick(dt);eventTick(dt);
    if(!hold){machineTick(dt);handleLines(economy.lineTick(powerCut?0:dt,Reel.capacity));economy.payCharges(dt,mounted()?reel.rpm:0);dayTick();}
    if(economy.order&&economy.order.eta>0){economy.order.eta=Math.max(0,economy.order.eta-dt);if(economy.order.eta===0){notify('Commande arrivée dans la zone bleue !');Sfx.play('arrive');persist();}}
  }
  swayTick(dt);courseTick(dt);toolsTick();soundTick(dt);mpTick(dt);updateSignals();
  syncLayout();updateLines(dt);
  phoneClock+=dt;if(phoneClock>.25){phoneClock=0;renderPhone();}
  const full=mounted()&&reel.percent===100;if(full&&!wasFull&&changed){questEvent('full');notify('Bobine pleine ! Arrête la machine et décharge-la.');Sfx.play('full');}wasFull=full;
  if(sim&&!hold){economy.playTime+=dt;tourTick(dt);}autoDelivery(dt);Sfx.motor(mounted()?reel.rpm:0,economy.maxRpm);
  income=dt>0?gain/dt:0;saveClock+=dt;if(saveClock>=2){if(sim)checkGoals();tipTriggers();persist();saveClock=0;}
  if(changed)modelView?.paint(reel);
  if(before!==reel.direction)modelView?.indicate(reel.direction);
  if(animate.bg)return;
  if(renderer)draw3(dt);else drawPlan();
  if(now-mpVisualStatusAt>250){mpVisualStatusAt=now;mpVisualStatus();}refresh();
}
setInterval(()=>{if(document.hidden&&mpIsHost()&&ready){animate.bg=true;try{animate(performance.now());}finally{animate.bg=false;}}},200);
function persist(){
  // Save the last stable load location, plus all earnings and the credited high-water mark.
  const ok=MP.on?true:Tycoon.save(snapshot());
  $('saveInfo').textContent=MP.on?(MP.storage===true?'Usine partagée · sauvegarde serveur automatique':MP.storage===false?'Usine partagée · sauvegarde serveur indisponible':'Économie commune synchronisée'):ok?'Sauvegarde locale automatique':'Sauvegarde indisponible dans ce navigateur';
}
function notify(msg,kind=''){
  try{if(mpIsHost()&&!MP.noMirror)mpPost({t:'note',msg,kind});}catch{}
  const box=$('tyNotice');box.hidden=false;
  const toast=document.createElement('div');toast.className='ty-toast '+kind;toast.textContent=msg;box.appendChild(toast);
  while(box.children.length>3)box.firstChild.remove();
  setTimeout(()=>{toast.classList.add('out');setTimeout(()=>{toast.remove();if(!box.children.length)box.hidden=true;},400);},kind==='goal'?5200:3800);
}
function floatGain(amount){
  if(!(amount>0))return;
  const f=document.createElement('span');f.className='ty-float';f.textContent='+'+money(amount);
  document.querySelector('.ty-balance').appendChild(f);setTimeout(()=>f.remove(),1600);
}
function checkGoals(){
  const fresh=economy.checkAchievements();
  for(const a of fresh){confetti(40);notify('🏆 Objectif atteint : '+a.name+' · +'+money(a.reward),'goal');floatGain(a.reward);Sfx.play('bonus');}
  if(fresh.length&&shopOpen)renderShop();
}
// Charge portée par l'engin : palette seule, ou palette + bobine (masse et hauteur du centre de gravité).
function cargo(){
  if(economy.workshop.cargo)return {mass:PHY.palletMass+PHY.coreMass+PHY.beltMass*economy.workshop.cargo.length,height:.98};
  if(handling.location==='cart'){const r=Math.max(.30,reel.radius||.21);return {mass:PHY.palletMass+reelMass(),height:.31+r};}
  if(handling.location==='machine')return {mass:PHY.palletMass,height:.2};
  return {mass:0,height:0};
}
function damage(loss,msg){
  if(guestAct('damage',[loss,msg]))return;
  if(!(loss>.005))return;
  const item=economy.workshop.cargo;if(item)item.quality=Math.max(.4,item.quality-loss);else economy.quality=Math.max(.4,economy.quality-loss);
  notify('⚠ '+msg+' · −'+Math.round(loss*100)+' % de valeur','warn');Sfx.play('error');persist();
}
function physicsEvents(dt){
  tipCooldown=Math.max(0,tipCooldown-dt);warnClock=Math.max(0,warnClock-dt);
  if(!handling.driving||shopOpen||help||panel||handling.transfer)handling.tip=0;
  const loaded=!!economy.workshop.cargo||(handling.location==='cart'&&!handling.transfer&&hasReel());
  if(handling.impact>0){
    const v=handling.impact;handling.impact=0;
    if(v>.25){shake=Math.max(shake,Math.min(1,v/1.8));Sfx.play('thud');dust(handling.cart.x-Math.sin(handling.cart.yaw)*.7,handling.cart.z-Math.cos(handling.cart.yaw)*.7,Math.round(4+v*5),.15);}
    if(loaded&&v>.6)damage(Math.min(.3,(v-.6)*.2),'Choc à '+kmh(v)+' : la bobine est abîmée');
  }
  if(loaded&&handling.tip>.8&&warnClock===0){Sfx.play('warn');warnClock=.35;}
  if(loaded&&handling.tip>1){
    tipTime+=dt;
    if(tipTime>.18&&tipCooldown===0){tipTime=0;tipCooldown=2;handling.speed*=.4;shake=1;damage(.12,'Virage trop rapide : la bobine a glissé sur la palette');}
  }else tipTime=Math.max(0,tipTime-dt);
}
function objective(){
  const driving=handling.driving,full=reel.percent===100;
  const at=(p,label)=>driving?{x:p.x,z:p.z,label}:{...handling.handle(),label:'Transpalette · F'};
  if(!hasReel()){
    if(!economy.order)return {step:1,text:'Commande une bobine dans la boutique (B)',target:null};
    if(!stockReady())return {step:2,text:'Livraison en cours… prépare le transpalette',target:at(reception,'Réception')};
    return {step:2,text:driving?'Récupère la bobine en zone bleue (R)':'Prends le transpalette (F)',target:at(reception,'Réception · R')};
  }
  if(handling.transfer)return {step:full?5:3,text:'Transfert en cours…',target:null};
  if(handling.location==='ground')return {step:full?6:3,text:driving?'Reprends la palette posée (R)':'Prends le transpalette (F)',target:at(handling.ground,'Palette · R')};
  if(handling.location==='cart'){
    if(full){const o=economy.currentOrder,fits=economy.canLoad();return {step:6,text:!driving?'Prends le transpalette (F)':fits?'Charge la bobine dans le camion de '+o.client+' (V)':o&&economy.truck.state!=='dock'?'Camion en route · V pour vendre au négoce':'Livre la bobine en zone EXPÉDITION (V)',target:at(dispatch,'Camion · V')};}
    return {step:3,text:driving?'Installe la bobine au quai jaune (R)':'Prends le transpalette (F)',target:at(dock,'Quai · R')};
  }
  const desk={...station,label:'Pupitre · E'};
  if(!full){
    if(reel.direction>0&&!panel)return {step:4,text:'La bobine tourne. Choisis une tournée avec J.',target:null};
    if(driving)return {step:4,text:'Lâche le transpalette (F) et va au pupitre',target:desk};
    return {step:4,text:panel?'Enroule la bande jusqu’à 100 %':'Va au pupitre et enroule la bande (E)',target:panel?null:desk};
  }
  if(reel.moving)return {step:5,text:'Arrête la machine au pupitre',target:panel?null:desk};
  return {step:5,text:driving?'Décharge la bobine pleine au quai (R)':'Bobine pleine : prends le transpalette (F)',target:at(dock,'Quai · R')};
}
function applyEquipment(){
  handling.setVehicle(Tycoon.vehicles[economy.vehicle],economy.vehicle);
  {const c=styleVal('cart');if(c!==undefined&&handling.paintable)for(const m of handling.paintable)m.color.setHex(c);}
  for(const part of motorParts)part.material.color.setHex(Tycoon.motors[economy.motor].color);
  if(modelView){modelView.roll.material.color.setHex(Tycoon.grades[economy.grade].color);modelView.belt.material.color.setHex(Tycoon.grades[economy.grade].color);const core=handling.rot?.getObjectByName("moyeu");if(core?.material?.color)core.material.color.setHex(economy.grade===0?0xa6afb2:Tycoon.grades[economy.grade].color);}
}
function canShip(auto=false){return ready&&(auto||(!help&&handling.driving))&&handling.location==='cart'&&!handling.transfer&&!handling.rolling&&!reel.moving&&reel.percent===100&&Math.hypot(handling.cart.x-dispatch.x,handling.cart.z-dispatch.z)<=1.05;}
function ship(){if(!MP.remoteAction&&(shopOpen||panel||help))return;if(guestAct('ship'))return;if(economy.workshop.cargo){sendPack();return;}if(stageMain()||storeReel())return;if(!canShip())return;doShip();}
function doShip(){const sale=economy.ship(reel.length),bonus=sale.price+sale.bonus;press();questEvent('ship',{sale});vipBonus(sale);handling.location='none';handling.ground=null;reel.length=0;reel.command(0,true);reel.update();modelView?.paint(reel);activeRequest=null;holdTime=0;timeToRequest=randomDelay();const st=sale.quality<.995?' (état '+Math.round(sale.quality*100)+' %)':'';
  if(sale.loaded){notify('🚚 Bobine chargée pour '+sale.order.client+' : +'+money(sale.price)+st+' · '+Math.min(sale.order.loaded,sale.order.qty)+'/'+sale.order.qty);Sfx.play('load');}
  else notify('Bobine vendue au négoce : +'+money(sale.price)+st+(economy.currentOrder?' · elle ne correspondait pas à la commande':''));
  if(sale.done){confetti();cheer();notify('✅ Commande livrée à '+sale.done.client+' ! Prime : +'+money(sale.bonus),'goal');Sfx.play('bonus');setTimeout(()=>Sfx.play('truck'),600);}else Sfx.play('cash');phoneSig='';floatGain(bonus);checkGoals();worldAction('reel-handling',{world:worldSnapshot()});persist();refresh();}
$('shipReel').onclick=ship;
let shopRefreshAt=0;
function refreshTycoon(){
  const put=(id,t)=>{const el=$(id);if(el.textContent!==t)el.textContent=t;};
  put('tyCash',money(economy.cash));put('tyRate',money(income)+'/s');put('tyShipped',String(economy.shipped));put('tyMotor',economy.broken?'⚠ EN PANNE':Tycoon.motors[economy.motor].name.split(' · ')[0]+' · '+economy.maxRpm+' tr/min · usure '+Math.round(economy.wear)+' %');$('tyMotor').classList.toggle('bad',!!economy.broken||economy.wear>80);
  put('tyRep',stars(economy.rep)+' '+fmt1(economy.rep));put('tyDay','Jour '+economy.day.n+' · '+gameClock()+' · charges '+money(economy.rentRate+economy.powerRate(mounted()?reel.rpm:0))+'/min');
  if(panel){refreshMaintenance();refreshGuide();}refreshHud();refreshQuest();refreshEvent();put('tyGrade',hasReel()?Tycoon.grades[economy.grade].name:'Aucune');put('tyOrder',economy.order?(stockReady()?Tycoon.grades[economy.order.grade].name+' · arrivée':Math.ceil(economy.order.eta)+' s avant arrivée'):'Aucune commande');put('tyValue',hasReel()?money(economy.value(Reel.capacity)*economy.quality):'—');
  put('tyMass',hasReel()?kg(reelMass())+' · état '+Math.round(economy.quality*100)+' %':'—');$('tyMass').classList.toggle('bad',hasReel()&&economy.quality<.995);
  const c=economy.currentOrder,match=c&&hasReel()&&economy.grade>=c.grade;
  put('tyContract',c?c.loaded+'/'+c.qty+' × '+Tycoon.grades[c.grade].name+(c.grade<4?'+':'')+' · '+mmss(c.time)+' · +'+money(c.bonus):economy.offers.length?economy.offers.length+' offre'+(economy.offers.length>1?'s':'')+' sur le téléphone (T)':'Aucune · téléphone (T)');$('tyContract').classList.toggle('ok',!!match);$('tyContract').classList.toggle('late',!!c&&c.time<60);
  put('tyContractClient',c?'Commande · '+c.client+(hasReel()?(match?' ✓':' ✗'):''):'Commande client');
  put('tyPanelInfo',hasReel()?money(economy.rate)+'/m · vente pleine : '+money(economy.value(Reel.capacity)*economy.quality)+(match?' · commande '+c.client:''):'Installe une bobine vide pour démarrer.');
  put('physPanel',mounted()?'Masse '+kg(reelMass())+' · inertie '+Math.round(reel.inertia)+' kg·m² · bande '+(Math.abs(reel.rpm)*2*Math.PI*(reel.radius||.21)).toFixed(1).replace('.',',')+' m/min · galet d’entrée '+Math.abs(reel.galets.items[1].omega*RPM_PER_RAD).toFixed(0)+' tr/min':'');
  put('tyTip',!hasReel()?(stockReady()?'Zone bleue : récupère ta commande avec R.':economy.order?'Livraison en cours…':'Boutique B : commande une nouvelle bobine.'):reel.percent===100?(handling.location==='cart'?'Expédition : '+Math.hypot(handling.cart.x-dispatch.x,handling.cart.z-dispatch.z).toFixed(1).replace('.',',')+' m · V pour charger le camion.':'Décharge la bobine pleine au quai jaune.'):!mounted()?'Recharge la machine au cercle jaune.':'Valeur créée : '+money(economy.rate)+'/m. Encaisse à la vente.');
  const btn=$('shipReel');btn.hidden=!handling.driving||handling.location!=='cart'||reel.percent!==100;btn.disabled=!canShip();
  packButtons();
  const team=Tycoon.staff.filter(s=>economy.staff[s.id].hired);
  $('tyStaffRow').hidden=!team.length;
  if(team.length){put('tyStaff',team.map(s=>s.icon+(economy.staff[s.id].on?'':'⏸')).join(' ')+' · salaires '+money(economy.payroll)+'/min');put('tyStaffInfo',economy.working('driver')?'🚜 '+(staffStatus.driver||'…'):economy.working('operator')?'🧑‍🔧 '+(staffStatus.operator||'…'):'');}
  if(shopOpen&&performance.now()-shopRefreshAt>150){shopRefreshAt=performance.now();updateShop();for(const el of document.querySelectorAll('[data-line]')){const l=economy.lines[el.dataset.line],v=!l.on?'À l’arrêt':l.loaded?'Enroulement · '+Math.round(l.progress*100)+' %':'Attend la trésorerie pour une bobine';if(el.textContent!==v)el.textContent=v;}for(const el of document.querySelectorAll('[data-staff]')){const v=economy.staff[el.dataset.staff].hired?(staffStatus[el.dataset.staff]||'…'):'';if(el.textContent!==v)el.textContent=v;}}
}
// Style (cosmétiques) et consommables vendus dans la boutique.
const STYLE_ITEMS=[
  {id:'helmet_black',slot:'helmet',name:'Casque noir mat',icon:'⛑️',val:0x1d2224,price:300,detail:'Sobre et élégant.'},
  {id:'helmet_red',slot:'helmet',name:'Casque rouge chef d’équipe',icon:'⛑️',val:0xc9302c,price:300,detail:'Tout le monde sait qui commande.'},
  {id:'helmet_chrome',slot:'helmet',name:'Casque chromé',icon:'✨',val:0xd3d9dc,metal:true,price:1500,detail:'Brille sous les luminaires.'},
  {id:'vest_gold',slot:'vest',name:'Gilet doré',icon:'🦺',val:0xd4a640,price:2500,detail:'Pour les vrais patrons d’usine.'},
  {id:'vest_black',slot:'vest',name:'Gilet noir et réfléchissant',icon:'🦺',val:0x2a2f33,price:800,detail:'Look de nuit.'},
  {id:'cart_black',slot:'cart',name:'Peinture d’engin noir mat',icon:'🎨',val:0x1d2224,price:1200,detail:'Pour tous tes engins.'},
  {id:'cart_gold',slot:'cart',name:'Peinture d’engin or',icon:'🏆',val:0xc9a14a,price:4000,detail:'L’engin le plus voyant de l’atelier.'}
];
const CONS_ITEMS=[
  {id:'coffee',name:'Café pour l’équipe',icon:'☕',price:120,detail:'Ton personnel travaille 30 % plus vite pendant 3 minutes.'},
  {id:'repairkit',name:'Kit de réparation express',icon:'🧰',price:350,detail:'Se garde en réserve (9 max) : touche K pour réparer une panne instantanément.'},
  {id:'lube',name:'Lubrifiant haute performance',icon:'🛢️',price:150,detail:'Réduit immédiatement l’usure de la machine de 30 points.'},
  {id:'radio',name:'Publicité radio',icon:'📻',price:250,detail:'Un nouveau client appelle immédiatement et ta réputation gagne 0,1 ★.'}
];
const staffSpeed=()=>economy.effect('training')*(economy.boost.coffee>0?1.3:1);
const GRADE_COLORS=Tycoon.grades.map(g=>g.color);
const lists={style:STYLE_ITEMS,cons:CONS_ITEMS,line:Tycoon.lineDefs,staff:Tycoon.staff,motor:Tycoon.motors,grade:Tycoon.grades,upgrade:Tycoon.upgrades,vehicle:Tycoon.vehicles};
function equipReason(kind,i){
  const item=lists[kind][i];
  if(kind==='style'){if(economy.cosmetics.includes(item.id))return '';return economy.cash<item.price?'Fonds insuffisants':'';}
  if(kind==='cons'){if(item.id==='repairkit'&&economy.items.repairkit>=9)return 'Réserve pleine';if(item.id==='lube'&&economy.wear<1)return 'Machine neuve';if(item.id==='coffee'&&economy.boost.coffee>0)return 'Déjà servi';if(item.id==='radio'&&economy.offers.length>=3)return 'Téléphone saturé';return economy.cash<item.price?'Fonds insuffisants':'';}
  if(kind==='line'){const l=economy.lines[i];if(l.owned)return '';if(i>0&&!economy.lines[i-1].owned)return 'Ligne précédente requise';return economy.cash<item.price?'Fonds insuffisants':'';}
  if(kind==='staff'){if(economy.staff[item.id].hired)return '';return economy.cash<item.price?'Fonds insuffisants':'';}
  if(kind==='grade'){if(economy.order)return 'Réception occupée';if(economy.cash<item.price)return 'Fonds insuffisants';return '';}
  if(kind==='upgrade'){const price=item.prices[economy.levels[item.id]];if(price===undefined)return 'Niveau max.';if(economy.cash<price)return 'Fonds insuffisants';return '';}
  if(kind==='vehicle'){if(economy.vehicle===i)return 'Équipé';if(handling.transfer||handling.rolling)return 'Arrêter le véhicule';if(!economy.ownedVehicle.includes(i)&&economy.cash<item.price)return 'Fonds insuffisants';return '';}
  if(economy.motor===i)return 'Équipé';if(!ready||reel.moving||handling.transfer)return 'Arrêter la machine';if(!economy.ownedMotor.includes(i)&&economy.cash<item.price)return 'Fonds insuffisants';return '';
}
const bar=(label,v,max)=>`<div class="stat"><span>${label}</span><i><b style="width:${Math.round(100*v/max)}%"></b></i></div>`;
function card(kind,item,i){
  if(kind==='style'){
    const own=economy.cosmetics.includes(item.id),on=economy.style[item.slot]===item.id,hex='#'+item.val.toString(16).padStart(6,'0');
    return `<article class="shop-card style" data-kind="style" data-index="${i}" style="--veh:${hex}"><span class="tier">${{helmet:'CASQUE',vest:'GILET',cart:'ENGIN'}[item.slot]}${own?' <em class="tag">possédé</em>':''}</span><b>${item.icon} ${item.name}</b><div class="swatch big-swatch${item.metal?' metal':''}"></div><small>${item.detail}</small><small>${own?(on?'Porté en ce moment':'Dans ta garde-robe'):money(item.price)+' · achat unique'}</small><button type="button"></button></article>`;
  }
  if(kind==='cons'){
    const extra=item.id==='repairkit'?' · en réserve : '+economy.items.repairkit:item.id==='coffee'&&economy.boost.coffee>0?' · actif encore '+Math.ceil(economy.boost.coffee)+' s':'';
    return `<article class="shop-card cons" data-kind="cons" data-index="${i}"><span class="tier">CONSOMMABLE</span><b>${item.icon} ${item.name}</b><small>${item.detail}</small><small>${money(item.price)}${extra}</small><button type="button"></button></article>`;
  }
  if(kind==='line'){
    const l=economy.lines[i];
    return `<article class="shop-card line" data-kind="line" data-index="${i}"><span class="tier">${l.owned?(l.on?'EN PRODUCTION':'À L’ARRÊT'):'EXTENSION'}</span><b>🏭 ${item.name}</b><div class="big">${Math.round(Reel.capacity)} m<small> / ${item.cycle} s</small></div><small>Enroule seule une bobine toutes les ${item.cycle} s, l’achète puis la livre au camion (ou au négoce). Loyer +${item.rent} €/min, électricité +3 €/min en marche.</small>${l.owned?`<div class="gsel"><button type="button" data-lg="${i}" data-d="-1">‹</button><span>${Tycoon.grades[l.grade].name}</span><button type="button" data-lg="${i}" data-d="1">›</button></div><small class="status" data-line="${i}"></small>`:`<small>${money(item.price)} · achat unique</small>`}<button type="button"></button></article>`;
  }
  if(kind==='staff'){
    const st=economy.staff[item.id];
    return `<article class="shop-card staff" data-kind="staff" data-index="${i}" style="--veh:#${item.color.toString(16).padStart(6,'0')}"><span class="tier">${st.hired?(st.on?'EN SERVICE':'EN PAUSE'):'À EMBAUCHER'}</span><b>${item.icon} ${item.name}</b><div class="swatch"></div><small>${item.detail}</small><small>Salaire : ${money(item.salary)}/min${st.hired?'':' · embauche '+money(item.price)}</small><small class="status" data-staff="${item.id}"></small><button type="button"></button></article>`;
  }
  if(kind==='vehicle'){
    const owned=economy.ownedVehicle.includes(i),hex='#'+item.color.toString(16).padStart(6,'0');
    const full=PHY.palletMass+PHY.coreMass+PHY.beltMass*Reel.capacity,acc=(Math.min(item.force,item.power/.25)-.008*9.81*(item.mass+full))/(item.mass+full),stop=item.vmax*item.vmax/(2*(item.brake/(item.mass+full)+.08));
    return `<article class="shop-card vehicle" data-kind="vehicle" data-index="${i}" style="--veh:${hex}"><span class="tier">ENGIN ${i+1}${owned?' <em class="tag">possédé</em>':''}</span><b>${item.name}</b><div class="swatch"></div>${bar('Vitesse '+kmh(item.vmax),item.vmax,3.6)}${bar('Traction '+(item.force/1000).toFixed(1).replace('.',',')+' kN',Math.log(item.force),Math.log(13000))}${bar('Freinage '+stop.toFixed(1).replace('.',',')+' m',1/Math.max(.3,stop),1/.3)}${bar('Stabilité',item.halfTrack,.58)}<small>Masse ${kg(item.mass)} · ${(item.power/1000).toFixed(1).replace('.',',')} kW · chargé : ${acc.toFixed(2).replace('.',',')} m/s²</small><small class="cmp ${item.vmax>Tycoon.vehicles[economy.vehicle].vmax?'up':''}">${i===economy.vehicle?'Engin actuel':'Vitesse '+kmh(Tycoon.vehicles[economy.vehicle].vmax)+' → '+kmh(item.vmax)}</small><small>${item.detail}</small><small>${item.price?money(item.price)+' · achat unique':'Fourni'}</small><button type="button"></button></article>`;
  }
  if(kind==='upgrade'){
    const lvl=economy.levels[item.id],max=item.prices.length,next=item.values[lvl+1];
    return `<article class="shop-card" data-kind="upgrade" data-index="${i}"><span class="tier">NIVEAU ${lvl} / ${max}</span><b>${item.name}</b><div class="big">${item.format(item.values[lvl])}</div><small>${item.detail}</small><small>${next===undefined?'Amélioration complète':'Suivant : '+item.format(next)+' · '+money(item.prices[lvl])}</small><div class="levels">${item.prices.map((_,k)=>`<i class="${k<lvl?'on':''}"></i>`).join('')}</div><button type="button"></button></article>`;
  }
  if(kind==='grade'){
    const fits=economy.currentOrder&&i>=economy.currentOrder.grade;
    return `<article class="shop-card" data-kind="grade" data-index="${i}"><span class="tier">GAMME ${i+1}${fits?' <em class="tag">commande</em>':''}</span><b>${item.name}</b><div class="big">${money(item.rate*(1+economy.effect('sales')))}<small>/m</small></div><small>Vente pleine : ${money(economy.value(Reel.capacity,i))}</small><small>Bénéfice : ${money(economy.value(Reel.capacity,i)-item.price)}</small><small>${money(item.price)} · par bobine</small><button type="button"></button></article>`;
  }
  const cur=Tycoon.motors[economy.motor].rpm;
  return `<article class="shop-card" data-kind="motor" data-index="${i}"><span class="tier">GAMME ${i+1}</span><b>${item.name}</b><div class="big">${item.rpm} <small>tr/min</small></div><small class="cmp ${item.rpm>cur?'up':item.rpm<cur?'down':''}">${item.rpm===cur?'Moteur actuel':'Actuel '+cur+' → '+item.rpm+' tr/min ('+(item.rpm>cur?'×'+fmt1(item.rpm/cur):'moins rapide')+')'}</small><small>Couple ${item.torque} N·m · usure plus rapide à haute vitesse</small><small>${money(item.price)} · achat unique</small><button type="button"></button></article>`;
}
function buy(kind,i){
  const reason=equipReason(kind,i);
  if(reason){$('shopMessage').textContent=reason;Sfx.play('error');return;}
  if(guestAct('buy',[kind,i])){$('shopMessage').textContent='Achat envoyé à l’hôte de la salle…';Sfx.play('click');return;}
  if(kind==='grade'){
    if(economy.buyReel(i)){const eta=economy.order.eta;$('shopMessage').textContent='Commande confirmée · arrivée '+(eta<1?'immédiate':'dans '+String(eta).replace('.',',')+' s')+' en zone bleue.';notify('Bobine commandée : '+Tycoon.grades[i].name);Sfx.play('click');}
  }else if(kind==='upgrade'){
    const u=Tycoon.upgrades[i];if(economy.upgrade(u.id)){applyEquipment();$('shopMessage').textContent=u.name+' amélioré : '+u.format(economy.effect(u.id));Sfx.play('cash');}
  }else if(kind==='style'){
    const it=STYLE_ITEMS[i];
    if(!economy.cosmetics.includes(it.id)){economy.cash-=it.price;economy.cosmetics.push(it.id);economy.style[it.slot]=it.id;notify(it.icon+' '+it.name+' acheté et équipé !','goal');Sfx.play('bonus');}
    else{economy.style[it.slot]=economy.style[it.slot]===it.id?undefined:it.id;Sfx.play('click');}
    $('shopMessage').textContent=economy.style[it.slot]===it.id?it.name+' équipé.':it.name+' retiré.';applyPlayerLook();applyEquipment();
  }else if(kind==='cons'){
    const it=CONS_ITEMS[i];economy.cash-=it.price;Sfx.play('cash');
    if(it.id==='coffee'){economy.boost.coffee=180;notify('☕ Café servi : le personnel travaille 30 % plus vite pendant 3 min.');}
    if(it.id==='repairkit'){economy.items.repairkit++;notify('🧰 Kit de réparation en réserve ('+economy.items.repairkit+') · touche K en cas de panne.');}
    if(it.id==='lube'){economy.wear=Math.max(0,economy.wear-30);notify('🛢️ Machine lubrifiée : usure '+Math.round(economy.wear)+' %.');}
    if(it.id==='radio'){const o=economy.makeOffer();economy.offers.push(o);economy.addRep(.1);economy.nextOfferIn=Math.max(economy.nextOfferIn,40);phoneNotify('📻 Suite à la pub radio, '+o.client+' appelle !','ring');phoneSig='';}
    $('shopMessage').textContent=it.name+' acheté.';
  }else if(kind==='line'){
    const l=economy.lines[i];
    if(l.owned){l.on=!l.on;$('shopMessage').textContent=Tycoon.lineDefs[i].name+(l.on?' relancée.':' à l’arrêt.');Sfx.play('click');}
    else if(economy.buyLine(i)){questEvent('line');$('shopMessage').textContent=Tycoon.lineDefs[i].name+' installée !';notify('🏭 '+Tycoon.lineDefs[i].name+' installée : elle produit toute seule.','goal');confetti();Sfx.play('bonus');}
  }else if(kind==='staff'){
    const s=Tycoon.staff[i],st=economy.staff[s.id];
    if(st.hired){economy.toggleStaff(s.id);$('shopMessage').textContent=s.name+(st.on?' reprend le travail.':' est en pause (pas de salaire).');Sfx.play('click');}
    else if(economy.hire(s.id)){questEvent('hire');$('shopMessage').textContent=s.name+' embauché !';notify(s.icon+' '+s.name+' rejoint l’équipe !','goal');confetti(30);Sfx.play('bonus');}
  }else if(kind==='vehicle'){
    if(economy.equipVehicle(i)){applyEquipment();$('shopMessage').textContent=Tycoon.vehicles[i].name+' prêt à rouler !';notify('Nouveau véhicule : '+Tycoon.vehicles[i].name);Sfx.play('cash');}
  }else if(economy.equip(i)){
    if(reel.manualRpm!==null)reel.manualRpm=Math.min(reel.manualRpm,economy.maxRpm);
    if(activeRequest&&!activeRequest.inspection&&activeRequest.high>economy.maxRpm){activeRequest=null;holdTime=0;timeToRequest=randomDelay();}
    applyEquipment();$('shopMessage').textContent='Moteur installé !';Sfx.play('cash');
  }
  checkGoals();persist();renderShop();refresh();
}
// ---------- Boutique : onglets, conseils, accessibilité financière ----------
let shopTab=(()=>{try{return localStorage.getItem('ari-shop-tab')||'tips';}catch{return 'tips';}})(),lastBought=null;
function shopTabSet(t){shopTab=t;try{localStorage.setItem('ari-shop-tab',t);}catch{}for(const b of document.querySelectorAll('#shopTabs button'))b.classList.toggle('on',b.dataset.stab===t);for(const p of document.querySelectorAll('.stab'))p.hidden=p.dataset.stab!==t;}
for(const b of document.querySelectorAll('#shopTabs button'))b.onclick=()=>{shopTabSet(b.dataset.stab);Sfx.play('click');};
$('shopAfford').onchange=()=>updateShop();
function priceOf(kind,i){
  if(kind==='style')return economy.cosmetics.includes(STYLE_ITEMS[i].id)?0:STYLE_ITEMS[i].price;
  if(kind==='cons')return CONS_ITEMS[i].price;
  if(kind==='line')return economy.lines[i].owned?0:Tycoon.lineDefs[i].price;
  if(kind==='staff')return economy.staff[Tycoon.staff[i].id].hired?0:Tycoon.staff[i].price;
  if(kind==='motor')return economy.ownedMotor.includes(i)?0:Tycoon.motors[i].price;
  if(kind==='vehicle')return economy.ownedVehicle.includes(i)?0:Tycoon.vehicles[i].price;
  if(kind==='upgrade'){const u=Tycoon.upgrades[i];return u.prices[economy.levels[u.id]]??0;}
  return Tycoon.grades[i].price;
}
const sIdx=id=>Tycoon.staff.findIndex(s=>s.id===id),uIdx=id=>Tycoon.upgrades.findIndex(u=>u.id===id);
// Conseils : les achats les plus utiles selon l'état de l'usine.
function suggestions(){
  const out=[],cand=[],add=(kind,i,why)=>cand.push({kind,i,why});
  const nextMotor=Tycoon.motors.findIndex((m,i)=>i>economy.motor&&!economy.ownedMotor.includes(i));
  if(economy.broken||economy.wear>55)add('staff',sIdx('tech'),'Ta machine s’use : le technicien évite les pannes coûteuses.');
  if(!economy.staff.operator.hired)add('staff',sIdx('operator'),'Il enroule pendant que tu livres : ta production ne s’arrête plus.');
  if(nextMotor>0)add('motor',nextMotor,'Plus de vitesse = plus de bobines par journée.');
  if(economy.vehicle===0)add('vehicle',1,'Chargé, le transpalette manuel est très lent : énorme gain de temps.');
  if(economy.maxRpm>=50&&economy.levels.guide<2)add('upgrade',uIdx('guide'),'À grande vitesse la bande dérive : protège la qualité de tes bobines.');
  if(economy.levels.sales<3)add('upgrade',uIdx('sales'),'Chaque vente rapporte plus, pour toujours.');
  if(!economy.lines[0].owned)add('line',0,'Une seconde production entièrement automatique.');
  else if(!economy.lines[1].owned)add('line',1,'Encore plus de production automatique.');
  if(!economy.staff.buyer.hired)add('staff',sIdx('buyer'),'Plus besoin de penser à commander les bobines vides.');
  if(!economy.staff.driver.hired)add('staff',sIdx('driver'),'Automatise toute la logistique : réception → machine → camion.');
  if(economy.vehicle<3)add('vehicle',3,'Chariot élévateur : rapide et stable avec les bobines lourdes.');
  let best=-1,bp=-1;Tycoon.grades.forEach((g,i)=>{const p=economy.value(Reel.capacity,i)-g.price;if(g.price<=economy.cash*.5&&p>bp){bp=p;best=i;}});
  if(best>=0&&!economy.order)add('grade',best,'Meilleur bénéfice par bobine que tu peux te permettre ('+money(bp)+').');
  for(const c of cand){if(c.i<0||out.some(o=>o.kind===c.kind&&o.i===c.i))continue;if(!equipReason(c.kind,c.i)&&priceOf(c.kind,c.i)>0)out.push(c);if(out.length>=4)break;}
  const target=cand.find(c=>c.i>=0&&equipReason(c.kind,c.i)==='Fonds insuffisants');
  return {out,target};
}
function cardFor(kind,i,why=''){
  let html=card(kind,lists[kind][i],i);
  const extra=(why?`<p class="why">💡 ${why}</p>`:'')+(priceOf(kind,i)>0?'<div class="afford"><i></i></div><small class="need"></small>':'');
  const k=html.lastIndexOf('<button type="button"></button></article>');return html.slice(0,k)+extra+html.slice(k);
}
function renderShop(){
  const sg=suggestions();
  $('tipGrid').innerHTML=sg.out.length?sg.out.map(s=>cardFor(s.kind,s.i,s.why)).join(''):'<p class="meta">Rien d’urgent : tu peux économiser pour un gros achat.</p>';
  $('tipNext').textContent=sg.target?'🎯 Prochain objectif d’épargne : '+(lists[sg.target.kind][sg.target.i].name)+' · '+money(priceOf(sg.target.kind,sg.target.i))+' — '+sg.target.why:'';
  for(const [kind,grid] of [['style','styleGrid'],['cons','consGrid'],['line','lineGrid'],['staff','staffGrid'],['motor','motorGrid'],['vehicle','vehicleGrid'],['grade','gradeGrid'],['upgrade','upgradeGrid']])$(grid).innerHTML=lists[kind].map((item,i)=>cardFor(kind,i)).join('');
  for(const el of document.querySelectorAll('.shop-card')){
    const btn=el.querySelector(':scope > button:last-of-type'),kind=el.dataset.kind,i=Number(el.dataset.index);
    btn.onclick=()=>{
      // Achat important (≥ 1 000 € et ≥ la moitié de la trésorerie) : second clic pour confirmer.
      const price=priceOf(kind,i);
      if(price>=1000&&price>=economy.cash*.5&&btn.dataset.arm!=='1'&&!equipReason(kind,i)){btn.dataset.arm='1';btn.classList.add('arm');btn.textContent='Confirmer · '+money(price);Sfx.play('click');setTimeout(()=>{btn.dataset.arm='';btn.classList.remove('arm');updateShop();},3000);return;}
      lastBought=kind+':'+i;buy(kind,i);
    };
    if(lastBought===kind+':'+i){el.classList.add('bought');}
  }
  setTimeout(()=>{lastBought=null;},50);
  shopTabSet(shopTab);
  for(const b of document.querySelectorAll('[data-lg]'))b.onclick=()=>{if(guestAct('lineGrade',[Number(b.dataset.lg),Number(b.dataset.d)])){Sfx.play('click');return;}const l=economy.lines[Number(b.dataset.lg)];l.grade=(l.grade+Number(b.dataset.d)+Tycoon.grades.length)%Tycoon.grades.length;Sfx.play('click');persist();renderShop();};
  const c=economy.currentOrder;
  $('contractBox').innerHTML=`<div><span class="tier">TÉLÉPHONE · ARI LOGISTIQUE</span><b>${c?'Commande en cours : '+c.client+' · '+c.loaded+'/'+c.qty+' × '+Tycoon.grades[c.grade].name:'Aucune commande en cours'}</b><small>${economy.offers.length} offre${economy.offers.length>1?'s':''} en attente · ${economy.contractsDone} livrée${economy.contractsDone>1?'s':''} · ${economy.ordersFailed} perdue${economy.ordersFailed>1?'s':''}. Les clients appellent sur le téléphone (touche T).</small></div><button type="button" id="openPhone">📱 Ouvrir le téléphone</button>`;
  $('openPhone').onclick=()=>{toggleShop(false);togglePhone(true);};
  $('goalList').innerHTML=Tycoon.achievements.map(a=>{const ok=economy.done.includes(a.id);return `<li class="${ok?'done':''}"><span>${ok?'🏆':'○'}</span><div><b>${a.name}</b><small>${a.detail}</small></div><em>${ok?'Obtenu':'+'+money(a.reward)}</em></li>`;}).join('');
  $('goalCount').textContent=economy.done.length+' / '+Tycoon.achievements.length;
  updateShop();
}
function clock(s){s=Math.floor(s);const h=Math.floor(s/3600),m=Math.floor(s%3600/60);return h?h+' h '+String(m).padStart(2,'0'):m+' min';}
function updateShop(){
  // Pastilles de synthèse en haut de la boutique.
  const days=economy.history.slice(-5),avg=days.length?days.reduce((t,d)=>t+d.profit,0)/days.length:null;
  let affordable=0;for(const el of document.querySelectorAll('.stab:not([data-stab="tips"]) .shop-card'))if(!equipReason(el.dataset.kind,Number(el.dataset.index))&&priceOf(el.dataset.kind,Number(el.dataset.index))>0)affordable++;
  const chips=`<span>💰 <b>${money(economy.cash)}</b><small>Trésorerie</small></span><span>⚡ <b>−${money(economy.rentRate+economy.powerRate(mounted()?reel.rpm:0)+economy.payroll)}/min</b><small>Charges</small></span><span>📈 <b>${avg===null?'—':(avg>=0?'+':'−')+money(Math.abs(avg))}</b><small>Résultat moyen / jour</small></span><span>🛒 <b>${affordable}</b><small>Achats possibles</small></span><span>🏆 <b>${economy.done.length} / ${Tycoon.achievements.length}</b><small>Objectifs</small></span>`;
  if($('shopChips').dataset.sig!==chips){$('shopChips').dataset.sig=chips;$('shopChips').innerHTML=chips;}
  const text='Trésorerie : '+money(economy.cash)+'  ·  Gains cumulés : '+money(economy.earned)+'  ·  Ventes : '+economy.shipped+'  ·  Bande enroulée : '+INT_FMT.format(Math.round(economy.meters))+' m  ·  Meilleure vente : '+money(economy.bestSale)+'  ·  Temps de jeu : '+clock(economy.playTime)+(economy.order?'  ·  Commande : '+(stockReady()?'arrivée':Math.ceil(economy.order.eta)+' s'):'');
  if($('shopSummary').textContent!==text)$('shopSummary').textContent=text;
  for(const el of document.querySelectorAll('.shop-card')){
    const kind=el.dataset.kind,i=Number(el.dataset.index),reason=equipReason(kind,i);
    el.classList.toggle('equipped',kind==='style'?economy.style[STYLE_ITEMS[i].slot]===STYLE_ITEMS[i].id:kind==='cons'?false:kind==='line'?economy.lines[i].owned&&economy.lines[i].on:kind==='staff'?economy.working(Tycoon.staff[i].id):kind==='motor'?economy.motor===i:kind==='vehicle'?economy.vehicle===i:kind==='grade'?economy.order?.grade===i:false);
    const owned=kind==='motor'?economy.ownedMotor.includes(i):kind==='vehicle'&&economy.ownedVehicle.includes(i);
    const text=reason||(kind==='style'?(economy.cosmetics.includes(STYLE_ITEMS[i].id)?(economy.style[STYLE_ITEMS[i].slot]===STYLE_ITEMS[i].id?'Retirer':'Équiper'):'Acheter · '+money(STYLE_ITEMS[i].price)):kind==='cons'?'Acheter · '+money(CONS_ITEMS[i].price):kind==='line'?(economy.lines[i].owned?(economy.lines[i].on?'Mettre à l’arrêt':'Relancer'):'Acheter · '+money(Tycoon.lineDefs[i].price)):kind==='staff'?(economy.staff[Tycoon.staff[i].id].hired?(economy.staff[Tycoon.staff[i].id].on?'Mettre en pause':'Reprendre'):'Embaucher · '+money(Tycoon.staff[i].price)):kind==='grade'?'Commander':kind==='upgrade'?'Améliorer':owned?'Équiper':'Acheter et équiper');
    const button=el.querySelector(':scope > button:last-of-type');if(button.dataset.arm!=='1'){if(button.textContent!==text)button.textContent=text;button.disabled=!!reason;}
    // Barre « il te manque X € » et filtre « abordable seulement ».
    const price=priceOf(kind,i),bar=el.querySelector('.afford i'),need=el.querySelector('.need');
    if(bar&&need){const pct=price>0?Math.min(1,economy.cash/price):1;bar.style.width=Math.round(pct*100)+'%';el.classList.toggle('poor',pct<1);const t=price<=0?'':pct>=1?'✓ Abordable':'Il te manque '+money(price-economy.cash);if(need.textContent!==t)need.textContent=t;}
    el.hidden=$('shopAfford').checked&&reason==='Fonds insuffisants';
  }
}
function toggleShop(on){shopOpen=on;input.clear();footVelocity.x=footVelocity.z=0;handling.speed=handling.turnRate=0;$('shop').hidden=!on;$('shopMessage').textContent='';if(on){Sfx.play('click');renderShop();}refresh();}
$('shopBtn').onclick=()=>toggleShop(!shopOpen);$('shopClose').onclick=()=>toggleShop(false);
$('resetTycoon').onclick=()=>{
  if(MP.on){notify('⚠ Quitte le multijoueur avant de recommencer ta partie solo.','warn');return;}
  if(confirm('Recommencer et effacer la progression SOLO ?')){try{localStorage.removeItem(Tycoon.key);}catch{}removeEventListener('pagehide',persist);location.reload();}
};
// ---------------- Téléphone : commandes clients, camion, fournisseur, messages ----------------
let phoneOpen=false,phoneTab='offers',phoneUnread=0,phoneClock=0,phoneSig='';
const G=Tycoon.grades;
const mmss=s=>{s=Math.max(0,Math.ceil(s));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');};
const gname=(g,plus=true)=>G[g].name+(plus&&g<4?' ou mieux':'');
const dot=g=>`<i class="gdot" style="background:#${(G[g].color===0xffffff?0xc9d1d3:G[g].color).toString(16).padStart(6,'0')}"></i>`;
function togglePhone(on=!phoneOpen){
  if(shopOpen)return;
  phoneOpen=on;$('phone').hidden=!on;$('phoneBtn').setAttribute('aria-expanded',String(on));
  if(on){phoneUnread=0;$('phoneBtn').classList.remove('ringing');Sfx.play('click');phoneSig='';renderPhone();}
  updatePhoneBadge();
}
function updatePhoneBadge(){const b=$('phoneBadge');b.hidden=!phoneUnread;b.textContent=String(phoneUnread);}
function phoneNotify(text,sound='sms'){
  if(!phoneOpen){phoneUnread++;updatePhoneBadge();const btn=$('phoneBtn');btn.classList.remove('ringing');void btn.offsetWidth;btn.classList.add('ringing');}
  notify('📱 '+text);Sfx.play(sound);
}
function handleLogistics(events){
  for(const e of events){
    const o=e.order;
    if(e.type==='offer')phoneNotify('Nouvelle commande : '+o.client+' · '+o.qty+' × '+G[o.grade].name,'ring');
    else if(e.type==='failed'){if(o.rush)rushCd=20;notify('❌ Commande perdue ('+o.client+') : délai dépassé · pénalité '+money(e.penalty),'warn');Sfx.play('error');}
    else if(e.type==='truckBack'){notify('🚛 Le camion est de retour au quai d’expédition.');Sfx.play('truck');}
  }
  if(events.length){persist();phoneSig='';}
}
function phoneAction(action,id){
  if(action!=='tab'&&guestAct('phone',[action,id])){Sfx.play('click');return;}
  if(action==='accept'){if(economy.accept(id)){questEvent('accept');Sfx.play('cash');notify('Commande acceptée : charge le camion avant la fin du délai.');}else{Sfx.play('error');notify('Trois commandes en cours maximum.','warn');}}
  else if(action==='refuse'){if(economy.refuse(id))Sfx.play('click');}
  else if(action==='tab'){phoneTab=id;Sfx.play('click');}
  else if(action==='buy'){buy('grade',id);}
  persist();phoneSig='';renderPhone();refresh();
}
function renderPhone(){
  if(!phoneOpen)return;
  $('phoneClock').textContent='J'+economy.day.n+' · '+gameClock();
  const counts={offers:economy.offers.length,orders:economy.orders.length};
  for(const b of document.querySelectorAll('.phone-tabs button')){b.classList.toggle('on',b.dataset.tab===phoneTab);const n=counts[b.dataset.tab];b.querySelector('i').textContent=n?String(n):'';}
  // Reconstruire seulement si la structure change ; sinon mettre à jour les compteurs.
  const truck=economy.truck,sig=[phoneTab,economy.offers.map(o=>o.id).join(),economy.orders.map(o=>o.id+':'+o.loaded).join(),truck.state,truck.cargo.length,economy.messages.length,economy.order?1:0,Math.floor(economy.cash/25),hasReel()?economy.grade:-1].join('|');
  if(sig!==phoneSig){
    phoneSig=sig;let h='';
    if(phoneTab==='offers'){
      h=economy.offers.length?economy.offers.map(o=>`<article class="pcard offer"><header><b>${o.client}</b><span class="timer" data-exp="${o.id}">${mmss(o.expires)}</span></header>
        <p>${dot(o.grade)}<strong>${o.qty} × ${gname(o.grade)}</strong></p>
        <p class="meta">Délai de livraison : ${mmss(o.time)} · Prime : <strong class="ok">${money(o.bonus)}</strong></p>
        <p class="meta">Bobines payées au prix plein + prime à la livraison complète.</p>
        <div class="pact"><button data-act="refuse" data-id="${o.id}" class="ghost">Refuser</button><button data-act="accept" data-id="${o.id}" ${economy.orders.length>=3?'disabled':''}>Accepter</button></div></article>`).join(''):
        `<div class="pempty">📭<p>Aucune offre pour l’instant.<br>Les clients appellent régulièrement.</p><small>Prochain appel dans ~${Math.max(1,Math.round(economy.nextOfferIn/10)*10)} s</small></div>`;
    }else if(phoneTab==='orders'){
      h=economy.orders.length?economy.orders.map((o,i)=>`<article class="pcard ${i===0?'current':''}"><header><b>${i===0?'🚛 ':''}${o.client}</b><span class="timer ${o.time<60?'late':''}" data-time="${o.id}">${mmss(o.time)}</span></header>
        <p>${dot(o.grade)}${o.qty} × ${gname(o.grade)}</p>
        <div class="pbar"><b style="width:${100*o.loaded/o.qty}%"></b></div><p class="meta">${o.loaded} / ${o.qty} chargée${o.loaded>1?'s':''} · prime ${money(o.bonus)}</p>
        ${i===0?`<p class="meta hint">${truck.state==='dock'?'Camion à quai : amène les bobines pleines en zone EXPÉDITION (V).':'Camion en route, retour bientôt.'}</p>`:'<p class="meta">En attente du camion.</p>'}</article>`).join(''):
        `<div class="pempty">📋<p>Aucune commande en cours.<br>Accepte une offre dans l’onglet « Offres ».</p></div>`;
    }else if(phoneTab==='truck'){
      const o=economy.currentOrder;
      h=`<article class="pcard truckcard"><header><b>Camion ARI Transports</b><span class="pill ${truck.state==='dock'?'ok':'away'}">${truck.state==='dock'?'À quai':'En livraison'}</span></header>
        <div class="slots">${[0,1,2].map(i=>`<span class="${i<truck.cargo.length?'full':''}">${i<truck.cargo.length?dot(truck.cargo[i]):''}</span>`).join('')}</div>
        <p class="meta">${truck.state==='dock'?(o?'Chargement pour '+o.client+' : '+o.loaded+' / '+o.qty+' ('+gname(o.grade)+')':'Aucune commande : les bobines partent au négoce (−10 %).'):'Retour dans <span data-truck>'+mmss(truck.timer)+'</span>'}</p>
        <p class="meta">Capacité 3 bobines · ${economy.contractsDone} livraison${economy.contractsDone>1?'s':''} réussie${economy.contractsDone>1?'s':''} · ${economy.ordersFailed} perdue${economy.ordersFailed>1?'s':''}</p></article>
        <article class="pcard"><header><b>Bobine actuelle</b></header><p class="meta">${!hasReel()?'Aucune bobine en production.':dot(economy.grade)+G[economy.grade].name+' · '+(reel.percent)+' % · état '+Math.round(economy.quality*100)+' %'+(o?(economy.grade>=o.grade?' · ✓ convient à la commande':' · ✗ ne convient pas à la commande'):'')}</p></article>`;
    }else if(phoneTab==='supplier'){
      h=`<p class="meta" style="margin:2px 4px 8px">Bobines vides livrées en zone bleue (RÉCEPTION). ${economy.order?'<b>Livraison déjà en cours.</b>':''}</p>`+G.map((g,i)=>`<article class="pcard row">${dot(i)}<div><b>${g.name}</b><p class="meta">${money(g.price)} · vente pleine ${money(economy.value(Reel.capacity,i))}</p></div><button data-act="buy" data-id="${i}" ${economy.order||economy.cash<g.price?'disabled':''}>Commander</button></article>`).join('');
    }else{
      h=economy.messages.length?economy.messages.map(m=>{return `<div class="msg"><small>J${Math.floor(m.t/DAY)+1} · ${gameClock(m.t)}</small><p>${m.text.replace(/[<>&]/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;'}[c]))}</p></div>`;}).join(''):'<div class="pempty">💬<p>Aucun message.</p></div>';
    }
    $('phoneBody').innerHTML=h;
  }else{
    for(const el of $('phoneBody').querySelectorAll('[data-exp]')){const o=economy.offers.find(o=>o.id===Number(el.dataset.exp));if(o)el.textContent=mmss(o.expires);}
    for(const el of $('phoneBody').querySelectorAll('[data-time]')){const o=economy.orders.find(o=>o.id===Number(el.dataset.time));if(o){el.textContent=mmss(o.time);el.classList.toggle('late',o.time<60);}}
    const tr=$('phoneBody').querySelector('[data-truck]');if(tr)tr.textContent=mmss(economy.truck.timer);
  }
}
// Délégation sur pointerdown : les boutons restent cliquables même si le contenu se rafraîchit.
$('phoneBody').addEventListener('pointerdown',e=>{const b=e.target.closest('button[data-act]');if(!b||b.disabled)return;e.preventDefault();phoneAction(b.dataset.act,Number(b.dataset.id));});
for(const b of document.querySelectorAll('.phone-tabs button'))b.onclick=()=>phoneAction('tab',b.dataset.tab);
$('phoneBtn').onclick=()=>togglePhone();$('phoneClose').onclick=()=>togglePhone(false);
// ================= Personnel : automatisation de l'atelier =================
const staffStatus={operator:'',buyer:'',sales:'',driver:'',tech:''};
let salesCooldown=0,buyerCooldown=0,opRpm=false;
function operatorTick(dt){
  if(!economy.working('operator')){staffStatus.operator='En pause';return;}
  if(!mounted()){staffStatus.operator='Attend une bobine sur la machine';return;}
  if(economy.broken||economy.repair){staffStatus.operator=economy.broken?'Machine en panne !':'Attend la fin de l’entretien';return;}
  if(panel){staffStatus.operator='Te laisse le pupitre';return;}
  // Demandes de l'atelier : contrôle à l'arrêt, ou vitesse imposée.
  if(activeRequest?.inspection){
    if(reel.moving){reel.command(0);staffStatus.operator='Arrête la bobine pour le contrôle';}
    else{resolveRequest();staffStatus.operator='Contrôle validé';}
    return;
  }
  if(activeRequest&&!activeRequest.inspection){reel.manualRpm=Math.min(economy.maxRpm,(activeRequest.low+activeRequest.high)/2);opRpm=true;}
  else if(opRpm){reel.manualRpm=null;opRpm=false;}
  if(!powerCut&&reel.percent<100&&reel.direction===0&&!(activeRequest?.inspection)){reel.command(1);modelView?.indicate(1);}
  staffStatus.operator=reel.percent===100?'Bobine pleine, prête à partir':activeRequest?'Essai : '+activeRequest.title:'Enroule · '+reel.percent+' %';
}
function buyerTick(dt){
  buyerCooldown=Math.max(0,buyerCooldown-dt);
  if(!economy.working('buyer')){staffStatus.buyer='En pause';return;}
  if(economy.order){staffStatus.buyer=stockReady()?'Bobine livrée en réception':'Livraison en cours';return;}
  if(buyerCooldown>0)return;
  const assigned=economy.orders.find(v=>v.id===economy.workshop.plan[0]);
  const o=assigned||economy.currentOrder,G2=Tycoon.grades;
  let g=0;G2.forEach((it,i)=>{if(it.price<=Math.max(40,economy.cash*.35))g=i;});
  if(o&&G2[o.grade].price<=economy.cash)g=Math.max(o.grade,Math.min(g,o.grade+1));
  if(assigned)g=assigned.grade;
  if(economy.cash<G2[g].price){staffStatus.buyer='Trésorerie insuffisante';buyerCooldown=3;return;}
  if(economy.buyReel(g)){staffStatus.buyer='A commandé : '+G2[g].name;notify('🧾 L’acheteur commande une bobine '+G2[g].name+'.');economy.log('🧾 Acheteur : bobine '+G2[g].name+' commandée.');buyerCooldown=2;persist();}
}
function salesTick(dt){
  salesCooldown=Math.max(0,salesCooldown-dt);
  if(!economy.working('sales')){staffStatus.sales='En pause';return;}
  staffStatus.sales=economy.offers.length?economy.offers.length+' offre(s) à l’étude':'Attend les appels';
  if(salesCooldown>0||economy.orders.length>=2)return;
  // Garde les offres réalisables : gamme abordable, délai compatible avec la vitesse de l'atelier.
  const perReel=(Reel.capacity/(economy.maxRpm*.45*2*Math.PI*.48/60))+90;
  const ok=economy.offers.filter(o=>o.expires<115&&Tycoon.grades[o.grade].price<=economy.cash+200&&o.time>o.qty*perReel*(economy.orders.length+1)*.8).sort((a,b)=>b.bonus-a.bonus);
  if(ok[0]){const o=ok[0];economy.accept(o.id);questEvent('accept');notify('💼 Le commercial accepte la commande de '+o.client+' ('+o.qty+' × '+Tycoon.grades[o.grade].name+').');Sfx.play('sms');salesCooldown=4;phoneSig='';persist();}
}
// ---- Cariste : pilote automatique avec recherche de chemin (A* sur une grille de 25 cm) ----
const NAV={cell:.25,x0:-6,z0:-7.6,nx:48,nz:51,free:null};
function navFree(onFoot=false){
  const key=onFoot?'foot':'free',now=performance.now();
  if(NAV[key]&&(!onFoot||now-NAV.footAt<650))return NAV[key];
  let live=[];
  if(onFoot){
    const c=handling.cart,cart=Contacts.vehicle(c.x,c.z,c.yaw,economy.vehicle,cargo().mass);
    live=[...cart.body,...cart.forks,...palletBoxes(),...(course.visible?course.hurdles.map(Contacts.fromEdges):[])];
    NAV.footAt=now;
    const pose=live.map(b=>[b.x,b.z,b.s,b.c,b.hw,b.hd].map(v=>Math.round(v*12)).join(',')).join('/');
    if(NAV.foot&&pose===NAV.footPose)return NAV.foot;
    NAV.footPose=pose;
  }
  const f=new Uint8Array(NAV.nx*NAV.nz);
  for(let j=0;j<NAV.nz;j++)for(let i=0;i<NAV.nx;i++){
    const x=NAV.x0+(i+.5)*NAV.cell,z=NAV.z0+(j+.5)*NAV.cell;
    f[j*NAV.nx+i]=onFoot?fixedDepth(x,z,.26,true)===0&&live.every(b=>Contacts.circle(x,z,.26,b)===0):clearAt(x,z,.8);
  }
  return NAV[key]=f;
}
const toCell=(x,z)=>[Math.max(0,Math.min(NAV.nx-1,Math.floor((x-NAV.x0)/NAV.cell))),Math.max(0,Math.min(NAV.nz-1,Math.floor((z-NAV.z0)/NAV.cell)))];
const cellPos=(i,j)=>({x:NAV.x0+(i+.5)*NAV.cell,z:NAV.z0+(j+.5)*NAV.cell});
function lineFree(a,b,onFoot=false){const f=navFree(onFoot),n=Math.ceil(Math.hypot(b.x-a.x,b.z-a.z)/(NAV.cell*.5));for(let k=1;k<n;k++){const [i,j]=toCell(a.x+(b.x-a.x)*k/n,a.z+(b.z-a.z)*k/n);if(!f[j*NAV.nx+i])return false;}return true;}
function findPath(from,to,onFoot=false){
  const f=navFree(onFoot),nx=NAV.nx,[si,sj]=toCell(from.x,from.z),[ti,tj]=toCell(to.x,to.z),start=sj*nx+si,goal=tj*nx+ti;
  const g=new Float32Array(f.length).fill(Infinity),came=new Int32Array(f.length).fill(-1),closed=new Uint8Array(f.length);
  const open=[start];g[start]=0;const h=k=>Math.hypot(k%nx-ti,(k/nx|0)-tj);
  while(open.length){
    let bi=0;for(let k=1;k<open.length;k++)if(g[open[k]]+h(open[k])<g[open[bi]]+h(open[bi]))bi=k;
    const cur=open.splice(bi,1)[0];if(cur===goal)break;if(closed[cur])continue;closed[cur]=1;
    const ci=cur%nx,cj=cur/nx|0;
    for(const [di,dj] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]){
      const ni=ci+di,nj=cj+dj;if(ni<0||nj<0||ni>=nx||nj>=NAV.nz)continue;const n=nj*nx+ni;
      if(!f[n]&&n!==goal)continue;if(di&&dj&&(!f[cj*nx+ni]||!f[nj*nx+ci]))continue;
      const c=g[cur]+(di&&dj?1.414:1);if(c<g[n]){g[n]=c;came[n]=cur;open.push(n);}
    }
  }
  if(start===goal)return [to];
  if(came[goal]<0)return [];
  const cells=[];for(let k=goal;k>=0&&k!==start;k=came[k])cells.push(k);cells.reverse();
  const pts=cells.map(k=>cellPos(k%nx,k/nx|0));pts[pts.length-1]={x:to.x,z:to.z};
  // Lissage : on saute les points intermédiaires visibles en ligne droite.
  const out=[];let a={x:from.x,z:from.z},k=0;
  while(k<pts.length){let far=k;for(let m=pts.length-1;m>k;m--)if(lineFree(a,pts[m],onFoot)){far=m;break;}out.push(pts[far]);a=pts[far];k=far+1;}
  return out;
}
const drv={task:null,path:null,i:0,speed:0,wait:0,horn:0};
function driverTask(){
  const item=economy.workshop.cargo;
  if(item)return {type:'packShip',to:dispatch,label:'Livre la palette préparée'};
  const index=bestPack();
  if(index>=0&&handling.location!=='cart'&&!(handling.location==='machine'&&reel.percent===100))return {type:'packTake',to:slotPos(index),label:'Prend la palette '+(index+1)};
  const loc=handling.location,full=reel.percent===100;
  if(loc==='cart'&&full){
    const o=economy.currentOrder;
    if(o&&economy.grade>=o.grade&&economy.truck.state!=='dock')return {type:'wait',to:dispatch,label:'Attend le retour du camion'};
    return {type:'ship',to:dispatch,label:'Livre la bobine au camion'};
  }
  if(loc==='cart')return {type:'install',to:dock,label:'Installe la bobine sur la machine'};
  if(loc==='machine'&&full&&!reel.moving&&!handling.transfer)return {type:'unload',to:dock,label:'Décharge la bobine pleine'};
  if(loc==='ground')return {type:'pickup',to:handling.ground,label:'Reprend la palette'};
  if(loc==='none'&&stockReady())return {type:'receive',to:reception,label:'Va chercher la bobine en réception'};
  return null;
}
function endAuto(){handling.autopilot=false;handling.speed=0;drv.task=null;drv.path=null;drv.speed=0;}
function driverTick(dt){
  drv.horn=Math.max(0,drv.horn-dt);
  if(!economy.working('driver')||!ready){if(handling.autopilot)endAuto();staffStatus.driver=economy.staff.driver.hired?'En pause':'';return;}
  if(handling.driving||(MP.on&&MP.driverId)){if(handling.autopilot)endAuto();staffStatus.driver='Un opérateur conduit l’engin : il le lui laisse';return;}
  if(handling.transfer){staffStatus.driver='Transfert de la bobine…';return;}
  if(!drv.task){
    drv.wait=Math.max(0,drv.wait-dt);if(drv.wait>0)return;
    const t=driverTask();if(!t){staffStatus.driver='Attend du travail';handling.autopilot=false;return;}
    drv.task=t;drv.path=findPath(handling.cart,t.to);
    if(!drv.path.length){endAuto();drv.wait=1;staffStatus.driver='Trajet bloqué';return;}
    drv.i=0;handling.autopilot=true;
  }
  staffStatus.driver=drv.task.label;
  const c=handling.cart,target=drv.path[drv.i];
  if(!target){arrive();return;}
  const dx=target.x-c.x,dz=target.z-c.z,d=Math.hypot(dx,dz);
  // Sécurité : il s'arrête si tu es devant l'engin.
  const ahead={x:c.x-Math.sin(c.yaw)*.9,z:c.z-Math.cos(c.yaw)*.9};
  if(Math.hypot(player.x-ahead.x,player.z-ahead.z)<1.2||Math.hypot(player.x-c.x,player.z-c.z)<1.1){
    drv.speed=Math.max(0,drv.speed-4*dt);handling.speed=drv.speed;staffStatus.driver='Attend que tu libères le passage';
    if(drv.horn===0){Sfx.play('horn');drv.horn=3;}
    return;
  }
  const wantYaw=Math.atan2(-dx,-dz);let diff=Math.atan2(Math.sin(wantYaw-c.yaw),Math.cos(wantYaw-c.yaw));
  const yawStep=Math.sign(diff)*Math.min(Math.abs(diff),2.4*dt);
  const vmax=Math.min(1.6*staffSpeed(),handling.spec.vmax*.8)*(Math.abs(diff)>.6?.25:1);
  const mass=handling.spec.mass+cargo().mass;
  const acceleration=Math.max(.08,Math.min(1.6,handling.spec.force/mass-.008*9.81));
  const deceleration=Math.min(3,handling.spec.brake/mass+.008*9.81);
  const last=drv.i===drv.path.length-1,brake=last?Math.sqrt(2*deceleration*d):vmax;
  const targetSpeed=Math.min(vmax,brake);
  drv.speed+=Math.sign(targetSpeed-drv.speed)*Math.min(Math.abs(targetSpeed-drv.speed),(targetSpeed<drv.speed?deceleration:acceleration)*dt);
  const step=Math.min(d,drv.speed*dt),previousYaw=c.yaw;
  if(d>1e-4){
    const contact=vehicleContact(palletBoxes(),cargo().mass),before=contact(c.x,c.z,c.yaw);
    const advance=(angle)=>{
      const count=Math.max(1,Math.ceil(Math.max(step,Math.abs(angle)*1.9)/.07));
      for(let j=1;j<=count;j++){
        const f=j/count;
        if(contact(c.x+dx/d*step*f,c.z+dz/d*step*f,c.yaw+angle*f)>before+1e-7)return false;
      }
      c.x+=dx/d*step;c.z+=dz/d*step;c.yaw+=angle;return true;
    };
    if(!advance(yawStep)&&!advance(0)){
      // Le point d'action est accessible depuis le bord de la palette ou du quai.
      if(last&&d<.8){arrive();return;}
      endAuto();drv.wait=.7;staffStatus.driver='Passage encombré';return;
    }
    handling.wheelPhase-=step/.085;
  }
  const steerGoal=c.yaw===previousYaw?0:Math.sign(c.yaw-previousYaw)*Math.min(handling.spec.maxSteer,Math.abs(diff));
  handling.steer+=Math.sign(steerGoal-handling.steer)*Math.min(Math.abs(steerGoal-handling.steer),handling.spec.steerRate*dt);
  handling.speed=drv.speed;
  if(d<(last?.05:.25)){drv.i++;if(drv.i>=drv.path.length)arrive();}
}
function arrive(){
  const t=drv.task;handling.speed=0;drv.speed=0;
  if(t.type==='wait'){if(economy.truck.state==='dock'||!economy.currentOrder){drv.task=null;}return;}
  let ok=false;
  if(t.type==='packTake')ok=takePack(true);
  else if(t.type==='packShip')ok=sendPack(true);
  else if(t.type==='install')ok=handling.start('machine',reel);
  else if(t.type==='unload')ok=handling.start('cart',reel);
  else if(t.type==='pickup')ok=handling.start('cart',reel);
  else if(t.type==='receive')ok=receiveStock();
  else if(t.type==='ship')ok=canShip(true)&&(doShip(),true);
  if(ok&&t.type!=='ship')Sfx.play('load');
  drv.task=null;drv.path=null;
}
function staffTick(dt){
  if(!MP.on&&(shopOpen||help))return;
  economy.payWages(dt);operatorTick(dt);buyerTick(dt);salesTick(dt);driverTick(dt);
}
// ---- Employés en 3D : squelette articulé, marche, gestes de travail ----
const npcs={};
// Chaque employé a son apparence : homme ou femme, teint, cheveux, barbe, casque, tenue.
const STAFF_LOOK={
  operator:{gender:'m',skin:2,hair:0,beard:true,helmet:0xffffff},
  buyer:{gender:'f',skin:0,hair:3,hairStyle:'pony',glasses:true},
  sales:{gender:'f',skin:3,hair:0,hairStyle:'bun',helmet:false,office:true},
  tech:{gender:'m',skin:4,hair:5,beard:true,helmet:0x2d6fd0,sleeves:'short'},
  driver:{gender:'f',skin:1,hair:4,hairStyle:'pony'}
};
function playerLook(){return {gender:settings.gender||'m',skin:settings.skin??1,hair:settings.hairC??1,hairStyle:settings.gender==='f'?'pony':'short',vest:styleVal('vest')??settings.vest??0xff7a1a,helmet:styleVal('helmet')??0xf2c230,helmetMetal:economy.style.helmet==='helmet_chrome'};}
function styleVal(slot){const id=economy.style[slot];return STYLE_ITEMS.find(s=>s.id===id)?.val;}
function applyPlayerLook(){
  if(!actor||!scene)return;
  scene.remove(actor);disposeObj(actor);legs.length=0;arms.length=0;
  actor=Humain.build(playerLook());scene.add(actor);rig();
}
function buildNpcs(){
  for(const s of Tycoon.staff){
    const n=Humain.build({...STAFF_LOOK[s.id],vest:s.color});
    scene.add(n);n.visible=false;
    const rig=AnimationAtelier.rig(n);
    npcs[s.id]={obj:n,rig,pos:null,yaw:0,phase:Math.random()*6,amp:0,t:Math.random()*9,blob:blobTex?blob(.85,.85,.45):null};
  }
}
// Où se trouve chaque employé et ce qu'il fait de ses mains (bras : [épaule, coude]).
function npcGoal(id,on){
  const t=performance.now()/1000;
  if(id==='operator'){if(on&&mounted()&&(reel.moving||economy.repair))return {x:2.62,z:-4.12,face:station,armL:[.62,1.0],armR:[.55+Math.sin(t*3)*.08,1.05]};return {x:2.3,z:-2.25,yaw:Math.PI*.9,armL:[.35,1.9],armR:[.35,1.9]};}
  if(id==='buyer'){if(on&&stockReady())return {x:5.35,z:-1.0,face:reception,armL:[.5,1.4],armR:[.3,.4]};return {x:-4.55,z:-1.5,yaw:0,armL:[.7,.7],armR:[.75+Math.sin(t*5)*.06,.8]};}
  if(id==='sales')return {x:9.7,z:8.0,y:3.14,yaw:Math.PI*.8,snap:true,armL:[.2,.3],armR:on?[2.3,2.5]:[.2,.3]};
  if(id==='tech'){if(on&&economy.repair)return {x:1.85,z:-1.0,yaw:-Math.PI/2,armL:[1.5+Math.sin(t*7)*.25,.6],armR:[1.7+Math.cos(t*7)*.25,.5]};return {x:-1.9,z:-2.25,yaw:Math.PI};}
  // Cariste : au poste de conduite pendant le pilotage automatique, sinon il revient à sa place.
  if(handling.autopilot&&!handling.driving&&!MP.driverId)return {...handling.driverPose(),snap:true};
  return {x:5.45,z:-.4,yaw:-Math.PI/2};
}
function updateNpcs(dt){
  for(const s of Tycoon.staff){
    const n=npcs[s.id];if(!n)continue;const st=economy.staff[s.id];
    n.obj.visible=st.hired;if(!st.hired){n.pos=null;continue;}
    n.t+=dt;const g=npcGoal(s.id,st.on),key=g.x+'/'+g.z;n.riding=!!g.drive;
    if(!n.pos||g.snap){n.pos={x:g.x,z:g.z};n.path=[];n.goalKey='';}
    else if(key!==n.goalKey){
      n.goalKey=key;n.path=findPath(n.pos,g,true);
    }
    const p=n.path?.[0],distance=p?Math.hypot(p.x-n.pos.x,p.z-n.pos.z):0;
    let moving=false;
    if(p&&distance>.015){
      const dx=p.x-n.pos.x,dz=p.z-n.pos.z,step=Math.min(distance,1.58*dt);
      const x=n.pos.x+dx*step/distance,z=n.pos.z+dz*step/distance;
      let next={x,z};
      if(!handling.driving&&player.y<.75&&Math.hypot(x-player.x,z-player.z)<.43&&
        Math.hypot(x-player.x,z-player.z)<Math.hypot(n.pos.x-player.x,n.pos.z-player.z)){
        const sign=dx*(n.pos.z-player.z)-dz*(n.pos.x-player.x)>=0?1:-1;
        const sx=n.pos.x-sign*dz*step/distance,sz=n.pos.z+sign*dx*step/distance;
        next=fixedDepth(sx,sz,.22,true)===0&&Math.hypot(sx-player.x,sz-player.z)>=.40?{x:sx,z:sz}:n.pos;
      }
      const travel=Math.hypot(next.x-n.pos.x,next.z-n.pos.z);
      if(travel>.00001){
        const yaw=Math.atan2(n.pos.x-next.x,n.pos.z-next.z)-n.yaw;n.yaw+=Math.atan2(Math.sin(yaw),Math.cos(yaw))*(1-Math.exp(-12*dt));
        n.pos.x=next.x;n.pos.z=next.z;n.phase+=travel*Math.PI*2/AnimationAtelier.cycle(0);moving=true;
      }
      if(Math.hypot(n.pos.x-p.x,n.pos.z-p.z)<.015)n.path.shift();
    }else if(p){n.path.shift();}
    if(!moving){
      const want=g.face?Math.atan2(n.pos.x-g.face.x,n.pos.z-g.face.z):g.yaw??n.yaw,delta=want-n.yaw;
      n.yaw=g.snap?want:n.yaw+Math.atan2(Math.sin(delta),Math.cos(delta))*(1-Math.exp(-6*dt));
    }
    const platform=g.drive&&economy.vehicle===2;
    const walkingDrive=g.drive&&!g.seated&&!platform;
    if(walkingDrive)n.phase+=Math.abs(handling.speed)*dt*2*Math.PI/AnimationAtelier.cycle(0);
    n.amp=ease(n.amp,walkingDrive?Math.min(1,Math.abs(handling.speed)/1.1):moving?1:0,10,dt);
    const yaw=Math.atan2(n.pos.x-player.x,n.pos.z-player.z)-n.yaw,nearby=Math.hypot(player.x-n.pos.x,player.z-n.pos.z)<2.7;
    const tool=st.on&&!moving?(s.id==='tech'&&economy.repair?'wrench':s.id==='buyer'?'scanner':s.id==='sales'?'phone':''):'';
    AnimationAtelier.pose(n.rig,{...n.pos,y:g.drive?0:g.y||0,yaw:n.yaw,time:n.t,phase:n.phase,move:n.amp,
      drive:g.drive,seated:g.seated,platform,grips:g.grips,steer:handling.steer,backward:g.backward,tool,gesture:tool==='wrench'?'adjust':'',
      panel:!moving&&s.id==='operator'&&!!g.face,armL:moving?null:g.armL,armR:moving?null:g.armR,
      look:nearby&&!moving?Math.atan2(Math.sin(yaw),Math.cos(yaw)):Math.sin(n.t*.62)*.2},dt);
  }
}

// ---- Caméra libre : molette = zoom, glisser = tourner, double-clic = vue par défaut ----
let camYaw=0,camZoom=1,dragX=null,manualHold=0,camFollow=true;
try{camFollow=localStorage.getItem('ari-cam-follow')!=='0';}catch{}
// Caméra qui suit : elle se replace progressivement derrière le personnage (ou l'engin) quand il avance.
function followCamera(dt){
  manualHold=Math.max(0,manualHold-dt);
  if(!camFollow||panel||dragX!==null||manualHold>0)return;
  const driving=handling.driving,moving=driving?handling.speed>.15:stride>.5&&player.y<=0;
  if(!moving)return;
  const target=Math.atan2(Math.cos(player.yaw),Math.sin(player.yaw))-Math.atan2(-.83205,.5547);
  const diff=Math.atan2(Math.sin(target-camYaw),Math.cos(target-camYaw));
  if(!driving&&Math.abs(diff)>1.9)return; // ne pas faire demi-tour quand on revient vers la caméra
  camYaw+=diff*(1-Math.exp(-(driving?1.6:1.2)*dt));
}
const rot=(x,z,a)=>[x*Math.cos(a)-z*Math.sin(a),x*Math.sin(a)+z*Math.cos(a)];
$('world').addEventListener('wheel',e=>{e.preventDefault();camZoom=Math.max(.55,Math.min(1.9,camZoom*(e.deltaY>0?1.1:.9)));},{passive:false});
// Rotation à la souris : seulement pendant un vrai glisser (bouton enfoncé + 5 px de mouvement),
// et le glisser s'arrête de façon sûre dès que le bouton est relâché, même hors de la fenêtre.
let dragStart=null;
function endDrag(){dragX=null;dragStart=null;$('world').classList.remove('dragging');}
$('world').addEventListener('pointerdown',e=>{if(e.button===0||e.button===2){dragStart=e.clientX;dragX=null;}});
$('world').addEventListener('pointermove',e=>{
  if(dragStart===null)return;
  if(!(e.buttons&3)){endDrag();return;}           // bouton déjà relâché : on arrête tout
  if(dragX===null){if(Math.abs(e.clientX-dragStart)<5)return;dragX=e.clientX;$('world').classList.add('dragging');}
  camYaw-=(e.clientX-dragX)*.006*camSens;dragX=e.clientX;manualHold=2.5;
});
for(const t of ['pointerup','pointercancel','pointerleave'])$('world').addEventListener(t,endDrag);
addEventListener('pointerup',endDrag);addEventListener('blur',endDrag);
$('world').addEventListener('dblclick',()=>{camYaw=0;camZoom=1;});$('world').addEventListener('contextmenu',e=>e.preventDefault());
// ---- Mini-carte orientée comme la caméra ----
let nextMapFrame=0;
const mapToggle=$('mapToggle'),mapHud=$('mapHud');
function foldMap(folded) {
  mapHud.classList.toggle('folded',folded);
  mapToggle.setAttribute('aria-expanded',String(!folded));
  mapToggle.title=folded?'Ouvrir la mini-carte':'Réduire la mini-carte';
  nextMapFrame=0;
}
try {foldMap(localStorage.getItem('ari-carte-reduite')==='1');} catch{}
mapToggle.onclick=()=>{
  const folded=!mapHud.classList.contains('folded');foldMap(folded);
  try{localStorage.setItem('ari-carte-reduite',folded?'1':'0');}catch{}
};
function drawMinimap(){
  mapHud.hidden=panel||!ready;
  const now=performance.now();
  if(mapHud.hidden||now<nextMapFrame)return;
  nextMapFrame=now+90;
  const W=216,H=120,c=$('minimap'),pivot=handling.driving?handling.cart:player;
  const target=goal?.target,range=target?Math.hypot(target.x-pivot.x,target.z-pivot.z):0;
  const distance=target?range.toFixed(range<10?1:0).replace('.',',')+' m':'';
  if($('mapDistance').textContent!==distance)$('mapDistance').textContent=distance;
  if(mapHud.classList.contains('folded'))return;
  const ratio=Math.min(2,Math.max(1,devicePixelRatio));
  if(c.width!==Math.round(W*ratio)||c.height!==Math.round(H*ratio)){
    c.width=Math.round(W*ratio);c.height=Math.round(H*ratio);
  }
  const g=c.getContext('2d');g.setTransform(c.width/W,0,0,c.height/H,0,0);
  const yaw=renderer?camYaw:0,[rx,rz]=rot(-.83205,-.5547,yaw),[ux,uz]=rot(-.5547,.83205,yaw);
  const scale=W/18, P=(x,z)=>[W/2+((x-pivot.x)*rx+(z-pivot.z)*rz)*scale,H/2-((x-pivot.x)*ux+(z-pivot.z)*uz)*scale];
  function polygon(points,fill,outline){
    g.beginPath();points.forEach(([x,z],i)=>{const a=P(x,z);if(i)g.lineTo(...a);else g.moveTo(...a);});g.closePath();
    if(fill){g.fillStyle=fill;g.fill();}if(outline){g.strokeStyle=outline;g.lineWidth=1;g.stroke();}
  }
  function rect(l,r,t,b,f,s){polygon([[l,t],[r,t],[r,b],[l,b]],f,s);}
  function ring(p,r,color){g.beginPath();g.arc(...P(p.x,p.z),r*scale,0,Math.PI*2);g.strokeStyle=color;g.lineWidth=1.5;g.stroke();}
  function dot(x,y,r,color){g.fillStyle=color;g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill();}
  g.fillStyle='#132230';g.fillRect(0,0,W,H);
  rect(-6.12,6.12,-7.76,5.37,'#263d4c','#728d9a');
  g.save();g.clip();g.lineWidth=.55;g.strokeStyle='#39535f';g.beginPath();
  for(let n=-8;n<=8;n+=2){g.moveTo(...P(n,-8));g.lineTo(...P(n,6));g.moveTo(...P(-7,n));g.lineTo(...P(7,n));}g.stroke();g.restore();
  rect(-3.6,3.6,-4.8,3.6,'#304d55','#557078');
  for(const [l,r,t,b] of solids)rect(l,r,t,b,'#62808e','#78929c');
  rect(dispatch.x-1.1,dispatch.x+1.1,dispatch.z+1.25,dispatch.z+7,'#2d4d62','#578299');
  ring(reception,.9,'#73bcf4');ring(dispatch,1,'#73d3ad');ring(dock,.7,'#e1ac59');
  for(let i=0;i<3;i++){const p=slotPos(i);rect(p.x-.64,p.x+.64,p.z-.46,p.z+.46,ws().slots[i]?'#a78d64':'#315557','#78a69c');}
  const cc=handling.cart,sn=Math.sin(cc.yaw),cs=Math.cos(cc.yaw);
  const loc=(x,z)=>[cc.x+x*cs+z*sn,cc.z-x*sn+z*cs];
  polygon([loc(-.38,-.64),loc(.38,-.64),loc(.38,.75),loc(-.38,.75)],handling.autopilot?'#ec977f':'#e3b467','#ffdc99');
  if(course.visible){
    course.cps.forEach((cp,i)=>{const [x,y]=P(cp.x,cp.z);g.fillStyle=course.running&&i===course.next?'#fff':'#ffd477';g.fillRect(x-2,y-2,4,4);});
    dot(...P(course.start.x,course.start.z),3.7,'#76dcba');
  }
  if(quest()?.ev==='collect')TOOLS.forEach((t,i)=>{if(!(economy.quest.mask&(1<<i)))dot(...P(t.x,t.z),2.6,'#9bdef4');});
  for(const p of MP.players.values()){
    const data=p.obj?.position||p.target||p.pos;
    if(data&&Number.isFinite(data.x)&&Number.isFinite(data.z))dot(...P(data.x,data.z),2.8,'#a9b5ff');
  }
  if(target){
    const [tx,ty]=P(target.x,target.z),cx=W/2,cy=H/2,dx=tx-cx,dy=ty-cy;
    const k=Math.min(1,(cx-6)/Math.max(.001,Math.abs(dx)),(cy-6)/Math.max(.001,Math.abs(dy)));
    const x=cx+dx*k,y=cy+dy*k,color=goal.tour?'#89e9c3':'#ffd477';
    if(isDelivery(economy.tour.run))drawDeliveryLine(g,P);else{g.save();g.strokeStyle=color;g.lineWidth=1.1;g.setLineDash([2,4]);g.beginPath();g.moveTo(cx,cy);g.lineTo(x,y);g.stroke();g.restore();}
    g.save();g.translate(x,y);g.rotate(Math.PI/4);g.fillStyle=color;g.strokeStyle='#182a36';g.lineWidth=1.2;g.fillRect(-3.5,-3.5,7,7);g.strokeRect(-3.5,-3.5,7,7);g.restore();
  }
  drawSurvey(g,P,true);drawSignals(g,P,true);
  // Le nord reste lié au sol même quand la caméra tourne autour de l'opérateur.
  g.save();g.translate(W-15,16);dot(0,0,12,'#122331');
  const north=Math.atan2(-rz,-uz);g.rotate(north);g.beginPath();g.moveTo(0,-10);g.lineTo(-2.6,-3.4);g.lineTo(2.6,-3.4);g.closePath();g.fillStyle='#9be1d8';g.fill();g.rotate(-north);
  g.fillStyle='#e2f0f3';g.font='bold 8px sans-serif';g.textAlign='center';g.fillText('N',0,3);g.restore();
  g.save();g.translate(W/2,H/2);
  const heading=handling.driving?cc.yaw:player.yaw,fx=-Math.sin(heading),fz=-Math.cos(heading);
  g.rotate(Math.atan2(fx*rx+fz*rz,fx*ux+fz*uz));
  g.fillStyle='#99e7ed23';g.beginPath();g.moveTo(0,0);g.arc(0,0,21,-2.14,-1, false);g.closePath();g.fill();
  g.beginPath();g.moveTo(0,-7);g.lineTo(4.7,5);g.lineTo(0,3.2);g.lineTo(-4.7,5);g.closePath();
  g.fillStyle='#f1fcff';g.fill();g.strokeStyle='#182a36';g.lineWidth=1.4;g.stroke();g.restore();
}

// ---- Effets : confettis (DOM) et nuages de poussière (3D) ----
function confetti(n=70){
  const fx=$('fx');if(!fx)return;const colors=['#ffc255','#99e4b7','#81b9ff','#e1b4ff','#ff8a7a','#fff'];
  for(let i=0;i<n;i++){const d=document.createElement('i');d.style.left=(30+Math.random()*40)+'%';d.style.background=colors[i%colors.length];d.style.setProperty('--dx',(Math.random()-.5)*500+'px');d.style.setProperty('--r',(Math.random()*900-450)+'deg');d.style.animationDelay=Math.random()*.25+'s';d.style.animationDuration=1.4+Math.random()*1.1+'s';fx.appendChild(d);setTimeout(()=>d.remove(),2900);}
}
const puffs=[];let puffGeo=null,puffMat=null;
function dust(x,z,amount=8,y=.05,color=0){
  if(!scene)return;puffGeo??=new THREE.SphereGeometry(.07,8,6);puffMat??=new THREE.MeshBasicMaterial({color:0xd8d2c4,transparent:true,opacity:.55,depthWrite:false});
  for(let i=0;i<amount;i++){const m=new THREE.Mesh(puffGeo,puffMat.clone());if(color)m.material.color.setHex(color);const a=Math.random()*6.28,v=.5+Math.random()*.8;m.position.set(x,y,z);m.userData={vx:Math.cos(a)*v,vz:Math.sin(a)*v,vy:.3+Math.random()*.4,life:0};scene.add(m);puffs.push(m);}
}
function updatePuffs(dt){
  for(let i=puffs.length-1;i>=0;i--){const m=puffs[i],u=m.userData;u.life+=dt;m.position.x+=u.vx*dt;m.position.z+=u.vz*dt;m.position.y+=u.vy*dt;u.vx*=.92;u.vz*=.92;u.vy*=.95;m.scale.setScalar(1+u.life*3);m.material.opacity=.55*(1-u.life/1.1);if(u.life>1.1){scene.remove(m);m.material.dispose();puffs.splice(i,1);}}
}
// ================= Pannes, lignes, journées, réputation, didacticiel, menu =================
let paused=false,menuOpen=false,dayOpen=false,smokeClock=0,lineFx=[],camSens=1;
const DAY=Tycoon.DAY_LEN;
const stars=r=>'★'.repeat(Math.round(r))+'☆'.repeat(5-Math.round(r));
const fmt1=v=>v.toFixed(1).replace('.',',');
// ---- Pannes et entretien ----
function machineTick(dt){
  const b=economy.wearTick(dt,mounted()?reel.rpm:0);
  if(b){reel.command(0);modelView?.indicate(0);shake=Math.max(shake,.7);Sfx.play('alarm');notify('🔧 PANNE : '+b.name+' · réparation '+money(b.cost)+' au pupitre','warn');tip('breakdown');persist();}
  if(economy.wear>50)tip('wear');
  // Réparation : à la main au pupitre (panneau ouvert), ou par le technicien.
  const tech=economy.working('tech');
  if(tech&&!economy.repair){
    if(economy.broken&&economy.cash>=economy.broken.cost&&!reel.moving){economy.startRepair();notify('🛠️ Le technicien répare : '+economy.broken.name+'.');}
    else if(!economy.broken&&economy.wear>65&&!reel.moving&&economy.cash>=economy.serviceCost*2){economy.startService();notify('🛠️ Le technicien fait l’entretien préventif.');}
  }
  if(economy.repair){
    const speed=(panel&&economy.repair.kind==='service'?1:0)+(tech?.8*staffSpeed():0);
    const done=economy.repairTick(dt,speed);
    if(done){Sfx.play('repair');notify(done==='repair'?'✅ Machine réparée, elle peut redémarrer.':'✅ Entretien terminé : usure remise à zéro.');persist();}
  }
  staffStatus.tech=!economy.staff.tech.hired?'':!economy.staff.tech.on?'En pause':economy.repair?(economy.repair.kind==='repair'?'Répare':'Entretien')+' · '+Math.round(100*economy.repair.t/economy.repair.total)+' %':economy.broken?'Attend l’arrêt / la trésorerie':'Surveille l’usure ('+Math.round(economy.wear)+' %)';
  // Fumée noire au-dessus du moteur tant que la machine est en panne.
  if(economy.broken){smokeClock-=dt;if(smokeClock<=0){smokeClock=.35;dust(1.25,-.75,2,1.5,0x2b2f31);}}
}
function useRepairKit(){
  if(guestAct('kit'))return;
  if(!economy.broken){notify('Pas de panne à réparer.');return;}
  if(!economy.items.repairkit){notify('Aucun kit de réparation : achète-en dans la boutique (Consommables).','warn');Sfx.play('error');return;}
  economy.items.repairkit--;economy.log('🧰 Kit express utilisé : '+economy.broken.name+'.');economy.broken=null;economy.repair=null;economy.wear=Math.min(economy.wear,25);
  Sfx.play('repair');notify('🧰 Réparé instantanément ! ('+economy.items.repairkit+' kit(s) restant(s))');persist();refresh();
}
function refreshMaintenance(){
  const w=Math.round(economy.wear),b=economy.broken,r=economy.repair;
  sty('wearFill','width',w+'%');sty('wearFill','background',w>80?'#ff5a4e':w>55?'#ffb347':'#7fd69a');
  const txt=r?(r.kind==='repair'?'🔧 Réparation':'🛠️ Entretien')+' en cours… '+Math.round(100*r.t/r.total)+' %':b?'⚠ PANNE : '+b.name:'Usure de la machine : '+w+' %';
  if($('wearText').textContent!==txt)$('wearText').textContent=txt;$('wearText').classList.toggle('bad',!!b&&!r);
  const btn=$('repairBtn');
  const label=b?(r?'Intervenir sur la panne':'Diagnostiquer · '+money(b.cost)):'Entretien · '+money(economy.serviceCost);
  if(btn.textContent!==label)btn.textContent=label;
  btn.disabled=(!!r&&r.kind!=='repair')||(b?(!r&&economy.cash<b.cost)||reel.moving:economy.wear<5||reel.moving||economy.cash<economy.serviceCost);
}
$('repairBtn').onclick=()=>{
  if(economy.broken&&!MP.remoteAction){openBoard('repair');return;}
  if(guestAct('repair'))return;
  const ok=economy.broken?economy.startRepair():economy.startService();
  if(ok){Sfx.play('click');notify(economy.broken?'🔧 Réparation lancée : reste au pupitre (7 s).':'🛠️ Entretien lancé : reste au pupitre (4 s).');persist();}else Sfx.play('error');
  refresh();
};
// ---- Lignes 2 et 3 : machines automatiques en 3D ----
const lineSpots=[{x:8.7,z:-4.0},{x:12.7,z:-4.0}];
const lines3d=[];
function buildLines(){
  const M=(c,o={})=>new THREE.MeshStandardMaterial({color:c,roughness:o.r??.5,metalness:o.m??.3,...(o.e?{emissive:o.e,emissiveIntensity:1}:{})});
  const add=(p,geo,m,x,y,z,rz=0)=>{const mesh=new THREE.Mesh(geo,m);mesh.position.set(x,y,z);mesh.rotation.z=rz;mesh.castShadow=mesh.receiveShadow=true;p.add(mesh);return mesh;};
  lineSpots.forEach((sp,i)=>{
    const g=new THREE.Group();g.position.set(sp.x,0,sp.z);scene.add(g);
    const frame=M(0x275456,{r:.4}),steel=M(0xa6afb2,{m:.8,r:.3});
    for(const x of [-.75,.75]){add(g,new THREE.BoxGeometry(.16,1.9,1.2),frame,x,.95,0);add(g,new THREE.BoxGeometry(.5,.12,1.6),frame,x,.06,0);}
    add(g,new THREE.BoxGeometry(1.7,.14,.25),frame,0,1.85,-.5);
    add(g,new THREE.CylinderGeometry(.07,.07,1.75,16),steel,0,1.2,0,Math.PI/2);
    const motor=add(g,new THREE.BoxGeometry(.5,.45,.45),M(0xde752e),1.08,1.2,0);
    add(g,new THREE.CylinderGeometry(.2,.2,.5,20),M(0x545e62,{m:.7}),1.08,1.2,0,Math.PI/2).position.x=1.4;
    const spin=new THREE.Group();spin.position.set(0,1.2,0);g.add(spin);
    const roll=add(spin,new THREE.CylinderGeometry(1,1,1.18,40),M(0x24282a,{r:.85,m:0}),0,0,0,Math.PI/2);
    const capMat=M(0xa6afb2,{m:.6});const caps=[-.62,.62].map(x=>add(spin,new THREE.CylinderGeometry(.78,.78,.04,32),capMat,x,0,0,Math.PI/2));
    for(let k=0;k<4;k++){const sp2=add(spin,new THREE.BoxGeometry(1.3,.05,.05),steel,0,0,0);sp2.rotation.x=k*Math.PI/4;}
    // Bande qui arrive du sol vers la bobine.
    const feed=add(g,new THREE.BoxGeometry(1.1,.02,2.6),M(0x292d2e,{r:.9,m:0}),0,.6,-1.6);feed.rotation.x=.42;
    const cab=add(g,new THREE.BoxGeometry(.5,1.3,.35),M(0x7d8b8f),-1.3,.65,.7);
    const lampMat=M(0x3ad46b,{e:0x20c050});add(g,new THREE.CylinderGeometry(.07,.07,.12,14),lampMat,-1.3,1.38,.7);
    // Marquage au sol de l'emplacement (visible même avant l'achat).
    const c=document.createElement('canvas');c.width=512;c.height=256;const x2=c.getContext('2d');
    x2.fillStyle='#00000000';x2.clearRect(0,0,512,256);x2.strokeStyle='#f2c230';x2.lineWidth=14;x2.setLineDash([36,22]);x2.strokeRect(10,10,492,236);
    x2.fillStyle='#f2c230';x2.font='800 46px sans-serif';x2.textAlign='center';x2.fillText((i?'LIGNE 3':'LIGNE 2'),256,112);x2.font='600 30px sans-serif';x2.fillText('emplacement disponible',256,162);
    const mark=new THREE.Mesh(new THREE.PlaneGeometry(3.4,1.7),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(c),transparent:true,depthWrite:false}));mark.rotation.x=-Math.PI/2;mark.position.set(sp.x,.012,sp.z);scene.add(mark);
    lines3d.push({g,spin,roll,capMat,lampMat,mark,motor});
  });
}
function updateLines(dt){
  const t=performance.now()/1000;
  economy.lines.forEach((l,i)=>{
    const v=lines3d[i];if(!v)return;
    v.g.visible=l.owned;v.mark.visible=!l.owned;if(!l.owned)return;
    const r=Math.sqrt(.21*.21+(.742*.742-.21*.21)*l.progress);
    v.roll.scale.set(r,1,r);v.roll.visible=l.loaded;for(const c of v.spin.children)if(c!==v.roll)c.visible=l.loaded||c.geometry.type==='BoxGeometry';
    const col=Tycoon.grades[l.loaded?(l.batch??l.grade):l.grade].color;v.capMat.color.setHex(col===0xffffff?0xa6afb2:col);
    const running=l.on&&l.loaded&&l.progress<1&&!powerCut;if(running)v.spin.rotation.x-=dt*(1.2/Math.max(.3,r));
    v.lampMat.color.setHex(running?0x3ad46b:l.on?0xffa21f:0xff3b30);v.lampMat.emissive.setHex(running?0x20c050:l.on?0xcc7a00:0xd01000);
    v.lampMat.emissiveIntensity=running?1.2:(Math.sin(t*5)>0?1:.2);
  });
}
function handleLines(events){
  for(const e of events){
    if(e.type==='staged'){notify('Ligne '+(e.line+2)+' · palette prête en case '+(e.slot+1));continue;}
    const s=e.sale,name=Tycoon.lineDefs[e.line].name;
    if(s.loaded)notify('🏭 '+name+' : bobine chargée pour '+s.order.client+' (+'+money(s.price)+')');
    else notify('🏭 '+name+' : bobine vendue au négoce (+'+money(s.price)+')');
    floatGain(s.price+s.bonus);
    questEvent('ship',{sale:s,line:true});vipBonus(s);
    if(s.done){confetti();notify('✅ Commande livrée à '+s.done.client+' ! Prime : +'+money(s.bonus),'goal');Sfx.play('bonus');tip('rep');}
    phoneSig='';
  }
  if(events.length)persist();
}
// ---- Journées : bilan, graphique, réputation ----
function dayTick(){
  if(Math.floor(economy.playTime/DAY)+1>economy.day.n){const sum=economy.closeDay();if(MP.on){receiveTeamDay(sum);mpPost({t:'day',sum});}else showDay(sum);questEvent('day',{sum});checkGoals();persist();}
}
let lastTeamDay=null;
function receiveTeamDay(s){
  if(!s||!Number.isFinite(s.n)||!Number.isFinite(s.profit))return;
  lastTeamDay=s;renderRoles();
  MP.noMirror=true;
  try{notify('Jour '+s.n+' terminé · '+(s.profit>=0?'+':'−')+money(Math.abs(s.profit))+' · Bilan dans Multijoueur.');}
  finally{MP.noMirror=false;}
}
function showDay(s){
  dayOpen=true;paused=!MP.on;input.clear();
  $('dayNext').textContent=MP.on?'Retour à l’atelier':'Commencer la journée suivante ☀️';
  const neg=v=>v>=.5?'−'+money(v):money(0);
  const row=(label,v,cls='')=>`<div class="drow ${cls}"><span>${label}</span><b>${v}</b></div>`;
  const dr=s.repEnd-s.repStart;
  $('dayBody').innerHTML=`<p class="eyebrow">Bilan de la journée ${s.n}</p><h2>${s.profit>=0?'Journée rentable 📈':'Journée déficitaire 📉'}</h2>
    <div class="dgrid"><div>${row('Recettes',money(s.income),'pos')}${row('Salaires',neg(s.wages))}${row('Électricité',neg(s.power))}${row('Loyer et charges',neg(s.rent))}${row('Réparations',neg(s.repairs))}${row('Achats (bobines, équipements)',neg(s.purchases))}${row('Résultat',(s.profit>=0?'+':'−')+money(Math.abs(s.profit)),s.profit>=0?'pos total':'neg total')}</div>
    <div>${row('Bobines vendues',s.sold)}${row('Commandes livrées',s.delivered,'pos')}${row('Commandes perdues',s.failed,s.failed?'neg':'')}${row('Réputation',stars(s.repEnd)+' '+fmt1(s.repEnd)+' ('+(dr>=0?'+':'−')+fmt1(Math.abs(dr))+')',dr>=0?'pos':'neg')}${row('Trésorerie',money(s.cash))}</div></div>
    <canvas id="dayChart" width="560" height="170"></canvas><p class="meta">Barres : résultat de chaque journée · ligne : trésorerie en fin de journée.</p>`;
  $('dayModal').hidden=false;drawDayChart();Sfx.play(s.profit>=0?'bonus':'error');if(s.profit>0)confetti(40);
}
function drawDayChart(){
  const c=$('dayChart'),g=c.getContext('2d'),W=c.width,H=c.height,h=economy.history;g.clearRect(0,0,W,H);
  if(!h.length)return;
  const maxP=Math.max(1,...h.map(d=>Math.abs(d.profit))),maxC=Math.max(1,...h.map(d=>d.cash)),bw=W/Math.max(7,h.length),mid=H*.55;
  g.strokeStyle='#3b4f56';g.beginPath();g.moveTo(0,mid);g.lineTo(W,mid);g.stroke();
  h.forEach((d,i)=>{const x=i*bw+bw*.2,bh=(d.profit/maxP)*(H*.42);g.fillStyle=d.profit>=0?'#3fbf7a':'#e5483b';g.fillRect(x,d.profit>=0?mid-bh:mid,bw*.6,Math.abs(bh));g.fillStyle='#a9bcb5';g.font='11px system-ui';g.textAlign='center';g.fillText('J'+d.day,x+bw*.3,H-4);});
  g.strokeStyle='#ffc255';g.lineWidth=2.5;g.beginPath();h.forEach((d,i)=>{const x=i*bw+bw*.5,y=H*.9-(d.cash/maxC)*H*.8;i?g.lineTo(x,y):g.moveTo(x,y);});g.stroke();
}
$('dayNext').onclick=()=>{$('dayModal').hidden=true;dayOpen=false;paused=menuOpen&&!MP.on;Sfx.play('click');if(!MP.on){notify('☀️ Début de la journée '+economy.day.n+'.');tip('day');}};
function gameClock(t=economy.playTime){const m=8*60+Math.floor((t%DAY)/DAY*600);return String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');}
// ---- Didacticiel : une bulle d'aide par nouveauté, une seule fois ----
const TIPS={
  welcome:['Bienvenue chez ARI !','Suis la balise jaune : elle indique toujours la prochaine étape. Enroule des bobines, vends-les et développe ton usine. Choisis ton personnage (homme ou femme, teint, cheveux) dans le menu ☰ → Réglages.'],
  phone:['📱 Un client appelle','Ouvre le téléphone (T) : accepte une offre, puis charge les bobines de la bonne gamme dans le camion avant la fin du délai. Livrer à temps fait monter ta réputation.'],
  truck:['🚛 Bobine pleine','Arrête la machine, décharge la bobine au quai jaune (R), puis amène-la dans le cercle EXPÉDITION et appuie sur V.'],
  staff:['👷 Tu peux embaucher','Dans la boutique (B), section Personnel : régleur, acheteur, commercial, technicien et cariste automatisent l’usine. Attention aux salaires.'],
  wear:['⚙️ La machine s’use','Plus elle tourne vite, plus elle s’use. Au-delà de 60 % d’usure, les pannes deviennent probables. Fais l’entretien au pupitre (E) quand elle est arrêtée.'],
  breakdown:['🔧 Panne !','La machine est bloquée. Ouvre le pupitre (E), clique sur Réparer et reste au pupitre pendant la réparation. Un technicien peut le faire pour toi.'],
  lines:['🏭 Agrandis ton usine','Avec 6 000 €, achète la ligne 2 dans la boutique : elle produit et livre des bobines toute seule. Elle augmente le loyer et l’électricité.'],
  rep:['⭐ Réputation','Chaque livraison à l’heure fait gagner des étoiles. Plus de réputation = commandes plus grosses et mieux payées, mais plus exigeantes. Les retards coûtent cher.'],
  guide:['🎚️ Guidage de la bande','Pendant l’enroulement, la bande dérive (surtout à grande vitesse). Au pupitre, corrige avec ← → pour garder le curseur dans la zone verte, sinon la qualité baisse. L’amélioration « Guidage de bande » et le régleur aident.'],
  events:['🎲 Événements','Des événements surviennent : inspection, coupure de courant, client VIP, exercice incendie, fournisseur en retard. Suis la bannière en haut de l’écran.'],
  stock:['📦 Stock','Tu peux ranger jusqu’à 3 bobines pleines dans la zone STOCK (V avec l’engin) et les ressortir plus tard (R) pour une commande urgente.'],
  day:['🌙 Une nouvelle journée','Chaque journée dure 6 minutes (08:00 → 18:00). Le bilan compare recettes, salaires, électricité, loyer et réparations.']
};
const tipQueue=[];
function tip(id){
  if(!TIPS[id]||economy.tips.includes(id)||localTips.has(id)||tipQueue.includes(id))return;
  tipQueue.push(id);if(tipQueue.length===1)showTip();
}
function showTip(){
  const id=tipQueue[0];if(!id){$('coach').hidden=true;return;}
  $('coachTitle').textContent=TIPS[id][0];$('coachText').textContent=TIPS[id][1];$('coach').hidden=false;Sfx.play('sms');
}
const localTips=new Set();
$('coachOk').onclick=()=>{const id=tipQueue.shift();if(id)localTips.add(id);if(id&&!economy.tips.includes(id))economy.tips.push(id);persist();showTip();};
function tipTriggers(){
  if(economy.cash>=500)tip('staff');
  if(economy.cash>=6000)tip('lines');
  if(economy.shipped>=2)tip('stock');
  if(mounted()&&reel.percent===100)tip('truck');
}
// ---- Menu pause : réglages, sauvegardes ----
const SETTINGS_KEY='ari-tycoon-settings';
const settings=(()=>{try{return Object.assign({volume:1,shadows:true,dust:true,quality:1.5,sens:1},JSON.parse(localStorage.getItem(SETTINGS_KEY)||'{}'));}catch{return {volume:1,shadows:true,dust:true,quality:1.5,sens:1};}})();
function applySettings(){
  Sfx.volume=settings.volume;camSens=settings.sens;
  if(sun)sun.castShadow=!!settings.shadows;
  const detailed=settings.quality>=1;
  for(const light of workLights)light.visible=detailed;
  if(floorMaterial&&floorMaterial.bumpMap!==(detailed?floorDetail:null)){
    floorMaterial.bumpMap=detailed?floorDetail:null;floorMaterial.needsUpdate=true;
  }
  if(modelView){
    for(const m of new Set([modelView.roll.material,modelView.belt.material])){
      const relief=detailed?m.map:null;
      if(m.bumpMap!==relief){m.bumpMap=relief;m.bumpScale=.0018;m.needsUpdate=true;}
    }
  }
  if(renderer){renderer.setPixelRatio(Math.min(devicePixelRatio,settings.quality));renderer.setSize(stage.clientWidth,stage.clientHeight,false);}
  decor?.setDust?.(!!settings.dust);Sfx.ambient(settings.ambient!==false);Sfx.music(!!settings.music);
  try{localStorage.setItem(SETTINGS_KEY,JSON.stringify(settings));}catch{}
}
function toggleMenu(on=!menuOpen){
  if(dayOpen)return;
  menuOpen=on;paused=on&&!MP.on;input.clear();$('menu').hidden=!on;
  if(on){if(shopOpen)toggleShop(false);if(phoneOpen)togglePhone(false);menuTab('game');Sfx.play('click');}
}
function menuTab(tab){
  for(const b of document.querySelectorAll('.menu-tabs button'))b.classList.toggle('on',b.dataset.mtab===tab);
  for(const p of document.querySelectorAll('.mpanel'))p.hidden=p.dataset.mpanel!==tab;
  $('menuState').textContent=MP.on?'L’usine reste active pendant que tu consultes le menu.':'Le jeu est en pause.';
  $('soloRoles').hidden=MP.on;
  if(tab==='saves')renderSlots();
  if(tab==='mp'){$('mpName').value=settings.name||'';$('mpRoom').value=MP.on?MP.room:mpRoomDraft??(invitationSalle||settings.mpRoom||'ARI');renderMp();if(!location.protocol.startsWith('http'))mpStatus('Pour jouer à plusieurs, lance d’abord le serveur multijoueur (voir les étapes ci-dessous).');}
  if(tab==='settings'){$('setName').value=settings.name||'';$('setVest').value=String(settings.vest??0xff7a1a);$('setFps').checked=!!settings.showFps;$('setAuto').checked=settings.autoPerf!==false;$('setAmb').checked=settings.ambient!==false;$('setMusic').checked=!!settings.music;$('setGender').value=settings.gender||'m';$('setSkin').value=String(settings.skin??1);$('setHairC').value=String(settings.hairC??1);$('setVolume').value=Math.round(settings.volume*100);$('setShadows').checked=settings.shadows;$('setDust').checked=settings.dust;$('setQuality').value=String(settings.quality);$('setSens').value=Math.round(settings.sens*100);$('setFollow').checked=camFollow;$('setMute').checked=Sfx.muted;}
}
for(const b of document.querySelectorAll('.menu-tabs button'))b.onclick=()=>menuTab(b.dataset.mtab);
$('menuBtn').onclick=()=>toggleMenu();$('menuResume').onclick=()=>toggleMenu(false);
$('menuNew').onclick=()=>$('resetTycoon').click();
$('setVolume').oninput=e=>{settings.volume=e.target.value/100;applySettings();};
$('setShadows').onchange=e=>{settings.shadows=e.target.checked;applySettings();};
$('setDust').onchange=e=>{settings.dust=e.target.checked;applySettings();};
$('setQuality').onchange=e=>{settings.quality=Number(e.target.value);applySettings();};
$('setSens').oninput=e=>{settings.sens=e.target.value/100;applySettings();};
$('setFollow').onchange=e=>{camFollow=e.target.checked;try{localStorage.setItem('ari-cam-follow',camFollow?'1':'0');}catch{}};
$('setMute').onchange=e=>setMute(e.target.checked);
$('setName').oninput=e=>{settings.name=e.target.value.slice(0,18);applySettings();};
$('setVest').onchange=e=>{settings.vest=Number(e.target.value);applySettings();applyPlayerLook();};
$('setFps').onchange=e=>{settings.showFps=e.target.checked;applySettings();};
$('setAuto').onchange=e=>{settings.autoPerf=e.target.checked;applySettings();};
$('setAmb').onchange=e=>{settings.ambient=e.target.checked;applySettings();};
$('setMusic').onchange=e=>{settings.music=e.target.checked;applySettings();};
for(const [id,key] of [['setGender','gender'],['setSkin','skin'],['setHairC','hairC']])$(id).onchange=e=>{settings[key]=key==='gender'?e.target.value:Number(e.target.value);applySettings();applyPlayerLook();Sfx.play('click');};
const slotKey=i=>'ari-tycoon-slot-'+i;
function snapshot(){return {economy,props:props.map(PhysiqueAtelier.pack),galets:reel.galets.snapshot(),length:reel.length,manualRpm:reel.manualRpm,player:{x:player.x,z:player.z,yaw:player.yaw},cart:handling.cart,location:handling.location,ground:handling.ground};}
function renderSlots(){
  if(MP.on){$('slots').innerHTML='<p class="meta">🌐 Tu es en multijoueur. Tes sauvegardes SOLO sont protégées : quitte la salle pour les enregistrer ou les charger.</p>';return;}
  $('slots').innerHTML=[1,2,3].map(i=>{let d=null;try{d=JSON.parse(localStorage.getItem(slotKey(i)));}catch{}
    const info=d?.data?.economy?`Jour ${d.data.economy.day?.n??'?'} · ${money(d.data.economy.cash||0)} · ${stars(d.data.economy.rep??2.5)} · ${new Date(d.at).toLocaleString('fr-FR',{dateStyle:'short',timeStyle:'short'})}`:'Emplacement vide';
    return `<div class="slot"><div><b>Emplacement ${i}</b><small>${info}</small></div><button data-save="${i}">Sauvegarder ici</button><button data-load="${i}" ${d?'':'disabled'}>Charger</button></div>`;}).join('');
  for(const b of document.querySelectorAll('[data-save]'))b.onclick=()=>{try{localStorage.setItem(slotKey(b.dataset.save),JSON.stringify({at:Date.now(),data:snapshot()}));notify('💾 Partie sauvegardée dans l’emplacement '+b.dataset.save+'.');Sfx.play('click');}catch{notify('Sauvegarde impossible dans ce navigateur.','warn');}renderSlots();};
  for(const b of document.querySelectorAll('[data-load]'))b.onclick=()=>{if(!confirm('Charger cet emplacement ? La partie en cours non sauvegardée sera remplacée.'))return;try{const d=JSON.parse(localStorage.getItem(slotKey(b.dataset.load)));loadSave(d.data);}catch{notify('Emplacement illisible.','warn');}};
}
function loadSave(data){
  if(MP.on){notify('Quitte le multijoueur avant de charger une partie solo.','warn');return;}
  if(!data||typeof data!=='object'||!data.economy)throw new Error('format');
  removeEventListener('pagehide',persist);Tycoon.save(data);location.reload();
}
$('exportSave').onclick=()=>{
  // En mode multijoueur, exporter la sauvegarde SOLO, pas l'économie commune.
  const exportData=MP.on?MP.soloBackup:snapshot();
  const blob=new Blob([JSON.stringify({game:'ARI Factory Tycoon',at:Date.now(),data:exportData},null,1)],{type:'application/json'});
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='ari-factory-tycoon-jour-'+economy.day.n+'.json';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
};
$('importSave').onchange=e=>{
  if(MP.on){notify('Quitte le multijoueur avant d’importer une sauvegarde solo.','warn');e.target.value='';return;}
  const f=e.target.files?.[0];if(!f)return;const r=new FileReader();
  r.onload=()=>{try{const d=JSON.parse(r.result);if(!confirm('Importer cette sauvegarde ? La partie en cours sera remplacée.'))return;loadSave(d.data||d);}catch{notify('Fichier de sauvegarde invalide.','warn');Sfx.play('error');}};
  r.readAsText(f);e.target.value='';
};
// ---- Commandes tactiles supplémentaires ----
$('touchPunch').onpointerdown=e=>{e.preventDefault();friendAction();};
$('touchRun').onpointerdown=e=>{e.preventDefault();runHeld=!runHeld;$('touchRun').classList.toggle('on',runHeld);};
$('touchZoomIn').onpointerdown=e=>{e.preventDefault();camZoom=Math.max(.55,camZoom*.85);};
$('touchZoomOut').onpointerdown=e=>{e.preventDefault();camZoom=Math.min(1.9,camZoom*1.15);};
// ===================== V10 : graphismes, physique des objets, missions, HUD =====================
let floorMaterial=null,floorDetail=null,updateCabinet=null,protectCamera=null;
const workLights=[];
let hemi=null,sunTarget=null,playerBlob=null,cartBlob=null,blobTex=null;
const sway={x:0,z:0,vx:0,vz:0,last:0};
const cartVel={x:0,z:0,px:null,pz:null};
// ---------- Graphismes ----------
function radialTex(inner,outer,size=128){const c=document.createElement('canvas');c.width=c.height=size;const g=c.getContext('2d');const gr=g.createRadialGradient(size/2,size/2,0,size/2,size/2,size/2);gr.addColorStop(0,inner);gr.addColorStop(1,outer);g.fillStyle=gr;g.fillRect(0,0,size,size);return new THREE.CanvasTexture(c);}
function blob(w,d,op=.5){const m=new THREE.Mesh(new THREE.PlaneGeometry(w,d),new THREE.MeshBasicMaterial({map:blobTex,transparent:true,depthWrite:false,opacity:op}));m.rotation.x=-Math.PI/2;m.renderOrder=2;m.userData.op=op;scene.add(m);return m;}
function upgradeGraphics(){
  AmbianceAtelier.halle(scene,renderer);
  // Sol béton époxy : nuances, grain, joints de dilatation, traces de pneus, taches.
  const floor=scene.children.find(o=>o.isMesh&&o.geometry?.parameters?.width===64);
  if(floor){
    const loader=new THREE.TextureLoader(),albedo=loader.load(AtelierSurfaces.floor),relief=loader.load(AtelierSurfaces.relief);
    for(const tex of [albedo,relief]){
      tex.wrapS=tex.wrapT=THREE.RepeatWrapping;tex.repeat.set(8,8);
      tex.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
    }
    albedo.encoding=THREE.sRGBEncoding;
    const oldFloorTexture=floor.material.map;
    floorMaterial=floor.material;floorDetail=relief;
    Object.assign(floorMaterial,{map:albedo,bumpMap:relief,bumpScale:.018,roughnessMap:relief,roughness:.88,metalness:.055,envMapIntensity:.46});
    floorMaterial.color.setHex(0xb9c2c5);floorMaterial.needsUpdate=true;
    oldFloorTexture?.dispose();

  }
  for(const [x,z,color] of [[-.8,.2,0xffe6c1],[3.5,-4,0xc0e2ff]]){
    const l=new THREE.PointLight(color,.55,7,2);l.position.set(x,3.8,z);scene.add(l);workLights.push(l);
  }
  // Ombres plus fines qui suivent le joueur.
  sunTarget=new THREE.Object3D();scene.add(sunTarget);sun.target=sunTarget;
  // Faisceaux lumineux et halos sous les luminaires.
  const sc=document.createElement('canvas');sc.width=4;sc.height=128;const sg=sc.getContext('2d'),gr=sg.createLinearGradient(0,0,0,128);gr.addColorStop(0,'rgba(255,240,210,1)');gr.addColorStop(1,'rgba(255,240,210,0)');sg.fillStyle=gr;sg.fillRect(0,0,4,128);
  const shaftMat=new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(sc),transparent:true,opacity:.075,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide});
  const glowMat=new THREE.SpriteMaterial({map:radialTex('rgba(255,240,200,1)','rgba(255,240,200,0)'),blending:THREE.AdditiveBlending,depthWrite:false,transparent:true,opacity:.7});
  for(const z of [-6,2,9])for(const x of [-7,1,8]){
    const s=new THREE.Mesh(new THREE.CylinderGeometry(.8,2.4,5.4,24,1,true),shaftMat);s.position.set(x,2.88,z);scene.add(s);
    const gl=new THREE.Sprite(glowMat);gl.position.set(x,5.5,z);gl.scale.set(3.2,1.4,1);scene.add(gl);
  }
  shaftMatG=shaftMat;glowMatG=glowMat;
  // Ombres de contact (douces) sous le personnage et l'engin.
  blobTex=radialTex('rgba(0,0,0,.85)','rgba(0,0,0,0)');
  playerBlob=blob(.95,.95,.5);cartBlob=blob(1.25,2.3,.45);
}
// Couleurs de l'éclairage de la journée, créées une seule fois.
const DL={t:new THREE.Color(),bg:new THREE.Color(),sky:new THREE.Color(),
  morning:new THREE.Color(0xffdfb8),noon:new THREE.Color(0xfff3df),evening:new THREE.Color(0xffb07b),
  bg0:new THREE.Color(0xa6bcc8),bg1:new THREE.Color(0xb9c9cd),bg2:new THREE.Color(0xae9e95),bgNight:new THREE.Color(0x465b70),zenith:new THREE.Color(0xdbefff),moon:new THREE.Color(0x9fbfeb),
  s0:new THREE.Color(0xdfe9f2),s1:new THREE.Color(0xeef6ff),s2:new THREE.Color(0xffb27a),s3:new THREE.Color(0x26304a)};
function dayLight(){
  if(!sun||!hemi)return;
  const f=(economy.playTime%DAY)/DAY;
  sun.color.copy(f<.5?DL.t.copy(DL.morning).lerp(DL.noon,f*2):DL.t.copy(DL.noon).lerp(DL.evening,(f-.5)*2));
  sun.intensity=1.48+.5*Math.sin(Math.PI*f);hemi.intensity=.71+.19*Math.sin(Math.PI*f);nightLight(f);
  const bg=DL.bg.copy(DL.bg0).lerp(DL.bg1,Math.min(1,f*3)).lerp(DL.bg2,Math.max(0,(f-.7)/.3));
  bg.lerp(DL.bgNight,Math.max(0,(f-.86)/.14));scene.background.copy(bg);scene.fog.color.copy(bg);
  // Le soleil traverse la halle d'est en ouest : les ombres tournent dans la journée.
  sun.position.set(player.x-6+12*f,8,player.z-2.5);sunTarget.position.set(player.x,0,player.z);
}
// ---------- Physique : objets poussables ----------
const props=[],propHomes=[];
function propMesh(kind){
  const g=new THREE.Group(),pivot=new THREE.Group();g.add(pivot);
  const M=(c,o={})=>new THREE.MeshStandardMaterial({color:c,roughness:o.r??.6,metalness:o.m??.05});
  const add=(geo,m,y)=>{const x=new THREE.Mesh(geo,m);x.position.y=y;x.castShadow=x.receiveShadow=true;pivot.add(x);return x;};
  if(kind==='cone'){add(new THREE.BoxGeometry(.34,.04,.34),M(0x1d2224),.02);add(new THREE.ConeGeometry(.15,.48,20),M(0xff6a1a,{r:.45}),.28);add(new THREE.CylinderGeometry(.085,.11,.08,20),M(0xffffff,{r:.3}),.3);}
  else if(kind==='box'){add(new THREE.BoxGeometry(.42,.38,.42),M(0xc49a6c,{r:.85}),.19);add(new THREE.BoxGeometry(.43,.02,.08),M(0xb08752,{r:.5}),.385);}
  else if(kind==='roll'){
    const rubber=M(0x38494a,{r:.82}),steel=M(0x8eabb2,{r:.38,m:.62}),stripe=M(0x72aabc);
    const axle=(r,w,m,x=0)=>{const a=add(new THREE.CylinderGeometry(r,r,w,36),m,0);a.rotation.z=Math.PI/2;a.position.x=x;};
    axle(.268,.43,rubber);
    for(const side of [-1,1]){
      axle(.285,.024,steel,side*.226);axle(.085,.028,rubber,side*.245);
      const mark=add(new THREE.BoxGeometry(.012,.13,.025),stripe,.17);mark.position.x=side*.242;
    }
  }
  else{add(new THREE.CylinderGeometry(.29,.29,.88,24),M(0x2d5d96,{r:.4,m:.4}),.44);for(const y of [.2,.68])add(new THREE.CylinderGeometry(.3,.3,.04,24),M(0x23476f,{m:.5}),y);add(new THREE.CylinderGeometry(.27,.27,.01,24),M(0x8f999c,{m:.7}),.885);}
  scene.add(g);return {g,pivot};
}
function seedProps(){
  if(props.length)return;
  for(const [kind,positions] of [['box',[[5,-6.95],[5.45,-6.7],[5.2,-6.3],[5.5,-7.15]]],
    ['barrel',[[-5.5,2.6],[-5,2.8],[-5.6,3.15]]],['cone',[[1.95,2.4],[5.75,1.2],[5.7,-3.0]]]]){
    for(const [x,z] of positions)props.push(PhysiqueAtelier.body(kind,x,z));
  }
  for(const [x,z] of course.cones)props.push(PhysiqueAtelier.body('cone',x,z,true));
  for(const [x,z,a] of [[-3.45,-5.95,.38],[1.45,3.2,-.55]]){
    const p=PhysiqueAtelier.body('roll',x,z);p.a=a;props.push(p);
  }
  propHomes.push(...props.map(PhysiqueAtelier.pack));
  if(Array.isArray(saved?.props))saved.props.slice(0,props.length).forEach((item,i)=>PhysiqueAtelier.restore(props[i],item));
}
function buildProps(){
  for(const p of props){
    const {g,pivot}=propMesh(p.kind);p.mesh=g;p.pivot=pivot;p.blob=blob(p.r*3.2,p.r*3.2,.35);
  }
}
function pushAgainstBox(p,b,movingCart){
  const x=p.x-b.x,z=p.z-b.z;
  const lx=x*b.c-z*b.s,lz=x*b.s+z*b.c;
  let sx=Math.max(-b.hw,Math.min(b.hw,lx)),sz=Math.max(-b.hd,Math.min(b.hd,lz));
  const inside=lx===sx&&lz===sz;
  if(inside){
    if(b.hw-Math.abs(lx)<b.hd-Math.abs(lz))sx=lx<0?-b.hw:b.hw;
    else sz=lz<0?-b.hd:b.hd;
  }
  const cx=b.x+sx*b.c+sz*b.s,cz=b.z-sx*b.s+sz*b.c;
  if(inside){
    const dist=Math.hypot(p.x-cx,p.z-cz);
    if(dist>1e-8){p.x=cx+(cx-p.x)/dist*.0001;p.z=cz+(cz-p.z)/dist*.0001;}
  }
  const vx=movingCart?cartVel.x+handling.turnRate*(cz-handling.cart.z):0;
  const vz=movingCart?cartVel.z-handling.turnRate*(cx-handling.cart.x):0;
  return hitProp(p,cx,cz,0,vx,vz,movingCart?.20:.13,movingCart?(handling.spec.mass||400):50000);
}
function hitProp(p,cx,cz,cr,vx,vz,e,mass=76){
  const dx=p.x-cx,dz=p.z-cz,d=Math.hypot(dx,dz),min=p.r+cr;if(d>=min)return 0;
  const nx=d>1e-6?dx/d:1,nz=d>1e-6?dz/d:0,pen=min-d;p.x+=nx*pen;p.z+=nz*pen;
  return PhysiqueAtelier.momentum(p,nx,nz,vx,vz,mass,e);
}
function solidPush(p){
  const r=p.r;
  if(p.x<-6+r){p.x=-6+r;p.vx=Math.abs(p.vx)*.3;}if(p.x>6-r){p.x=6-r;p.vx=-Math.abs(p.vx)*.3;}
  if(p.z<-7.6+r){p.z=-7.6+r;p.vz=Math.abs(p.vz)*.3;}if(p.z>5.2-r){p.z=5.2-r;p.vz=-Math.abs(p.vz)*.3;}
  for(const edges of solids){
    if(edges===obstacles[2])continue;
    const [l,rr,t,b]=edges;
    const cx=Math.max(l,Math.min(p.x,rr)),cz=Math.max(t,Math.min(p.z,b)),dx=p.x-cx,dz=p.z-cz,d=Math.hypot(dx,dz);
    if(d>=r)continue;
    if(d<1e-6){const opts=[[p.x-l+r,-1,0],[rr-p.x+r,1,0],[p.z-t+r,0,-1],[b-p.z+r,0,1]].sort((a,b2)=>a[0]-b2[0])[0];p.x+=opts[1]*opts[0];p.z+=opts[2]*opts[0];continue;}
    const nx=dx/d,nz=dz/d;p.x+=nx*(r-d);p.z+=nz*(r-d);const vn=p.vx*nx+p.vz*nz;if(vn<0){p.vx-=1.35*vn*nx;p.vz-=1.35*vn*nz;}
  }
}
function propsTick(dt){
  if(!(dt>0))return;
  if(cartVel.px!==null){cartVel.x=(handling.cart.x-cartVel.px)/dt;cartVel.z=(handling.cart.z-cartVel.pz)/dt;}cartVel.px=handling.cart.x;cartVel.pz=handling.cart.z;
  const c=handling.cart,parts=Contacts.vehicle(c.x,c.z,c.yaw,economy.vehicle,cargo().mass),cc=[...parts.body,...parts.forks],pallets=palletBoxes(),act=props.filter(p=>!p.course||course.visible);
  for(const p of act){
    if(p.x>BELT.l&&p.x<BELT.r&&p.z>BELT.t&&p.z<BELT.b){
      p.vz+=(beltSpeed()-p.vz)*(1-Math.exp(-6*dt));
    }
    PhysiqueAtelier.advance(p,dt);
    let hit=0;
    const top=p.kind==='roll'?2*p.r:p.tipped?p.r*2:p.height;
    if(!handling.driving&&player.y<top-.025){
      const nx=p.x-player.x,nz=p.z-player.z,dist=Math.hypot(nx,nz);
      hit=hitProp(p,player.x,player.z,.24,footVelocity.x,footVelocity.z,p.restitution);
      if(hit>.02&&dist>.0001){
        const normalSpeed=(footVelocity.x*nx+footVelocity.z*nz)/dist;
        const loss=Math.max(0,normalSpeed)*Math.min(.6,p.m/(76+p.m));
        footVelocity.x-=loss*nx/dist;footVelocity.z-=loss*nz/dist;
        pushEffort=Math.max(pushEffort,Math.min(1,p.m/32)*Math.min(1,hit));
      }
    }
    if(mpIsHost())for(const other of MP.players.values()){
      const st=other.target;if(!st||st.drv||st.y>=top-.025)continue;
      hit=Math.max(hit,hitProp(p,st.x,st.z,.24,other.contactVx||0,other.contactVz||0,p.restitution));
    }
    for(const part of cc)hit=Math.max(hit,pushAgainstBox(p,part,true));
    if(hit>.6){Sfx.play(p.kind==='cone'?'cone':'knock');if(p.kind==='box'&&hit>1.4)dust(p.x,p.z,3,.1);}
    if(PhysiqueAtelier.tip(p,hit)&&p.course&&course.running)course.hits++;
  }
  for(let i=0;i<act.length;i++)for(let j=i+1;j<act.length;j++){
    const a=act[i],b=act[j],dx=b.x-a.x,dz=b.z-a.z,d=Math.hypot(dx,dz),min=a.r+b.r;if(d>=min)continue;
    const nx=d>.000001?dx/d:1,nz=d>.000001?dz/d:0,pen=min-d,wa=b.m/(a.m+b.m),wb=a.m/(a.m+b.m);a.x-=nx*pen*wa;a.z-=nz*pen*wa;b.x+=nx*pen*wb;b.z+=nz*pen*wb;
    const rel=(a.vx-b.vx)*nx+(a.vz-b.vz)*nz;if(rel>0){const j2=1.3*rel/(1/a.m+1/b.m);a.vx-=j2/a.m*nx;a.vz-=j2/a.m*nz;b.vx+=j2/b.m*nx;b.vz+=j2/b.m*nz;}
  }
  for(const p of act){
    for(const pallet of pallets)pushAgainstBox(p,pallet,false);
    solidPush(p);
    // Objet coincé contre un mur : c'est le personnage qui recule.
    const dx=player.x-p.x,dz=player.z-p.z,d=Math.hypot(dx,dz),min=p.r+.24;
    if(!handling.driving&&player.y<(p.tipped?2*p.r:p.height)-.025&&d<min&&d>1e-6)moveFoot(dx/d*(min-d),dz/d*(min-d));
  }
}
function syncProps(dt){
  for(const p of props){
    const on=!p.course||course.visible;p.mesh.visible=on;p.blob.visible=on;if(!on)continue;
    if(p.kind==='roll'){
      p.mesh.position.set(p.x,p.r,p.z);p.mesh.rotation.set(0,p.a,0);p.pivot.rotation.set(p.roll,0,0);
    }else if(p.tip>0){
      const angle=p.tip*Math.PI/2;p.mesh.position.set(p.x,p.r*Math.sin(angle),p.z);
      p.mesh.rotation.set(0,p.tipDir,0);p.pivot.rotation.set(angle,p.kind==='barrel'?p.roll:0,0,'XYZ');
    }else{
      p.mesh.position.set(p.x,0,p.z);p.mesh.rotation.set(0,p.a,0);p.pivot.rotation.set(0,0,0);
    }
    p.blob.position.set(p.x,.006,p.z);
  }
}
// Balancement de la bobine sur la palette (ressort amorti).
function swayTick(dt){
  if(!(dt>0))return;
  const acc=(handling.speed-sway.last)/dt;sway.last=handling.speed;
  const on=(handling.location==='cart'||economy.workshop.cargo)&&!handling.transfer?1:0;
  const tx=Math.max(-.14,Math.min(.14,acc*.035))*on,tz=Math.max(-.14,Math.min(.14,-handling.speed*handling.turnRate*.06))*on;
  const steps=Math.ceil(dt*90),h=dt/steps;
  for(let i=0;i<steps;i++){
    sway.vx+=((tx-sway.x)*70-sway.vx*9)*h;sway.x+=sway.vx*h;
    sway.vz+=((tz-sway.z)*70-sway.vz*9)*h;sway.z+=sway.vz*h;
  }
}
function applySway(){if(handling.cargo?.visible&&handling.location==='cart'&&!handling.transfer){handling.cargo.rotation.x=sway.x;handling.cargo.rotation.z=sway.z;handling.wood.rotation.x=sway.x*.25;}else if(handling.cargo){handling.cargo.rotation.x=handling.cargo.rotation.z=0;}}
// ---------- Parcours d'agilité (mission) ----------
const course={visible:false,running:false,t:0,next:0,hits:0,meshes:[],rings:[],
  start:{x:-1.45,z:-6.9},cps:[{x:-2.8,z:-7.15},{x:-3.8,z:-5.85},{x:-4.8,z:-7.15},{x:-5.35,z:-4.3},{x:-3.3,z:-3.75},{x:-1.5,z:-4.7}],
  hurdles:[[-5.8,-3.9,-5.5,-5.32],[-4.4,-4.22,-4.6,-3.25]],cones:[[-2.3,-6.5],[-3.3,-6.5],[-4.3,-6.5],[-5.3,-6.5],[-2.3,-7.35],[-4.3,-5.7],[-3.3,-7.35]]};
function buildCourse(){
  const ring=(p,color,r=.42)=>{const m=new THREE.Mesh(new THREE.RingGeometry(r-.06,r,40),new THREE.MeshBasicMaterial({color,transparent:true,opacity:.9,side:THREE.DoubleSide,depthWrite:false}));m.rotation.x=-Math.PI/2;m.position.set(p.x,.014,p.z);scene.add(m);course.meshes.push(m);return m;};
  course.startRing=ring(course.start,0x36ba78,.5);
  course.cps.forEach((p,i)=>{const r=ring(p,i===course.cps.length-1?0xffffff:0xffc255);course.rings.push(r);
    const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d');g.fillStyle=i===course.cps.length-1?'#fff':'#ffc255';g.font='900 44px sans-serif';g.textAlign='center';g.fillText(i===course.cps.length-1?'⚑':String(i+1),32,48);
    const n=new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(c),depthWrite:false}));n.position.set(p.x,.9,p.z);n.scale.set(.42,.42,1);scene.add(n);course.meshes.push(n);r.userData.num=n;});
  const M=c=>new THREE.MeshStandardMaterial({color:c,roughness:.5});
  for(const [l,r,t,b] of course.hurdles){
    const horiz=r-l>b-t,len=horiz?r-l:b-t,cx=(l+r)/2,cz=(t+b)/2;
    for(const s of [-1,1]){const post=new THREE.Mesh(new THREE.BoxGeometry(.06,.34,.06),M(0x39454a));post.position.set(cx+(horiz?s*len/2:0),.17,cz+(horiz?0:s*len/2));post.castShadow=true;scene.add(post);course.meshes.push(post);}
    const n=Math.round(len/.25);for(let i=0;i<n;i++){const bar=new THREE.Mesh(new THREE.BoxGeometry(horiz?len/n:.05,.06,horiz?.05:len/n),M(i%2?0x1d2224:0xf2c230));bar.position.set(horiz?l+(i+.5)*len/n:cx,.3,horiz?cz:t+(i+.5)*len/n);bar.castShadow=true;scene.add(bar);course.meshes.push(bar);}
  }

}
function resetCourse(){course.running=false;course.next=0;course.t=0;course.hits=0;for(const p of props)if(p.course){p.x=p.home.x;p.z=p.home.z;p.vx=p.vz=p.va=0;p.tipped=false;p.tip=0;p.roll=0;}}
function courseTick(dt){
  const q=quest();course.visible=!!q&&q.ev==='course';
  if(!course.visible){if(course.running)resetCourse();return;}
  if(!course.running){
    if(Math.hypot(player.x-course.start.x,player.z-course.start.z)<.5&&!handling.driving){resetCourse();course.running=true;Sfx.play('start');notify('⏱️ Parcours lancé : passe les portes 1 → '+course.cps.length+' dans l’ordre !');}
    return;
  }
  course.t+=dt;
  const cp=course.cps[course.next];
  if(Math.hypot(player.x-cp.x,player.z-cp.z)<.62){course.next++;Sfx.play('checkpoint');
    if(course.next>=course.cps.length){const t=course.t,h=course.hits;course.running=false;notify('🏁 Parcours terminé en '+fmt1(t)+' s · '+h+' plot'+(h>1?'s':'')+' renversé'+(h>1?'s':''),'goal');if(!guestAct('course',[t,h])){recordCourse(t,h);questEvent('course',{t,hits:h});}setTimeout(resetCourse,1500);}}
  if(course.t>90){notify('⌛ Parcours abandonné (plus de 90 s).','warn');resetCourse();}
}
function updateCourseVisuals(){
  const t=performance.now()/1000;for(const m of course.meshes)m.visible=course.visible;
  course.rings.forEach((r,i)=>{const next=course.running&&i===course.next;r.material.opacity=course.running&&i<course.next?.25:.9;r.scale.setScalar(next?1+Math.sin(t*6)*.12:1);});
  course.startRing.scale.setScalar(course.running?1:1+Math.sin(t*4)*.1);
  const hud=$('courseHud');hud.hidden=!course.running;
  if(course.running){$('courseTime').textContent=fmt1(course.t)+' s';$('courseInfo').textContent='Porte '+Math.min(course.next+1,course.cps.length)+' / '+course.cps.length+' · plots renversés : '+course.hits;}
}
// ---------- Outils égarés (mission) ----------
const TOOLS=[{x:-5.55,z:-7.25,y:.3,name:'Clé à molette',c:0xb8c2c6},{x:5.65,z:-7.35,y:.3,name:'Casque de rechange',c:0xffc255},{x:-4.6,z:-2.08,y:1.12,name:'Mètre ruban',c:0xf2c230,high:true},{x:0,z:-6.2,y:.78,name:'Gants de manutention',c:0x3d7fd1,high:true},{x:-1.0,z:4.85,y:.3,name:'Lampe torche',c:0xd04a3a}];
const toolMeshes=[];
function buildTools(){
  const glow=new THREE.SpriteMaterial({map:radialTex('rgba(120,230,255,1)','rgba(120,230,255,0)'),blending:THREE.AdditiveBlending,depthWrite:false,transparent:true});
  for(const t of TOOLS){
    const g=new THREE.Group();g.position.set(t.x,t.y,t.z);scene.add(g);
    const m=new THREE.MeshStandardMaterial({color:t.c,roughness:.3,metalness:.6,emissive:t.c,emissiveIntensity:.25});
    const a=new THREE.Mesh(new THREE.BoxGeometry(.26,.05,.06),m);g.add(a);const b=new THREE.Mesh(new THREE.TorusGeometry(.06,.02,8,16),m);b.position.x=.15;g.add(b);
    const s=new THREE.Sprite(glow);s.scale.set(.7,.7,1);g.add(s);
    const beam=new THREE.Mesh(new THREE.CylinderGeometry(.04,.04,3,8,1,true),new THREE.MeshBasicMaterial({color:0x8fe8ff,transparent:true,opacity:.18,blending:THREE.AdditiveBlending,depthWrite:false}));beam.position.y=1.4;g.add(beam);
    toolMeshes.push(g);
  }
}
function toolsTick(){
  const q=quest(),on=!!q&&q.ev==='collect',mask=economy.quest.mask||0,t=performance.now()/1000;
  TOOLS.forEach((tool,i)=>{
    const g=toolMeshes[i];if(!g)return;const got=mask&(1<<i);g.visible=on&&!got;if(!g.visible)return;
    g.rotation.y=t*2;g.position.y=tool.y+Math.sin(t*3+i)*.05;
    if(Math.hypot(player.x-tool.x,player.z-tool.z)<.55&&(!tool.high||player.y>.2)){
      if(mpGuest()){if(!MP.sentTools.has(i)){MP.sentTools.add(i);guestAct('tool',[i]);Sfx.play('pickup');notify('🔧 Trouvé : '+tool.name+' !');}return;}
      economy.quest.mask=mask|(1<<i);Sfx.play('pickup');notify('🔧 Trouvé : '+tool.name+' !');dust(tool.x,tool.z,6,tool.y,0x9fe9ff);questEvent('collect');
    }
  });
}
// ---------- Missions : campagne ----------
const QUESTS=[
  {chap:'1 · Premiers pas',title:'Première bobine',desc:'Enroule une bobine jusqu’à 100 % au pupitre (E).',ev:'full',goal:1,reward:100},
  {chap:'1 · Premiers pas',title:'Le téléphone sonne',desc:'Accepte une commande client sur le téléphone (T).',ev:'accept',goal:1,reward:80,check:()=>economy.orders.length>0},
  {chap:'1 · Premiers pas',title:'Livraison réussie',desc:'Charge et livre une commande complète au camion (V).',ev:'deliver',goal:1,reward:250},
  {chap:'2 · Savoir-faire',title:'Parcours d’agilité',desc:'Va au cercle vert à gauche de la machine (saute par-dessus la bande !) puis passe les 6 portes en moins de 25 s.',ev:'course',goal:1,time:25,maxHits:99,reward:300},
  {chap:'2 · Savoir-faire',title:'Contrôle qualité',desc:'Valide 3 contrôles demandés par l’atelier pendant l’enroulement.',ev:'check',goal:3,reward:200},
  {chap:'2 · Savoir-faire',title:'Zéro défaut',desc:'Vends 3 bobines d’affilée en parfait état (100 %) : conduis en douceur !',ev:'perfect',goal:3,reward:400},
  {chap:'3 · L’atelier',title:'Inventaire',desc:'Retrouve les 5 outils égarés (balises bleues). Certains sont en hauteur : il faut sauter.',ev:'collect',goal:5,reward:500},
  {chap:'3 · L’atelier',title:'Livraison express',desc:'Livre une commande en utilisant moins de la moitié de son délai.',ev:'early',goal:1,reward:500},
  {chap:'3 · L’atelier',title:'Premier employé',desc:'Embauche un membre du personnel dans la boutique (B).',ev:'hire',goal:1,reward:300,check:()=>Tycoon.staff.some(s=>economy.staff[s.id].hired)},
  {chap:'4 · Industrie',title:'Urgence hospitalière',desc:'L’Hôpital Nord appelle : accepte et livre sa commande URGENTE avant la fin du délai.',ev:'rush',goal:1,reward:1200},
  {chap:'4 · Industrie',title:'Journée sans panne',desc:'Termine une journée complète sans aucune panne (fais l’entretien à temps).',ev:'cleanday',goal:1,reward:600},
  {chap:'4 · Industrie',title:'Expansion',desc:'Achète la ligne 2 dans la boutique.',ev:'line',goal:1,reward:1500,check:()=>economy.lines[0].owned},
  {chap:'5 · Excellence',title:'Pilote d’élite',desc:'Parcours d’agilité en moins de 13 s sans renverser un seul plot.',ev:'course',goal:1,time:13,maxHits:0,reward:1500},
  {chap:'5 · Excellence',title:'Réputation en or',desc:'Atteins 4,5 étoiles de réputation.',ev:'rep',goal:1,reward:2500,check:()=>economy.rep>=4.5},
  {chap:'5 · Excellence',title:'Magnat de la bobine',desc:'Accumule 50 000 € de trésorerie.',ev:'cash',goal:1,reward:5000,check:()=>economy.cash>=50000}
];
let rushCd=0,questClock=0;
function quest(){return QUESTS[economy.quest.i]||null;}
function questProgress(n=1,set=false){const q=quest();if(!q)return;economy.quest.n=set?n:economy.quest.n+n;if(economy.quest.n>=q.goal)completeQuest();else{Sfx.play('checkpoint');refreshQuest();}}
function completeQuest(){
  const q=quest();if(!q)return;
  economy.credit(q.reward);economy.addRep(.15);floatGain(q.reward);confetti(90);cheer();Sfx.play('quest');
  notify('🎯 Mission accomplie : '+q.title+' · +'+money(q.reward),'goal');economy.log('🎯 Mission « '+q.title+' » accomplie (+'+money(q.reward)+').');
  economy.quest={i:economy.quest.i+1,n:0,best:null,mask:0};const nx=quest();
  if(nx)setTimeout(()=>notify('🎯 Nouvelle mission : '+nx.title),1800);else setTimeout(()=>notify('🏆 Campagne terminée ! Tu es le patron de l’usine.','goal'),1800);
  persist();refreshQuest();
}
function questEvent(ev,data={}){
  if(mpGuest()&&!MP.remoteAction)return; // les missions communes avancent chez l'hôte
  const q=quest();if(!q)return;
  if(ev==='ship'){
    const s=data.sale;
    if(q.ev==='perfect'&&!data.line){if(s.quality>=.995)questProgress();else{economy.quest.n=0;notify('Zéro défaut : série remise à zéro (bobine abîmée).','warn');refreshQuest();}}
    if(s.done){if(q.ev==='deliver')questProgress();if(q.ev==='early'&&s.done.time>(s.done.total||s.done.time)*.5)questProgress();if(q.ev==='rush'&&s.done.rush)questProgress();}
    return;
  }
  if(ev==='course'&&q.ev==='course'){
    const ok=data.t<=q.time&&data.hits<=q.maxHits;economy.quest.best=Math.min(economy.quest.best??999,data.t);
    if(ok)completeQuest();else{notify('Objectif : moins de '+q.time+' s'+(q.maxHits===0?' sans plot renversé':'')+'. Réessaie depuis le cercle vert !','warn');refreshQuest();}
    return;
  }
  if(ev==='day'&&q.ev==='cleanday'){if(!data.sum.breakdowns&&data.sum.sold>0)completeQuest();else notify('Journée sans panne : '+(data.sum.breakdowns?data.sum.breakdowns+' panne(s) aujourd’hui':'aucune bobine vendue')+', réessaie demain.','warn');return;}
  if(ev==='collect'&&q.ev==='collect'){let n=0,m=economy.quest.mask;while(m){n+=m&1;m>>=1;}questProgress(n,true);return;}
  if(ev===q.ev)questProgress();
}
function questTick(dt){
  const q=quest();if(!q)return;
  questClock+=dt;if(questClock>1){questClock=0;if(q.check?.())completeQuest();}
  if(q.ev==='rush'){rushCd=Math.max(0,rushCd-dt);if(rushCd===0&&![...economy.offers,...economy.orders].some(o=>o.rush)){const o=economy.rushOffer();if(o){phoneNotify('🚨 URGENT : l’Hôpital Nord a besoin d’une bobine en 5 min !','ring');phoneSig='';}rushCd=25;}}
}
function questGoal(base){
  if(evt.cur?.id==='fire')return {...base,text:'🔥 Exercice incendie : rejoins le point de rassemblement à pied !',target:{...ASSEMBLY,label:'Rassemblement'}};
  if(course.running){const cp=course.cps[course.next];return {...base,text:'Parcours : porte '+(course.next+1)+' / '+course.cps.length+' · '+fmt1(course.t)+' s',target:{x:cp.x,z:cp.z,label:'Porte '+(course.next+1)}};}
  return tourGoal()||base;
}
function refreshQuest(){
  const q=quest(),put=(id,v)=>{const e=$(id);if(e.textContent!==v)e.textContent=v;};
  if(!q){put('qChap','Campagne terminée');put('qTitle','🏆 Toutes les missions sont accomplies');put('qDesc','Continue à développer ton usine librement.');sty('qBar','width','100%');put('qProg','');return;}
  put('qChap','Mission '+(economy.quest.i+1)+' / '+QUESTS.length+' · Chapitre '+q.chap);put('qTitle',q.title);put('qDesc',q.desc);
  sty('qBar','width',Math.min(100,100*economy.quest.n/q.goal)+'%');
  put('qProg',(q.goal>1?economy.quest.n+' / '+q.goal+' · ':'')+'Récompense '+money(q.reward)+(q.ev==='course'&&economy.quest.best?' · record '+fmt1(economy.quest.best)+' s':''));
}
function renderQuests(){
  renderTourMenu();
  let chap='',h='';
  QUESTS.forEach((q,i)=>{
    if(q.chap!==chap){chap=q.chap;h+=`<h3>Chapitre ${chap}</h3>`;}
    const st=i<economy.quest.i?'done':i===economy.quest.i?'cur':'lock';
    h+=`<div class="qitem ${st}"><span>${st==='done'?'✅':st==='cur'?'🎯':'🔒'}</span><div><b>${q.title}</b><small>${st==='lock'?'Termine la mission précédente pour la débloquer.':q.desc}</small></div><em>${money(q.reward)}</em></div>`;
  });
  $('questList').innerHTML=h+recordsHtml();
  refreshDispatch();
}
let dispatchSignature='';
function refreshDispatch(){
  const cards=Escouade.niveau(economy);
  const items=cards.map(o=>({...o,valeur:Math.min(o.cible,Math.max(0,Math.floor(o.actuel)||0)),fait:economy.done.includes(o.id)}));
  const signature=JSON.stringify(items);
  if(signature===dispatchSignature)return;
  dispatchSignature=signature;
  $('dispatchBoard').innerHTML='<span class="eyebrow">Objectifs de l’atelier · '+items.filter(o=>o.fait).length+' / '+items.length+'</span><div class="dispatch-grid">'+items.map(o=>`<article class="dispatch-card" data-done="${o.fait}"><b>${o.titre}</b><small>${o.valeur} / ${o.cible} · ${o.unite}</small><progress value="${o.valeur}" max="${o.cible}" aria-label="${o.titre}"></progress><em>${o.fait?'Obtenu':'+'+money(o.prime)}</em></article>`).join('')+'</div>';
}
function toggleQuests(on=$('questModal').hidden){if(dayOpen||menuOpen)return;$('questModal').hidden=!on;paused=on&&!MP.on;if(on){renderQuests();Sfx.play('click');}}
$('questBtn').onclick=()=>toggleQuests();$('questClose').onclick=()=>toggleQuests(false);
// ---------- Animations supplémentaires du joueur ----------
const extra={press:0,idle:0,act:null,actT:0};
function cheer(){playGesture('celebrate');if(player.y<=0&&!handling.driving&&!panel)player.vy=2.6;}
function press(){playGesture('lever');}
function animateExtras(dt){
  if(!spine||!arms.length)return;
  extra.press=Math.max(0,extra.press-dt);
  const engaged=actorWork();
  if(handling.driving||engaged.gesture||engaged.tool||engaged.carry){extra.act=null;extra.idle=0;return;}
  const moving=stride>.2||handling.driving||panel||player.y>0;
  extra.idle=moving?0:extra.idle+dt;
  if(extra.idle>7&&!extra.act){extra.act=['watch','stretch','scratch','look'][Math.floor(Math.random()*4)];extra.actT=0;}
  if(extra.act){extra.actT+=dt;if(moving||extra.actT>2.6){extra.act=null;extra.idle=0;}}
  const L=arms.find(a=>a.side===1),R=arms.find(a=>a.side===-1);
  const blend=(a,ax,el,w)=>{a.arm.rotation.x+=(ax-a.arm.rotation.x)*w;a.elbow.rotation.x+=(el-a.elbow.rotation.x)*w;};
  if(extra.press>0){const w=Math.sin(extra.press/.45*Math.PI);blend(R,1.25,.9,w);}
  else if(extra.act){const k=Math.max(0,Math.min(1,extra.actT*3,(2.6-extra.actT)*3));
    if(extra.act==='watch'){blend(L,1.25,2.1,k);headGroup.rotation.x+=.3*k;headGroup.rotation.y+=(.35-headGroup.rotation.y)*k;}
    else if(extra.act==='stretch'){blend(L,3.0,.15,k);blend(R,3.0,.15,k);spine.rotation.x-=.12*k;}
    else if(extra.act==='scratch'){blend(R,2.7,2.3,k);R.arm.rotation.z=-.4*k+Math.sin(extra.actT*22)*.05*k;}
    else headGroup.rotation.y=Math.sin(extra.actT*2.4)*.9*k;
  }

}
// ---------- HUD ----------
function starsHtml(r){let h='';for(let i=1;i<=5;i++)h+=`<i class="st" style="--f:${Math.round(Math.max(0,Math.min(1,r-i+1))*100)}%">★</i>`;return h;}
let hudSig='',mwState='',progressSig='';
const stageTicks=Array.from($('missionTrack').children);
function updateCockpit(put){
  const driving=handling.driving,mode=panel?'pupitre':driving?'conduite':'pied';
  if(stage.dataset.mode!==mode){
    stage.dataset.mode=mode;put('keyMove',driving?'Conduire':'Marcher');
    put('keyPace',driving?'Manœuvrer':'Courir');put('keyJump',driving?'Freiner':'Sauter');
  }
  const tour=goal?.tour && economy.tour.run,steps=tour?Tournees.steps(tour.kind,tour.variant).length:6,step=tour?tour.leg+1:goal?.step||1;
  const sig=step+'/'+steps;
  if(sig!==progressSig){
    progressSig=sig;
    stageTicks.forEach((e,i)=>{e.hidden=i>=steps;e.className=i<step-1?'past':i===step-1?'now':'';});
  }
  if(!driving)return;
  const braking=input.has('Space')||[...input.values()].includes('brake');
  const gear=braking?'F':Math.abs(handling.speed)<.035?'N':handling.speed<0?'R':'D';
  put('driveGear',gear);put('driveMotion',braking?'Freinage':runHeld?'Manœuvre':{N:'Point mort',R:'Marche arrière',D:'Marche avant'}[gear]);
  put('driveLoad',kg(cargo().mass));sty('driveSteer','left',(50-47*Math.max(-1,Math.min(1,handling.steer/(handling.spec.maxSteer||1))))+'%');
}
function refreshHud(){
  const sig=Math.round(economy.rep*20)+'';if(sig!==hudSig){hudSig=sig;$('sbRep').innerHTML=starsHtml(economy.rep)+`<b>${fmt1(economy.rep)}</b>`;}
  const put=(id,v)=>{const e=$(id);if(e.textContent!==v)e.textContent=v;};
  updateCockpit(put);put('sbDayTxt','Jour '+economy.day.n+' · '+gameClock());sty('sbDayBar','width',((economy.playTime%DAY)/DAY*100)+'%');
  put('sbCharges','−'+money(economy.rentRate+economy.powerRate(mounted()?reel.rpm:0)+economy.payroll)+'/min');
  const o=economy.currentOrder;put('sbOrder',o?o.client+' · '+o.loaded+'/'+o.qty+' · '+mmss(o.time):economy.offers.length?economy.offers.length+' offre'+(economy.offers.length>1?'s':'')+' en attente':'Aucune commande');
  $('sbOrder').classList.toggle('late',!!o&&o.time<60);
  // Jauge de la machine
  const pct=mounted()?reel.length/Reel.capacity:0,ring=$('mwRing');sty(ring,'strokeDashoffset',String(170*(1-pct)));
  put('mwPct',mounted()?reel.percent+' %':'—');put('mwRpm',Math.abs(reel.rpm).toFixed(1).replace('.',',')+' tr/min');
  const st=economy.broken?'broken':economy.repair?'repair':!mounted()?'empty':reel.moving?'run':reel.percent===100?'full':'stop';
  if(st!==mwState){mwState=st;$('mwidget').className='mwidget '+st;}
  put('mwState',st==='run'&&reel.direction>0&&economy.tour.boost>0?'Cadence +50 % · '+Math.ceil(economy.tour.boost)+' s':{broken:'⚠ En panne',repair:'🔧 Maintenance',empty:'Machine vide',run:reel.direction<0?'Déroulement':'Enroulement',full:'Bobine pleine',stop:'À l’arrêt'}[st]);
  const w=Math.round(economy.wear);sty('mwWear','width',w+'%');sty('mwWear','background',w>80?'#ff5a4e':w>55?'#ffb347':'#7fd69a');put('mwWearTxt','Usure '+w+' %');
  // Compteur de vitesse de l'engin
  const v=Math.abs(handling.speed),vmax=handling.spec?.vmax||1.4,k=Math.min(1,v/vmax);
  sty('spArc','strokeDashoffset',String(100*(1-k)));sty('spNeedle','transform',`rotate(${-90+180*k}deg)`);put('spVal',(v*3.6).toFixed(1).replace('.',','));
  sty('spArc','stroke',handling.location==='cart'&&handling.tip>.8?'#ff5a4e':'#ffc255');
}
function toggleDetails(on=$('hudDetails').hidden){$('hudDetails').hidden=!on;$('hudToggle').textContent=on?'Réduire':'Détails';$('hudToggle').setAttribute('aria-expanded',String(on));try{localStorage.setItem('ari-hud-details',on?'1':'0');}catch{}}
$('hudToggle').onclick=()=>toggleDetails();try{if(localStorage.getItem('ari-hud-details')==='1')toggleDetails(true);}catch{}
// ---------- Mise à jour visuelle par image ----------
function updateWorld(dt){
  perfTick(dt);dayLight();if(updateCabinet)updateCabinet(reel,mounted(),powerCut,performance.now());updateStock();updateTourMarker(dt);updateReceiver(dt);updateRemotes(dt);syncProps(dt);updateCourseVisuals();
  const s=1/(1+player.y*1.6);playerBlob.position.set(player.x,.007,player.z);playerBlob.scale.setScalar(s);playerBlob.material.opacity=.5*s;
  const c=handling.cart;cartBlob.position.set(c.x+Math.sin(c.yaw)*.15,.006,c.z+Math.cos(c.yaw)*.15);cartBlob.rotation.z=c.yaw;
  for(const n of Object.values(npcs))if(n.blob){n.blob.visible=n.obj.visible;n.blob.position.set(n.obj.position.x,.007+(n.obj.position.y>2?3.15:0),n.obj.position.z);}
}
// ===================== V11 : stock, guidage, événements, nuit, performances, personnalisation =====================
let shaftMatG=null,glowMatG=null,windowMats=null,powerCut=false;
// ---------- Performances : compteur d'images et mode « PC modeste » automatique ----------
let fpsAcc=0,fpsN=0,lowTimer=0,autoLowDone=false;
function perfTick(dt){
  if(!(dt>0))return;fpsAcc+=dt;fpsN++;if(fpsAcc<.5)return;
  const fps=fpsN/fpsAcc;fpsAcc=0;fpsN=0;const el=$('fps');el.hidden=!settings.showFps;if(!el.hidden)el.textContent=Math.round(fps)+' i/s';
  if(!autoLowDone&&settings.autoPerf!==false&&!document.hidden&&fps<26){lowTimer+=.5;if(lowTimer>=6){autoLowDone=true;settings.quality=.75;settings.shadows=false;settings.dust=false;applySettings();notify('⚙️ Mode « PC modeste » activé : qualité réduite pour rester fluide (☰ → Réglages).');}}else lowTimer=0;
}
// ---------- Stock de bobines pleines ----------
const STOCK={x:3.2,z:-6.45};const stockSlots=[];
function buildStock(){
  const M=(c,o={})=>new THREE.MeshStandardMaterial({color:c,roughness:o.r??.6,metalness:o.m??.2});
  const add=(geo,m,x,y,z,p=scene)=>{const me=new THREE.Mesh(geo,m);me.position.set(x,y,z);me.castShadow=me.receiveShadow=true;p.add(me);return me;};
  for(const x of [.6,5.8])add(new THREE.BoxGeometry(.1,2.2,.1),M(0x2d5d86),x,1.1,-8.3);
  add(new THREE.BoxGeometry(5.3,.1,.1),M(0xd9702c),3.2,2.15,-8.3);
  [1.2,2.2,3.2,4.2,5.2].forEach((x,i)=>{
    const g=new THREE.Group();g.position.set(x,0,-8.35);scene.add(g);
    add(new THREE.BoxGeometry(1,.14,1),M(0xb08a5a,{r:.9,m:0}),0,.07,0,g);
    add(new THREE.CylinderGeometry(.6,.6,.8,32),M(0x24282a,{r:.85,m:0}),0,.76,0,g).rotation.z=Math.PI/2;
    const cap=AmbianceAtelier.flasque(M(0xa6afb2,{m:.6}));for(const s of [-.42,.42])add(new THREE.CylinderGeometry(.63,.63,.04,32),cap,s,.76,0,g).rotation.z=Math.PI/2;
    g.userData.cap=cap;g.visible=false;stockSlots.push(g);
  });
  const c=document.createElement('canvas');c.width=512;c.height=256;const x2=c.getContext('2d');x2.strokeStyle='#81b9ff';x2.lineWidth=14;x2.setLineDash([30,18]);x2.strokeRect(10,10,492,236);x2.fillStyle='#81b9ff';x2.font='800 64px sans-serif';x2.textAlign='center';x2.fillText('STOCK',256,150);
  const mark=new THREE.Mesh(new THREE.PlaneGeometry(2.2,1.1),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(c),transparent:true,depthWrite:false}));mark.rotation.x=-Math.PI/2;mark.position.set(STOCK.x,.013,STOCK.z);scene.add(mark);
}
function updateStock(){stockSlots.forEach((g,i)=>{const it=economy.stock[i];g.visible=!!it;if(it){const col=Tycoon.grades[it.g].color;g.userData.cap.color.setHex(col===0xffffff?0xa6afb2:col);}});}
const nearStock=()=>Math.hypot(handling.cart.x-STOCK.x,handling.cart.z-STOCK.z)<1.15;
function storeReel(){
  if(!handling.driving||handling.location!=='cart'||handling.transfer||handling.rolling||reel.percent!==100||!nearStock())return false;
  const cap=economy.effect('storage');if(economy.stock.length>=cap){notify('Le stock est plein ('+cap+' bobines). Agrandis-le dans la boutique.','warn');Sfx.play('error');return true;}
  economy.stock.push({g:economy.grade,q:economy.quality});handling.location='none';reel.length=0;reel.command(0,true);reel.update();modelView?.paint(reel);economy.peak=0;economy.quality=1;
  press();Sfx.play('load');notify('📦 Bobine '+Tycoon.grades[economy.stock.at(-1).g].name+' rangée en stock ('+economy.stock.length+'/'+economy.effect('storage')+').');worldAction('reel-handling',{world:worldSnapshot()});persist();refresh();return true;
}
function takeFromStock(){
  if(!handling.driving||handling.location!=='none'||handling.rolling||!economy.stock.length||!nearStock())return false;
  const it=economy.stock.shift();economy.grade=it.g;economy.quality=it.q;reel.length=Reel.capacity;reel.command(0,true);reel.update();economy.peak=Reel.capacity;
  handling.location='cart';applyEquipment();modelView?.paint(reel);press();Sfx.play('load');notify('📦 Bobine '+Tycoon.grades[it.g].name+' sortie du stock : direction le camion !');worldAction('reel-handling',{world:worldSnapshot()});persist();refresh();return true;
}
// ---------- Guidage de la bande (mini-jeu de précision) ----------
const guide={off:0,v:0,cd:0},guideInput={l:false,r:false};
function guideTick(dt){
  guide.cd=Math.max(0,guide.cd-dt);
  if(!mounted()||!reel.moving||reel.direction<=0){guide.v*=Math.exp(-3*dt);guide.off*=Math.exp(-.8*dt);return;}
  const sp=Math.min(1,Math.abs(reel.rpm)/100);
  guide.v+=(Math.random()-.5)*dt*(1.2+6*sp);guide.v*=Math.exp(-1.2*dt);
  guide.off+=guide.v*dt*(.8+2.2*sp)-guide.off*economy.effect('guide')*dt;
  if(economy.working('operator')&&!panel)guide.off-=guide.off*1.1*dt;
  if(panel)guide.off+=((guideInput.r?1:0)-(guideInput.l?1:0))*1.1*dt;
  guide.off=Math.max(-1,Math.min(1,guide.off));
  const ex=Math.abs(guide.off)-.5;
  if(ex>0){economy.quality=Math.max(.4,economy.quality-ex*.04*dt);if(guide.cd===0){guide.cd=10;notify('⚠ Bande décentrée : la qualité baisse ! Recentre-la au pupitre (← →).','warn');tip('guide');}}
}
function refreshGuide(){
  const m=$('guideMark');if(!m)return;sty(m,'left',(50+guide.off*50)+'%');
  const bad=Math.abs(guide.off)>.5;m.classList.toggle('bad',bad);
  const t=!reel.moving?'Bande à l’arrêt':bad?'Décentrée : corrige !':'Bande centrée';if($('guideTxt').textContent!==t)$('guideTxt').textContent=t;
}
for(const [id,k] of [['guideL','l'],['guideR','r']]){const b=$(id);b.onpointerdown=e=>{e.preventDefault();guideInput[k]=true;};b.onpointerup=b.onpointerleave=b.onpointercancel=()=>{guideInput[k]=false;};}
// ---------- Événements aléatoires ----------
const ASSEMBLY={x:5.35,z:-5.3};
const evt={next:200+Math.random()*120,cur:null,t:0};
const EVENTS={
  inspect:{title:'🦺 Inspection sécurité',dur:60,text:'Dans 60 s, la machine doit être sans panne et usée à moins de 70 %.'},
  power:{title:'⚡ Coupure de courant',dur:25,text:'Plus d’électricité : machines et lignes à l’arrêt.'},
  vip:{title:'⭐ Visite d’un client VIP',dur:180,text:'Toute commande livrée pendant la visite rapporte 50 % de prime en plus.'},
  fire:{title:'🔥 Exercice incendie',dur:45,text:'Lâche tout et rejoins à pied le point de rassemblement.'},
  supplier:{title:'🚚 Fournisseur en retard',dur:8,text:'La livraison de bobine vide en cours prend 30 s de plus.'}
};
function startEvent(id){
  const e=EVENTS[id];evt.cur={id,...e};evt.t=e.dur;Sfx.play(id==='fire'?'siren':id==='power'?'power':'sms');notify(e.title+' : '+e.text,'warn');
  if(id==='power'){powerCut=true;if(reel.moving){reel.command(0);modelView?.indicate(0);}}
  if(id==='supplier'&&economy.order&&economy.order.eta>0)economy.order.eta+=30;
  economy.log(e.title+'.');tip('events');
}
function endEvent(){
  const c=evt.cur;evt.cur=null;
  if(c.id==='power'){powerCut=false;notify('⚡ Le courant est revenu.');Sfx.play('repair');}
  if(c.id==='inspect'){if(!economy.broken&&economy.wear<70){economy.credit(300);economy.addRep(.2);floatGain(300);notify('✅ Inspection réussie : +300 € et réputation en hausse.','goal');cheer();}else{const f=economy.spend(250,'repairs');economy.addRep(-.2);notify('❌ Inspection ratée : amende de '+money(f)+'.','warn');}}
  if(c.id==='fire'){const ok=!handling.driving&&Math.hypot(player.x-ASSEMBLY.x,player.z-ASSEMBLY.z)<1.3;if(ok){economy.credit(250);economy.addRep(.1);floatGain(250);notify('✅ Évacuation réussie : +250 €.','goal');cheer();}else{economy.addRep(-.1);notify('❌ Tu n’as pas rejoint le point de rassemblement à temps.','warn');}}
  if(c.id==='vip')notify('⭐ Fin de la visite VIP.');
  persist();
}
function eventTick(dt){
  if(economy.boost.coffee>0){economy.boost.coffee=Math.max(0,economy.boost.coffee-dt);if(economy.boost.coffee===0)notify('☕ L’effet du café est terminé.');}
  if(evt.cur){evt.t-=dt;if(evt.cur.id==='fire'&&!handling.driving&&Math.hypot(player.x-ASSEMBLY.x,player.z-ASSEMBLY.z)<1.3){endEvent();return;}if(evt.t<=0)endEvent();return;}
  if(economy.playTime<120)return;
  evt.next-=dt;if(evt.next>0)return;evt.next=180+Math.random()*180;
  const pool=['inspect','power','vip','fire'];if(economy.order&&economy.order.eta>0)pool.push('supplier');
  startEvent(pool[Math.floor(Math.random()*pool.length)]);
}
function vipBonus(sale){if(evt.cur?.id==='vip'&&sale?.done){const b=Math.round(sale.bonus*.5);economy.credit(b);floatGain(b);notify('⭐ Le client VIP est impressionné : +'+money(b)+' !','goal');}}
function refreshEvent(){
  const b=$('evBanner');b.hidden=!evt.cur;if(!evt.cur)return;
  const t=evt.cur.title+' · '+Math.ceil(evt.t)+' s';if($('evTitle').textContent!==t)$('evTitle').textContent=t;if($('evText').textContent!==evt.cur.text)$('evText').textContent=evt.cur.text;
}
// ---------- Nuit et fenêtres ----------
function nightLight(f){
  if(!windowMats){windowMats=[];scene.traverse(o=>{if(o.isMesh&&o.material?.isMeshBasicMaterial&&o.material.userData.verriere&&!windowMats.includes(o.material))windowMats.push(o.material);});}
  const night=Math.max(0,(f-.86)/.14);
  AmbianceAtelier.eclairage(scene,f,night,powerCut,settings.quality>=1);
  renderer.toneMappingExposure=.94-.17*night-(powerCut?.12:0);
  hemi.color.copy(DL.zenith).lerp(DL.moon,night);
  sun.color.lerp(DL.moon,night*.78);
  const sky=DL.sky.copy(DL.s0).lerp(DL.s1,Math.min(1,f*2)).lerp(DL.s2,Math.max(0,(f-.62)/.24)).lerp(DL.s3,night);
  for(const m of windowMats)m.color.copy(sky);
  for(const light of workLights)light.intensity=powerCut?0:.48+.35*night;
  const dim=powerCut?.3:1;
  sun.intensity*=(1-.7*night)*dim;hemi.intensity*=(1-.45*night)*(powerCut?.45:1);
  if(glowMatG)glowMatG.opacity=powerCut?.008:.16+.30*night;if(shaftMatG)shaftMatG.opacity=powerCut?0:.009+.017*night;
}
// ---------- Personnalisation et records ----------
function recordCourse(t,hits){economy.records.push({t:Math.round(t*10)/10,hits,day:economy.day.n});economy.records.sort((a,b)=>(a.hits-b.hits)||(a.t-b.t));economy.records=economy.records.slice(0,5);}
function recordsHtml(){
  if(!economy.records.length)return '<h3>Records du parcours</h3><p class="meta">Aucun record pour l’instant.</p>';
  return '<h3>Records du parcours</h3>'+economy.records.map((r,i)=>`<div class="qitem"><span>${['🥇','🥈','🥉','4.','5.'][i]}</span><div><b>${fmt1(r.t)} s</b><small>${r.hits} plot(s) renversé(s) · jour ${r.day}</small></div><em>${settings.name||'Opérateur'}</em></div>`).join('');
}
// ---------- Sons d'ambiance ----------
let clankT=5,beepT=0;
function soundTick(dt){
  clankT-=dt;if(clankT<=0){clankT=4+Math.random()*7;if(settings.ambient!==false)Sfx.play('clank');}
  beepT-=dt;if(handling.speed<-.05&&(handling.driving||handling.autopilot)&&beepT<=0){beepT=.6;Sfx.play('beep');}
}
// ===================== Multijoueur : usine commune, l'hôte fait autorité =====================
// Principe : UN seul navigateur (l'hôte) simule l'usine ET l'économie. Les invités n'appliquent jamais
// leurs actions localement : ils les envoient à l'hôte (« act »), qui les exécute avec le même code,
// puis diffuse l'état complet (monde ~8 fois/s, économie 2 fois/s). Plus de conflits ni de doubles débits.
const MP={on:false,room:'ARI',id:Math.random().toString(36).slice(2,10),es:null,players:new Map(),sendT:0,lastSent:'',lastBeat:0,
  soloBackup:null,host:null,worldVersion:0,worldSeq:0,storage:null,worldTimer:0,ecoTimer:0,worldReady:false,remoteAction:false,driverId:null,
  remoteRpm:0,remoteClock:1,rGuide:null,lastGuide:'',noMirror:false,sentTools:new Set()};
const coopClone=x=>JSON.parse(JSON.stringify(x));
function mpIsHost(){return MP.on&&MP.host===MP.id;}
function mpGuest(){return MP.on&&!mpIsHost();}
// Un invité transmet son action à l'hôte au lieu de l'appliquer. Renvoie true si l'action a été transmise.
function guestAct(kind,args=[]){
  if(!MP.on||mpIsHost()||MP.remoteAction)return false;
  if(!MP.worldReady){notify('Synchronisation en cours… réessaie dans un instant.','warn');return true;}
  mpPost({t:'act',kind,args});return true;
}
function worldAction(){} // ancien relais, remplacé par l'état diffusé par l'hôte
function coopFlush(){}
function applyWheelState(h){
  if(Number.isFinite(h.steer))handling.steer=Math.max(-handling.spec.maxSteer,Math.min(handling.spec.maxSteer,h.steer));
  if(Number.isFinite(h.wheelPhase))handling.wheelPhase=h.wheelPhase;
}
function worldSnapshot(){
  return {
    reel:{length:reel.length,galets:reel.galets.snapshot(),angle:reel.angle,rpm:reel.rpm,clock:productionClock(),direction:reel.direction,manualRpm:reel.manualRpm},
    handling:{cart:{...handling.cart},location:handling.location,ground:handling.ground?{...handling.ground}:null,
      transfer:handling.transfer?{...handling.transfer}:null,speed:handling.speed,turnRate:handling.turnRate,steer:handling.steer,wheelPhase:handling.wheelPhase,
      autopilot:!!handling.autopilot,driverId:MP.driverId||null},
    props:props.map(PhysiqueAtelier.pack),
    machine:{powerCut,activeRequest,holdTime,noticeTime,timeToRequest,completed,guide:{off:guide.off,v:guide.v,cd:guide.cd},event:{next:evt.next,cur:evt.cur,t:evt.t}},
    at:Date.now()
  };
}
// Applique l'économie de l'hôte : reconstruite et validée par Economy.restore (aucun champ oublié).
let ecoSig='';
function ecoApply(data){
  if(!data||typeof data!=='object')return;
  const prev=ecoSig,fresh=new Tycoon.Economy();fresh.restore(data);Object.assign(economy,fresh);
  ecoSig=JSON.stringify([economy.motor,economy.vehicle,economy.grade,economy.style,economy.levels]);
  if(reel.manualRpm!==null)reel.manualRpm=Math.min(reel.manualRpm,economy.maxRpm);
  if(ecoSig!==prev){applyEquipment();if(prev&&JSON.stringify(economy.style)!==JSON.stringify(JSON.parse(prev)[3]))applyPlayerLook();}
  phoneSig='';renderMp();if(shopOpen)updateShop();
  refresh(); // affichage à jour même si l'onglet de l'invité est ralenti par le navigateur
}
function worldApply(w){
  if(!w||typeof w!=='object'||!w.reel||!w.handling)return;
  const r=w.reel,h=w.handling;
  if(Number.isFinite(r.length)&&r.length>=0&&r.length<=Reel.capacity){
    const oldLen=reel.length;
    reel.length=r.length;
    if(Number.isFinite(r.rpm)&&Math.abs(r.rpm)<=150)reel.rpm=r.rpm;
    if([-1,0,1].includes(r.direction))reel.direction=r.direction;
    reel.manualRpm=r.manualRpm===null?null:Number.isFinite(r.manualRpm)?r.manualRpm:reel.manualRpm;
    reel.update();reel.galets.restore(r.galets,reel.route);
    MP.remoteRpm=reel.rpm;MP.remoteClock=Number.isFinite(r.clock)?Math.max(1,Math.min(8,r.clock)):1;
    rotationReseau.accept(Number.isFinite(r.angle)?r.angle:reel.angle,MP.remoteRpm,MP.remoteClock,performance.now(),h.location==='machine'&&!h.transfer);
    if(Math.abs(oldLen-reel.length)>1e-6)modelView?.paint(reel);
    modelView?.indicate(reel.direction);
  }
  MP.driverId=h.driverId||null;
  const iDrive=MP.driverId===MP.id;
  // Prise de l'engin en attente de confirmation par l'hôte : on ne l'annule pas tant que l'engin est libre.
  const claiming=handling.driving&&!MP.driverId&&Date.now()-(MP.claimAt||0)<2500;
  // Le conducteur garde la main sur la position de l'engin (prédiction locale) ; tout le reste vient de l'hôte.
  if(!iDrive&&!claiming){
    if(h.cart&&[h.cart.x,h.cart.z,h.cart.yaw].every(Number.isFinite))Object.assign(handling.cart,h.cart);
    if(Number.isFinite(h.speed))handling.speed=h.speed;if(Number.isFinite(h.turnRate))handling.turnRate=h.turnRate;
    applyWheelState(h);
    if(handling.driving){
      handling.driving=false;
      const who=MP.players.get(MP.driverId)?.name;
      notify(MP.driverId?(who||'Un autre joueur')+' conduit déjà l’engin.':'L’hôte n’a pas confirmé : reprends le timon (F).','warn');
    }
  }
  if(['none','machine','cart','ground'].includes(h.location))handling.location=h.location;
  handling.ground=h.ground&&[h.ground.x,h.ground.z,h.ground.yaw].every(Number.isFinite)?{...h.ground}:null;
  handling.transfer=h.transfer&&['cart','ground','machine'].includes(h.transfer.to)&&['cart','ground','machine'].includes(h.transfer.from)?{...h.transfer}:null;
  handling.autopilot=!!h.autopilot;
  if(Array.isArray(w.props))w.props.slice(0,props.length).forEach((o,i)=>PhysiqueAtelier.restore(props[i],o));
  if(w.machine){const m=w.machine;
    powerCut=!!m.powerCut;activeRequest=m.activeRequest||null;
    if(m.guide)for(const k of ['off','v','cd'])if(Number.isFinite(m.guide[k]))guide[k]=m.guide[k];
    if(m.event){evt.cur=m.event.cur||null;if(Number.isFinite(m.event.next))evt.next=m.event.next;if(Number.isFinite(m.event.t))evt.t=m.event.t;}
    if(Number.isFinite(m.holdTime))holdTime=m.holdTime;if(Number.isFinite(m.noticeTime))noticeTime=m.noticeTime;
    if(Number.isFinite(m.timeToRequest))timeToRequest=m.timeToRequest;if(Number.isFinite(m.completed))completed=m.completed;
  }
}
function worldSend(withEco){if(mpIsHost()&&MP.worldReady)mpPost({t:'world',seq:++MP.worldSeq,world:worldSnapshot(),eco:withEco?economy:undefined});}
// L'hôte exécute l'action d'un invité comme si elle venait de lui.
function asDriver(fn){const d=handling.driving;handling.driving=true;try{fn();}finally{handling.driving=d;}}
function hostAct(m){
  if(!mpIsHost()||!m||typeof m.kind!=='string')return;
  const a=Array.isArray(m.args)?m.args:[];
  MP.remoteAction=true;
  try{
    switch(m.kind){
      case 'workshop':workAction(...a);break;
      case 'tour':applyTour(a,m.from);break;
      case 'drive':{const h=a[0]||{};
        if(MP.driverId&&MP.driverId!==m.from)break; // un seul conducteur à la fois
        MP.driverId=h.driving?m.from:null;MP.driverSeen=Date.now();
        if(h.cart&&[h.cart.x,h.cart.z,h.cart.yaw].every(Number.isFinite))Object.assign(handling.cart,h.cart);
        handling.speed=Number.isFinite(h.speed)?h.speed:0;handling.turnRate=Number.isFinite(h.turnRate)?h.turnRate:0;applyWheelState(h);
        if(h.driving&&handling.autopilot)endAuto();
        break;}
      case 'command':command(a[0]);break;
      case 'manual':manual(Number(a[0]));break;
      case 'rpmAuto':reel.manualRpm=null;break;
      case 'handle':if(MP.driverId===m.from)asDriver(()=>handleAction(a[0]));break;
      case 'ship':if(MP.driverId===m.from)asDriver(()=>ship());break;
      case 'buy':if(lists[a[0]])buy(a[0],Number(a[1]));break;
      case 'lineGrade':{const l=economy.lines[Number(a[0])];if(l){l.grade=(l.grade+Math.sign(Number(a[1]))+Tycoon.grades.length)%Tycoon.grades.length;}break;}
      case 'phone':if(['accept','refuse','buy'].includes(a[0]))phoneAction(a[0],Number(a[1]));break;
      case 'repair':$('repairBtn').onclick();break;
      case 'kit':useRepairKit();break;
      case 'ack':if(activeRequest?.inspection&&!reel.moving)resolveRequest();break;
      case 'guide':MP.rGuide={l:!!a[0],r:!!a[1],at:Date.now()};break;
      case 'damage':if(Number.isFinite(a[0]))damage(Math.min(.3,a[0]),String(a[1]||''));break;
      case 'course':recordCourse(Number(a[0]),Number(a[1]));questEvent('course',{t:Number(a[0]),hits:Number(a[1])});break;
      case 'tool':{const i=Number(a[0]);if(TOOLS[i]&&!(economy.quest.mask&(1<<i))){economy.quest.mask|=(1<<i);questEvent('collect');}break;}
      case 'quest':if(typeof a[0]==='string')questEvent(a[0],a[1]||{});break;
    }
  }catch(e){console.warn('Action multijoueur ignorée',m.kind,e);}
  finally{MP.remoteAction=false;}
  worldSend(true);
}
const mpStatus=t=>{const e=$('mpStatus');if(e)e.textContent=t;};
async function mpConnect(){
  const room=Escouade.salle($('mpRoom').value);
  if(!room){mpStatus('Entre un code de salon valide ou génère un nouveau code.');$('mpRoom').focus();return;}
  if(MP.on||mpJoining)return;
  if(!location.protocol.startsWith('http')){mpStatus('Pour jouer à plusieurs, lance le serveur (node multijoueur/serveur.js) puis ouvre le jeu par l’adresse qu’il affiche (http://…).');Sfx.play('error');return;}
  mpJoining=true;renderMp();mpStatus('Connexion au serveur…');
  try{const r=await fetch('/mp/ping',{cache:'no-store',signal:AbortSignal.timeout(20000)});if(!r.ok)throw 0;}catch{mpStatus('Serveur injoignable. Attends quelques secondes et réessaie.');Sfx.play('error');return;}finally{mpJoining=false;renderMp();}
  // La partie SOLO est mise de côté : l'usine commune ne l'écrase jamais.
  if(MP.on)mpDisconnect(true);
  const soloSnapshot=coopClone(snapshot());
  if(!Tycoon.save(soloSnapshot)){mpStatus('⚠ Sauvegarde solo indisponible : vérifie que le stockage du navigateur est autorisé.');return;}
  MP.soloBackup=soloSnapshot;roleRoster.clear();lastTeamDay=null;rolePending=false;
  MP.room=room;settings.mpRoom=room;invitationSalle='';mpRoomDraft=null;$('mpRoom').value=room;
  const nm=$('mpName').value.trim().slice(0,18);if(nm)settings.name=nm;applySettings();
  rotationReseau.reset();
  Object.assign(MP,{on:true,lastSent:'',worldSeq:0,worldVersion:0,storage:null,host:null,remoteRpm:0,remoteClock:1,worldReady:false,driverId:null,rGuide:null,sentTools:new Set()});
  handling.driving=false;handling.autopilot=false;paused=false;
  MP.es=new EventSource(`/mp/events?room=${encodeURIComponent(MP.room)}&id=${MP.id}&name=${encodeURIComponent(settings.name||'Opérateur')}`);
  MP.es.onmessage=e=>{try{mpOnMessage(JSON.parse(e.data));}catch(err){console.warn(err);}};
  MP.es.onerror=()=>{renderMp();mpStatus('Connexion perdue… nouvelle tentative automatique.');};
  MP.es.onopen=()=>{renderMp();mpStatus('Connecté à la salle « '+MP.room+' ».');notify('🌐 Connecté à la salle « '+MP.room+' » : tes amis peuvent te rejoindre.');Sfx.play('arrive');MP.lastSent='';};
  $('chat').hidden=false;renderMp();
}
function mpDisconnect(silent){
  if(MP.es){MP.es.close();MP.es=null;}const was=MP.on;MP.on=false;roleRoster.clear();lastTeamDay=null;rolePending=false;paused=menuOpen||!$('questModal').hidden;
  for(const id of teamSignals.keys())removeSignal(id);lastSignal=-Infinity;
  for(const p of MP.players.values())removeRemote(p);MP.players.clear();$('chat').hidden=true;
  if(was&&MP.soloBackup){
    const solo=MP.soloBackup,fresh=new Tycoon.Economy();fresh.restore(solo.economy);Object.assign(economy,fresh);
    reel.length=solo.length;reel.manualRpm=solo.manualRpm;reel.rpm=0;reel.direction=0;
    if(solo.player)Object.assign(player,solo.player);
    handling.driving=false;handling.autopilot=false;handling.transfer=null;handling.speed=0;handling.turnRate=0;
    if(solo.cart)Object.assign(handling.cart,coopClone(solo.cart));
    if(solo.location)handling.location=solo.location;handling.ground=solo.ground?coopClone(solo.ground):null;
    handling.setVehicle(Tycoon.vehicles[economy.vehicle],economy.vehicle);
    reel.update();reel.galets.restore(solo.galets,mounted()?reel.route:null);
    if(Array.isArray(solo.props))solo.props.forEach((s,i)=>{if(props[i])PhysiqueAtelier.restore(props[i],s);});
    modelView?.paint(reel);applyEquipment();applyPlayerLook();MP.soloBackup=null;
    Tycoon.save(coopClone(solo));refresh();
  }
  rotationReseau.reset();
  Object.assign(MP,{host:null,driverId:null,remoteRpm:0,remoteClock:1,worldReady:false,rGuide:null});
  mpVisualStatus();
  if(!silent&&was){mpStatus('Hors ligne : ta partie solo est restaurée.');notify('🌐 Partie solo restaurée.');}renderMp();
}
function mpPost(msg){if(!MP.on)return;const body=JSON.stringify(msg);fetch(`/mp/send?room=${encodeURIComponent(MP.room)}&id=${MP.id}`,{method:'POST',headers:{'Content-Type':'application/json'},body,keepalive:body.length<60000}).catch(()=>{});}
function mpSendState(force){
  const work=actorWork();
  const s={t:'s',name:settings.name||'Opérateur',x:+player.x.toFixed(2),z:+player.z.toFixed(2),y:+player.y.toFixed(2),yaw:+player.yaw.toFixed(2),
    grounded:feetDown(),push:Math.round(pushEffort*10)/10,drv:handling.driving?1:0,veh:economy.vehicle,reverse:handling.driving&&handling.speed<-.08,steer:handling.driving?+handling.steer.toFixed(2):0,
    panel,gesture:work.gesture,poseT:+work.gestureT.toFixed(2),tool:work.tool,sample:work.carry,look:playerLook(),ko:ko.t>0?1:0,cr:ko.carriedBy?1:0,ca:carrying?1:0};
  const k=JSON.stringify(s);if(!force&&k===MP.lastSent)return;MP.lastSent=k;mpPost(s);
}
// Conducteur fantôme (joueur parti, page rechargée, hôte remplacé) : l'engin est libéré.
function releaseGhostDriver(){
  const d=MP.driverId;if(!d)return;
  const gone=d===MP.id?!handling.driving:(!MP.players.has(d)||Date.now()-(MP.driverSeen||0)>3000);
  if(gone){MP.driverId=null;handling.speed=0;handling.turnRate=0;worldSend(false);}
}
function becomeHost(fresh){
  MP.worldReady=true;MP.driverId=handling.driving?MP.id:!fresh&&MP.players.has(MP.driverId)?MP.driverId:null;MP.driverSeen=Date.now();
  if(fresh){
    // Salle neuve : l'usine commune démarre à zéro (la partie solo n'y fuit pas).
    Object.assign(economy,new Tycoon.Economy());
    reel.length=0;reel.rpm=0;reel.direction=0;reel.manualRpm=null;reel.update();
    Object.assign(handling.cart,{x:4.55,z:-4.3,yaw:Math.PI});
    Object.assign(handling,{location:'machine',ground:null,transfer:null,driving:false,autopilot:false,speed:0,turnRate:0});
    propHomes.forEach((state,i)=>PhysiqueAtelier.restore(props[i],state));
    reel.galets.restore([[0,0],[0,0]],reel.route);
    MP.driverId=null;modelView?.paint(reel);applyEquipment();applyPlayerLook();
  }
  worldSend(true);
}
function mpOnMessage(m){
  if(m.t==='storage'){MP.storage=m.ok;persist();return;}
  if(m.t==='host'){
    const was=mpIsHost();
    if(MP.host!==m.id){rotationReseau.reset();MP.remoteRpm=0;MP.remoteClock=1;MP.worldVersion=0;}
    MP.host=m.id;MP.storage=m.storage??null;
    if(mpIsHost()&&(!was||m.resume)){
      if(m.resume){ecoApply(m.resume.eco);worldApply(m.resume.world);MP.worldVersion=m.resume.v||0;}
      becomeHost(!m.hasWorld);
      if(m.resume?.restored)notify('Usine retrouvée ! La salle reprend votre dernière partie.','goal');
      else if(m.hasWorld)notify('Tu es maintenant l’hôte de l’usine commune.');
    }else if(!mpIsHost())MP.worldReady=!!m.hasWorld;
    renderMp();return;
  }
  if(m.t==='world'){
    if(mpIsHost()||!m.world)return;
    const version=Number.isSafeInteger(m.v)?m.v:null;
    if(version!==null&&version<=MP.worldVersion&&rotationReseau.packet){
      if(version===MP.worldVersion&&m.eco)ecoApply(m.eco);
      return;
    }
    MP.worldReady=true;if(version!==null)MP.worldVersion=version;
    if(m.eco)ecoApply(m.eco);
    worldApply(m.world);
    return;
  }
  if(m.t==='act'){hostAct(m);return;}
  if(m.t==='hit'||m.t==='carry'||m.t==='throw'){friendMsg(m);return;}
  if(m.t==='fx'){friendFx(m);return;}
  if(m.t==='note'){if(!mpIsHost()){MP.noMirror=true;notify(m.msg,m.kind||'');MP.noMirror=false;if(m.kind==='goal')confetti(30);}return;}
  if(m.t==='day'){if(!mpIsHost()&&m.sum)receiveTeamDay(m.sum);return;}
  if(m.t==='roles'){readRoles(m.players);return;}
  if(m.t==='full'){mpStatus('La salle est pleine (8 joueurs maximum).');mpDisconnect(true);return;}
  if(m.t==='join'){chatLine('🌐',m.name+' a rejoint l’usine.');Sfx.play('sms');MP.lastSent='';if(mpIsHost())worldSend(true);return;}
  if(m.t==='leave'){if(mpIsHost()&&m.from&&sampleOwner()===m.from){Tournees.leave(economy.tour,m.from);worldSend(true);}
    const p=MP.players.get(m.from);if(p){removeRemote(p);MP.players.delete(m.from);}if(MP.driverId===m.from){MP.driverId=null;handling.speed=0;handling.turnRate=0;if(mpIsHost())worldSend(false);}chatLine('🌐',(m.name||'Un joueur')+' est parti.');renderMp();return;}
  const p=MP.players.get(m.from);
  if(m.t==='s'){if(!p)MP.players.set(m.from,makeRemote(m.from,m));else applyRemoteState(p,m);renderMp();return;}
  if(!p)return;
  if(m.t==='c'){chatLine(p.name,m.text);Sfx.play('sms');bubble(p,m.text);}
  if(m.t==='e'&&m.e==='ici'){placeSignal(p.id,p.name,m.x,m.z);bubble(p,'Ici !');return;}
  if(m.t==='e'){p.cheer=1.6;bubble(p,{wave:'👋',party:'🎉',thumb:'👍',help:'🆘'}[m.e]||'👋');}
}
// ---- Joueurs distants : vrai personnage, nom, engin, animation ----
function nameSprite(text,bg='rgba(13,26,31,.85)'){
  const c=document.createElement('canvas');c.width=256;c.height=64;const g=c.getContext('2d');g.font='700 30px system-ui,sans-serif';
  const w=Math.min(250,g.measureText(text).width+28);g.fillStyle=bg;g.beginPath();g.roundRect?.(128-w/2,8,w,46,14);g.fill();g.fillStyle='#fff';g.textAlign='center';g.fillText(text,128,42);
  const t=new THREE.CanvasTexture(c);t.encoding=THREE.sRGBEncoding;const s=new THREE.Sprite(new THREE.SpriteMaterial({map:t,depthTest:false,transparent:true}));s.scale.set(1.1,.275,1);s.renderOrder=10;return s;
}
function makeRemote(id,s){
  const p={id,name:s.name,lookSig:'',obj:null,rig:null,pos:{x:s.x,z:s.z,y:s.y||0,yaw:s.yaw},target:s,phase:0,amp:0,cheer:0,bubble:null,bubbleT:0,blob:blobTex?blob(.9,.9,.45):null};
  applyRemoteState(p,s);return p;
}
function applyRemoteState(p,s){
  if(p.target&&p.receivedAt){const dt=Math.max(.06,tourTime()-p.receivedAt);
    p.contactVx=Math.max(-4,Math.min(4,(s.x-p.target.x)/dt));p.contactVz=Math.max(-4,Math.min(4,(s.z-p.target.z)/dt));}
  p.target=s;p.receivedAt=tourTime();p.name=s.name||p.name;if(!scene||!renderer)return;const sig=JSON.stringify(s.look||{});
  if(sig!==p.lookSig){if(p.obj){scene.remove(p.obj);disposeObj(p.obj);}p.lookSig=sig;p.obj=Humain.build(s.look||{});scene.add(p.obj);p.rig=AnimationAtelier.rig(p.obj);p.label=nameSprite(p.name);p.label.position.y=2.15;p.obj.add(p.label);}
}
// Libère la mémoire graphique d'un objet retiré (les textures partagées des maillages sont conservées).
function disposeObj(o){o?.traverse?.(n=>{n.skeleton?.dispose();if(!n.isSprite)n.geometry?.dispose?.();const ms=Array.isArray(n.material)?n.material:n.material?[n.material]:[];for(const m of ms){if(n.isSprite)m.map?.dispose();m.dispose();}});}
function removeRemote(p){for(const o of [p.obj,p.blob])if(o){scene.remove(o);disposeObj(o);}}
function bubble(p,text){if(!p.obj)return;if(p.bubble){p.obj.remove(p.bubble);disposeObj(p.bubble);}p.bubble=nameSprite(String(text).slice(0,40),'rgba(255,194,85,.95)');p.bubble.material.map.needsUpdate=true;p.bubble.position.y=2.5;p.bubble.scale.set(1.6,.4,1);p.obj.add(p.bubble);p.bubbleT=5;}
function updateRemotes(dt){
  for(const p of MP.players.values()){
    if(!p.obj)continue;
    const s=p.target,k=1-Math.exp(-12*dt),ox=p.pos.x,oz=p.pos.z,oy=p.pos.y;
    const driving=!handling.driving&&!s.ko&&!s.cr&&MP.driverId===p.id;
    if(driving)Object.assign(p.pos,handling.handle(),{y:0});
    else{
      p.pos.x+=(s.x-ox)*k;p.pos.z+=(s.z-oz)*k;p.pos.y+=((s.y||0)-oy)*k;
      p.pos.yaw+=Math.atan2(Math.sin(s.yaw-p.pos.yaw),Math.cos(s.yaw-p.pos.yaw))*k;
    }
    const travel=driving?Math.abs(handling.speed)*dt:Math.hypot(p.pos.x-ox,p.pos.z-oz);
    const v=dt>0?travel/dt:0,run=driving?0:Math.min(1,Math.max(0,(v-2.15)/1.45));
    p.phase+=travel*2*Math.PI/AnimationAtelier.cycle(run);p.amp=ease(p.amp,Math.min(1,v/1.35),12,dt);
    const t=performance.now()/1000,g=s.gesture,d=Object.hasOwn(gestureTime,g)?gestureTime[g]:0;
    const progress=d?Math.min(1,(Number(s.poseT)||0)+(t-p.receivedAt)/d):1;
    p.cheer=Math.max(0,p.cheer-dt);
    AnimationAtelier.pose(p.rig,{...p.pos,time:t,phase:p.phase,move:p.amp,run,air:typeof s.grounded==='boolean'?!s.grounded:p.pos.y>.04,push:Math.max(0,Math.min(1,Number(s.push)||0)),vy:dt?(p.pos.y-oy)/dt:0,
      ...(driving?handling.driverPose():null),
      panel:s.panel,carry:s.sample,tool:s.tool,gesture:p.cheer?'celebrate':progress<1?g:'',
      gestureT:p.cheer?1-p.cheer/1.6:progress},dt);
    friendPose(p.obj,!!s.ko,!!s.cr,p.pos.yaw,t);
    p.punchT=Math.max(0,(p.punchT||0)-dt);p.throwT=Math.max(0,(p.throwT||0)-dt);p.hitT=Math.max(0,(p.hitT||0)-dt);
    if(!driving)for(const {arm,elbow,side} of p.rig.arms){
      if(p.punchT>0&&side<0){arm.rotation.x=1.6;elbow.rotation.x=.05;}
      else if(p.throwT>0||s.ca){arm.rotation.x=s.ca?2.7:2.3;elbow.rotation.x=s.ca?.5:.15;}
    }
    if(!driving&&p.hitT)p.rig.spine.rotation.x+=.22*Math.sin(p.hitT*20);
    if(p.bubble){p.bubbleT-=dt;if(p.bubbleT<=0){p.obj.remove(p.bubble);disposeObj(p.bubble);p.bubble=null;}}
    if(p.blob)p.blob.position.set(p.pos.x,.007,p.pos.z);
  }
}

// ===================== Tapis glissant, coups, KO, porter et jeter =====================
// Le tapis d'alimentation (bande au sol) : on peut marcher dessus, il glisse, et il avance avec la bande.
const BELT={l:-.45,r:.45,t:-8,b:-3.04};
const onBelt=()=>player.x>BELT.l&&player.x<BELT.r&&player.z>BELT.t&&player.z<BELT.b&&player.y<=.02&&!handling.driving;
let slideClock=0;
function beltSpeed(){
  // Vitesse linéaire réelle de la bande (m/s) : ω × rayon de la bobine, dans le sens de l'enroulement.
  if(!mounted()||!reel.moving)return 0;
  const v=Math.abs(reel.rpm)*2*Math.PI*(reel.radius||.21)/60;
  return Math.min(4,v*productionClock())*Math.sign(reel.rpm||reel.direction);
}
function beltTick(dt){
  if(!onBelt())return;
  const v=beltSpeed();
  if(v){const z=player.z+v*dt;if(z<BELT.b-.05||v<0)moveFoot(0,Math.max(BELT.t+.05,Math.min(BELT.b-.05,z))-player.z);}
  // Bruit de glissade quand on bouge sur le tapis.
  slideClock-=dt;const moving=Math.hypot(footVelocity.x,footVelocity.z)>.3||Math.abs(v)>.15;
  if(moving&&slideClock<=0){slideClock=.28;Sfx.play('slide');}
}
// ---- KO, coups, portage ----
const ko={t:0,carriedBy:null,by:null};let carrying=null,punchCd=0,carryAt=0;
const KO_TIME=5;
function forwardOf(yaw){return {x:-Math.sin(yaw),z:-Math.cos(yaw)};}
function nearestFriend(maxD=1.35,front=true){
  let best=null,bd=maxD;const f=forwardOf(player.yaw);
  for(const p of MP.players.values()){
    if(!p.obj)continue;const dx=p.pos.x-player.x,dz=p.pos.z-player.z,d=Math.hypot(dx,dz);
    if(d>bd)continue;if(front&&d>.25&&(dx*f.x+dz*f.z)/d<.35)continue;best=p;bd=d;
  }
  return best;
}
// Touche X : frapper, prendre un joueur KO sur les épaules, ou le jeter.
function friendAction(){
  if(!MP.on){notify('Frapper et porter : uniquement en multijoueur, avec tes amis.');return;}
  if(ko.t>0||ko.carriedBy||handling.driving||panel||help||shopOpen||Date.now()<punchCd)return;
  punchCd=Date.now()+550;
  if(carrying){
    const f=forwardOf(player.yaw);
    mpPost({t:'throw',to:carrying,vx:f.x*5.5,vz:f.z*5.5,vy:4.6});mpPost({t:'fx',k:'throw',to:carrying});anim.throwT=.4;
    const p=MP.players.get(carrying);carrying=null;extra.press=.45;Sfx.play('jump');
    notify('🤾 Tu as jeté '+(p?.name||'ton ami')+' !');return;
  }
  const near=nearestFriend(1.4,false);
  if(near&&near.target.ko&&!near.target.cr){carrying=near.id;carryAt=Date.now();mpPost({t:'carry',to:near.id});mpPost({t:'fx',k:'carry',to:near.id});Sfx.play('load');notify('💪 Tu portes '+near.name+'. X pour le jeter.');return;}
  extra.press=.45;anim.punch=.35;
  const p=nearestFriend(1.35,true);
  mpPost({t:'fx',k:p&&!p.target.ko?'hit':'swing',to:p&&!p.target.ko?p.id:''});
  if(p&&!p.target.ko){const f=forwardOf(player.yaw);mpPost({t:'hit',to:p.id,dx:f.x,dz:f.z});dust(p.pos.x,p.pos.z,6,.9);Sfx.play('punch');shake=Math.max(shake,.25);notify('👊 '+p.name+' est KO !');}
  else Sfx.play('swing');
}
// Geste d'un autre joueur, vu par toute la salle (animation, son selon la distance, poussière, annonce).
function friendFx(m){
  const a=MP.players.get(m.from);if(!a)return;
  const victim=m.to===MP.id?null:MP.players.get(m.to),vName=m.to===MP.id?'toi':victim?.name||'un joueur';
  const near=Math.hypot(a.pos.x-player.x,a.pos.z-player.z)<12;
  if(m.k==='hit'||m.k==='swing'){a.punchT=.35;if(near)Sfx.play(m.k==='hit'?'punch':'swing');}
  if(m.k==='hit'){
    if(victim){dust(victim.pos.x,victim.pos.z,6,.9);victim.hitT=.3;}
    if(m.to!==MP.id)chatLine('👊',a.name+' a mis '+vName+' KO !');
  }
  if(m.k==='carry'){if(near)Sfx.play('load');chatLine('💪',a.name+' porte '+vName+' sur ses épaules.');}
  if(m.k==='throw'){a.throwT=.4;if(near)Sfx.play('jump');chatLine('🤾',a.name+' a jeté '+vName+' !');}
}
function friendMsg(m){
  const who=MP.players.get(m.from)?.name||'Un joueur';
  if(m.t==='hit'){
    if(ko.t>0)return;
    ko.t=KO_TIME;ko.by=m.from;
    if(handling.driving){handling.driving=false;handling.speed=0;handling.turnRate=0;}
    if(panel)openPanel(false);
    const dx=Number(m.dx)||0,dz=Number(m.dz)||0;footVelocity.x=dx*4.2;footVelocity.z=dz*4.2;player.vy=2.2;
    Sfx.play('punch');Sfx.play('ko');shake=Math.max(shake,.8);notify('💥 '+who+' t’a mis KO ! (5 s)','warn');
  }
  if(m.t==='carry'&&ko.t>0&&!ko.carriedBy){ko.carriedBy=m.from;notify('😵 '+who+' te porte sur ses épaules…','warn');}
  if(m.t==='throw'&&ko.carriedBy===m.from){
    ko.carriedBy=null;ko.t=Math.max(ko.t,2);player.y=Math.max(player.y,1.3);
    footVelocity.x=Number(m.vx)||0;footVelocity.z=Number(m.vz)||0;player.vy=Number(m.vy)||4;
    Sfx.play('jump');notify('🌀 '+who+' t’a jeté !','warn');
  }
}
// Renvoie true si le joueur ne contrôle pas son personnage (porté) : sa position suit le porteur.
function koTick(dt){
  anim.punch=Math.max(0,(anim.punch||0)-dt);
  // Le porteur lâche si l'ami a disparu, ou si la prise n'a pas été acceptée (l'ami s'était déjà relevé).
  if(carrying){const p=MP.players.get(carrying);if(!p||(!p.target.cr&&Date.now()-carryAt>1500))carrying=null;}
  if(ko.carriedBy){
    const c=MP.players.get(ko.carriedBy);
    if(!c){ko.carriedBy=null;return false;}
    const y=c.pos.yaw,rx=Math.cos(y),rz=-Math.sin(y);
    player.x=c.pos.x+rx*.85;player.z=c.pos.z+rz*.85;player.y=1.42;player.vy=0;player.yaw=y;footVelocity.x=footVelocity.z=0;
    return true;
  }
  if(ko.t>0){
    // Le compte à rebours ne démarre qu'une fois au sol.
    if(feetDown()){ko.t=Math.max(0,ko.t-dt);if(ko.t===0){notify('😤 Tu te relèves !');Sfx.play('repair');}}
  }
  return false;
}
// Pose du corps : allongé quand KO, en travers des épaules quand on est porté.
function friendPose(obj,isKo,carried,yaw,t){
  if(!obj)return;obj.rotation.order='YXZ';
  if(carried){obj.rotation.set(0,yaw,Math.PI/2);}
  else if(isKo){obj.rotation.set(Math.PI/2*.97,yaw,0);obj.position.y+=.13;}
  let stars=obj.userData.koStars;
  if((isKo||carried)&&!stars){stars=obj.userData.koStars=nameSprite('💫 KO','rgba(120,40,140,.9)');stars.scale.set(.8,.2,1);obj.add(stars);}
  if(stars){stars.visible=!!(isKo||carried);if(stars.visible){stars.position.set(0,2.0,0);stars.material.rotation=Math.sin(t*4)*.2;}}
}
function mpTick(dt){
  if(!MP.on)return;
  // Présence (position, apparence) 10 fois/s, et au moins une fois par seconde comme signe de vie.
  MP.sendT-=dt;if(MP.sendT<=0){MP.sendT=.1;const now=performance.now(),beat=now-MP.lastBeat>1000;if(beat)MP.lastBeat=now;mpSendState(beat);}
  MP.worldTimer-=dt;MP.ecoTimer-=dt;
  if(mpIsHost()){
    if(MP.rGuide&&Date.now()-MP.rGuide.at>1500)MP.rGuide=null;
    releaseGhostDriver();
    if(MP.worldTimer<=0){MP.worldTimer=.12;const eco=MP.ecoTimer<=0;if(eco)MP.ecoTimer=.5;worldSend(eco);}
  }else{
    // Conducteur invité : il envoie la position de l'engin qu'il pilote.
    if(MP.worldTimer<=0&&(handling.driving||MP.driverId===MP.id)){MP.worldTimer=.08;guestAct('drive',[{driving:handling.driving,cart:{...handling.cart},speed:handling.speed,turnRate:handling.turnRate,steer:handling.steer,wheelPhase:handling.wheelPhase}]);}
    const g=panel?(guideInput.l?'1':'0')+(guideInput.r?'1':'0'):'00';if(g!==MP.lastGuide){MP.lastGuide=g;guestAct('guide',[g[0]==='1',g[1]==='1']);}
  }
}
// ---- Chat ----
function chatLine(who,text){
  const log=$('chatLog'),d=document.createElement('div');d.className='cline';
  const b=document.createElement('b');b.textContent=who+' ';const sp=document.createElement('span');sp.textContent=text;d.append(b,sp);
  log.appendChild(d);while(log.children.length>8)log.firstChild.remove();setTimeout(()=>d.classList.add('old'),12000);
}
function openChat(){$('chat').classList.add('typing');$('chatInput').hidden=false;$('chatInput').focus();input.clear();}
function closeChat(){$('chat').classList.remove('typing');$('chatInput').hidden=true;$('chatInput').blur();}
$('chatInput').addEventListener('keydown',e=>{
  e.stopPropagation();
  if(e.key==='Enter'){const t=e.target.value.trim();if(t){mpPost({t:'c',text:t});chatLine(settings.name||'Moi',t);}e.target.value='';closeChat();}
  else if(e.key==='Escape')closeChat();
});
for(const b of document.querySelectorAll('[data-emote]'))b.onclick=()=>{mpPost({t:'e',e:b.dataset.emote});cheer();chatLine(settings.name||'Moi',b.textContent);};
const roleRoster=new Map();
let roleSignature='',rolePending=false;
const roleId=()=>RolesAtelier.lire(roleRoster.get(MP.id)?.role);
const roleNom=id=>RolesAtelier.roles[RolesAtelier.lire(id)].nom;
function readRoles(players){
  if(!Array.isArray(players))return;
  roleRoster.clear();
  for(const p of players.slice(0,8)){
    if(typeof p?.id==='string'&&p.id)roleRoster.set(p.id,{name:typeof p.name==='string'?p.name:'Opérateur',role:RolesAtelier.lire(p.role)});
  }
  renderMp();
}
async function changeRole(id){
  if(!MP.on||rolePending||!RolesAtelier.valide(id)||id===roleId())return;
  const room=MP.room,es=MP.es;
  rolePending=true;renderRoles();
  try{
    const path='/mp/send?'+new URLSearchParams({room,id:MP.id});
    const result=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({t:'role',role:id}),signal:AbortSignal.timeout(8000)});
    if(MP.es===es)$('roleFeedback').textContent=result.ok?'Rôle choisi : '+roleNom(id)+'.':result.status===409?'Ce rôle est complet. Réessaie quand une place se libère.':'Changement de rôle impossible. Réessaie.';
  }catch{if(MP.es===es)$('roleFeedback').textContent='Connexion indisponible. Réessaie.';}
  finally{if(MP.es===es){rolePending=false;renderRoles();}}
}
function renderRoles(){
  $('mpRoles').hidden=!MP.on;
  if(!MP.on){$('roleFeedback').textContent='';return;}
  const own=roleId(),connected=roleRoster.has(MP.id),esOpen=MP.es?.readyState===EventSource.OPEN;
  const occupancy=Object.keys(RolesAtelier.roles).map(id=>RolesAtelier.compte(roleRoster,id));
  const coverage=RolesAtelier.couverture(roleRoster);
  const signature=JSON.stringify([own,connected,esOpen,rolePending,occupancy,!!lastTeamDay,[...coverage],Array.from(roleRoster.values(),x=>x.name)]);
  if(signature===roleSignature)return;roleSignature=signature;
  let i=0;
  for(const [id,d] of Object.entries(RolesAtelier.roles)){
    const c=occupancy[i++],full=c>=d.places;
    const b=$('roleCards').querySelector('[data-role="'+id+'"]');
    b.querySelector('.role-places').textContent=d.places===Infinity?'Places libres':c+' / '+d.places+(full?' · Complet':'');
    b.setAttribute('aria-pressed',String(id===own));b.disabled=!connected||!esOpen||rolePending||id===own||full;
  }
  const plan=$('rolePlan');plan.hidden=!coverage.size;plan.replaceChildren();
  if(coverage.size){
    ui('b',plan,coverage.size===1?'Tu couvres tous les postes':coverage.size===2?'Répartition automatique à deux':'Répartition des postes');
    for(const [id,postes] of coverage)ui('span',plan,(id===MP.id?'Toi':roleRoster.get(id).name)+' : '+(postes.map(roleNom).join(' + ')||'Renfort'));
  }
  const shortcuts=$('roleActions');shortcuts.replaceChildren();
  const assigned=coverage.get(MP.id)||[];
  for(const id of assigned.length?assigned:['libre'])addRoleShortcut(shortcuts,id);
  $('roleDay').hidden=!lastTeamDay;
}
for(const [id,d] of Object.entries(RolesAtelier.roles)){
  const b=ui('button',$('roleCards'));b.type='button';b.className='role-card';b.dataset.role=id;
  ui('b',b,d.nom);ui('small',b,d.detail);ui('span',b).className='role-places';
  b.onclick=()=>changeRole(id);
}
const roleLabels={production:'Accès pupitre',manutention:'Voir le stock et les palettes',livraison:'Voir les commandes',libre:'Voir les missions'};
function addRoleShortcut(container,id){
  const b=ui('button',container,roleLabels[id]);b.type='button';b.className='secondary';b.onclick=()=>openRoleAction(id);
}
for(const id of ['production','manutention','livraison'])addRoleShortcut($('soloRoleActions'),id);
function openRoleAction(own){
  toggleMenu(false);
  if(own==='production'){
    if(near()&&!handling.driving)openPanel(true);
    else notify('Pupitre : rejoins la console de la machine, puis appuie sur E.');
  }else if(own==='manutention')openBoard('plan');
  else if(own==='livraison')togglePhone(true);
  else toggleQuests(true);
}
$('roleDay').onclick=()=>{if(lastTeamDay){toggleMenu(false);showDay(lastTeamDay);}};
let mpListMarkup='',mpLobbyKey='';
function renderMp(){
  const list=$('mpList');if(!list)return;
  renderRoles();
  const lobbyKey=JSON.stringify([MP.on,MP.room,MP.players.size,mpJoining,MP.es?.readyState,invitationSalle]);
  if(lobbyKey!==mpLobbyKey){
    mpLobbyKey=lobbyKey;
    const badge=$('mpBtn');badge.dataset.coop=String(MP.on);badge.title=MP.on?'Multijoueur · '+(MP.players.size+1)+' joueur(s)':'Multijoueur';badge.setAttribute('aria-label',badge.title);
    $('mpJoin').hidden=MP.on;$('mpJoin').disabled=mpJoining;$('mpNew').hidden=MP.on;$('mpNew').disabled=mpJoining;
    $('mpLeave').hidden=!MP.on;$('mpShare').hidden=!MP.on||MP.es?.readyState!==EventSource.OPEN;
    $('mpRoom').readOnly=MP.on||mpJoining;$('mpName').readOnly=MP.on||mpJoining;
    $('mpTitle').textContent=MP.on?'Salon '+MP.room:invitationSalle?'Invitation reçue':'Monte ton équipe';
    $('mpIntro').textContent=MP.on?'Partage le lien, puis lancez un relais ou une chasse aux balises.':invitationSalle?'Le code est déjà rempli. Choisis ton pseudo et rejoins tes amis.':'Rejoins un salon, puis partage son lien. Les achats sont communs. Ta partie solo reste séparée.';
    if(!MP.on){$('mpInviteOutput').hidden=true;$('mpInviteFeedback').textContent='';}
  }
  $('teamChoices').hidden=!MP.on;setTeamButtons();
  const rows=[`<div class="slot"><div><b>💶 Caisse commune : ${money(economy.cash)}</b><small>Usine, bobines et économie partagées dans « ${MP.room.replace(/[<>&]/g,'')} »</small></div></div>`,`<div class="slot"><div><b>${(settings.name||'Opérateur').replace(/[<>&]/g,'')} (toi)</b><small>${roleNom(roleId())}</small></div></div>`];
  for(const p of MP.players.values())rows.push(`<div class="slot"><div><b>${String(p.name).replace(/[<>&]/g,'')}${MP.host===p.id?' · hôte':''}${MP.driverId===p.id?' · 🚜 conduit':''}</b><small>${roleNom(roleRoster.get(p.id)?.role)}</small></div></div>`);
  const markup=MP.on?rows.join(''):'';
  if(markup!==mpListMarkup){mpListMarkup=markup;list.innerHTML=markup;}
  const heading=MP.on?'🌐 Salle « '+MP.room+' » · '+(MP.players.size+1)+' joueur(s) · Entrée pour écrire':'';
  if($('chatHead').textContent!==heading)$('chatHead').textContent=heading;
}
function setTeamButtons(){
  const unavailable=!MP.worldReady||!MP.players.size||!!economy.tour.run;
  $('relayInvite').disabled=$('huntInvite').disabled=unavailable;
}
$('relayInvite').onclick=()=>{toggleMenu(false);beginTour(3);};
$('huntInvite').onclick=()=>{toggleMenu(false);beginTour(4);};
$('pingBtn').onclick=()=>pingHere();
let invitationSalle=Escouade.lire(location.href),mpJoining=false,mpRoomDraft=null;
$('mpRoom').addEventListener('input',()=>{mpRoomDraft=$('mpRoom').value;});
$('mpJoin').onclick=()=>mpConnect();$('mpLeave').onclick=()=>mpDisconnect();
$('mpNew').onclick=()=>{
  const seed=crypto.getRandomValues(new Uint32Array(1))[0].toString(36).toUpperCase().padStart(6,'0');
  invitationSalle='';mpRoomDraft='ARI-'+seed;$('mpRoom').value=mpRoomDraft;renderMp();mpStatus('Nouveau code prêt. Rejoins la salle, puis partage le lien.');
};
$('mpShare').onclick=async()=>{
  const url=Escouade.lien(location.href,MP.room);
  if(!url)return;
  $('mpInviteUrl').value=url;$('mpInviteOutput').hidden=false;
  try{await navigator.clipboard.writeText(url);
    $('mpInviteFeedback').textContent='Lien copié. Tu peux l’envoyer à tes amis.';
  }catch{
    $('mpInviteUrl').focus();$('mpInviteUrl').select();
    $('mpInviteFeedback').textContent='Copie le lien sélectionné pour le partager.';
  }
};
for(const id of ['mpRoom','mpName'])$(id).addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();e.stopPropagation();mpConnect();}});
addEventListener('pagehide',()=>{if(MP.es)MP.es.close();});
$('mpBtn').onclick=()=>{toggleMenu(true);menuTab('mp');};
function setMute(m){
  Sfx.setMuted(m);const b=$('muteBtn');b.setAttribute('aria-pressed',String(!m));
  b.title=m?'Activer le son (M)':'Couper le son (M)';b.setAttribute('aria-label',b.title);
}
$('muteBtn').onclick=()=>setMute(!Sfx.muted);setMute(Sfx.muted);
addEventListener('keydown',e=>{if(!e.repeat&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&e.key.toLowerCase()==='m')setMute(!Sfx.muted);Sfx.unlock();},true);
addEventListener('pointerdown',()=>Sfx.unlock(),{capture:true});
// Atelier partagé : l’hôte applique les opérations à l’économie sauvegardée.
const ws=()=>economy.workshop;
const point=(x,z)=>({x,z});
const bases=[point(3.2,-6.45),point(-4.5,.4),point(3.8,4.2)];
function layoutPos(k,code=ws().layout[k]){
  if(!code)return bases[k];
  const n=code-1;return point((n%21-10)*.5,(Math.floor(n/21)-13)*.5);
}
function slotPos(i,center=layoutPos(1)){return point(center.x,center.z+(i-1)*1.12);}
function closestSlot(){
  let best=-1,dist=.85;
  for(let i=0;i<3;i++){const p=slotPos(i),d=Math.hypot(p.x-handling.cart.x,p.z-handling.cart.z);if(d<dist){best=i;dist=d;}}
  return best;
}
function bestPack(){
  const o=economy.currentOrder,w=ws();if(o&&economy.truck.state!=='dock')return -1;
  const ok=p=>p&&(!p.order||!economy.orders.some(v=>v.id===p.order)||p.order===o?.id);
  let i=w.slots.findIndex(p=>ok(p)&&o&&p.grade>=o.grade);
  return i>=0?i:w.slots.findIndex(ok);
}
function validLayout(k,code){
  if(!Number.isInteger(k)||k<0||k>2||!Number.isInteger(code)||code<0||code>525)return false;
  const p=layoutPos(k,code);
  if(k===0&&(p.z> -6||Math.abs(p.x)>3.5))return false;
  if(k===2&&((code!==0&&p.z!==4)||p.x<-.5))return false;
  const positions=k===1?[slotPos(0,p),p,slotPos(2,p)]:[p];
  const other=[dock,reception,...[0,1,2].filter(v=>v!==k).flatMap(v=>v===1?[slotPos(0),slotPos(1),slotPos(2)]:[layoutPos(v)])];
  return positions.every(t=>clearAt(t.x,t.z,.72)&&other.every(v=>Math.hypot(t.x-v.x,t.z-v.z)>1.45));
}
function takePack(auto=false){
  const i=closestSlot(),w=ws();
  if(!(auto||handling.driving)||handling.rolling||handling.transfer||handling.location==='cart'||w.cargo||!w.slots[i])return false;
  w.cargo=w.slots[i];w.slots[i]=null;persist();return true;
}
function stageMain(){
  const i=closestSlot();
  if(i<0||!handling.driving||handling.location!=='cart'||handling.rolling||handling.transfer||reel.percent!==100)return false;
  if(ws().slots[i]){notify('Cette case est occupée.');return true;}
  ws().slots[i]={grade:economy.grade,length:reel.length,quality:economy.quality,order:ws().plan[0]};
  handling.location='none';handling.ground=null;reel.length=0;reel.command(0,true);reel.update();economy.peak=0;economy.quality=1;modelView?.paint(reel);persist();refresh();return true;
}
function sendPack(auto=false){
  const w=ws(),p=w.cargo;
  if(!p||!(auto||handling.driving)||handling.rolling||Math.hypot(handling.cart.x-dispatch.x,handling.cart.z-dispatch.z)>1.05)return false;
  if(economy.currentOrder&&economy.truck.state!=='dock'){if(!auto)notify('Le camion revient bientôt.');return false;}
  w.cargo=null;
  const sale=economy.deliver(p.grade,p.length,p.quality,'Expédition');
  questEvent('ship',{sale});vipBonus(sale);checkGoals();floatGain(sale.price+sale.bonus);Sfx.play('cash');
  notify(sale.loaded?'Palette chargée pour '+sale.order.client:'Palette vendue au négoce');phoneSig='';persist();return true;
}
function packButtons(){
  if(!handling.driving)return;
  const i=closestSlot(),move=$('handleReel'),b=$('shipReel');
  if(ws().cargo){move.disabled=true;$('placeReel').hidden=true;b.hidden=false;b.disabled=handling.rolling||Math.hypot(handling.cart.x-dispatch.x,handling.cart.z-dispatch.z)>1.05;b.textContent='V · Expédier la palette';$('handlingHint').textContent='Palette à bord · rejoins le quai vert.';return;}
  b.textContent='V · Charger le camion';
  if(i>=0&&ws().slots[i]&&handling.location!=='cart'){move.disabled=handling.rolling||!!handling.transfer;move.textContent='R · Prendre la palette '+(i+1);}
  if(handling.location==='cart'&&reel.percent===100&&(i>=0||nearStock())){b.hidden=false;b.disabled=handling.rolling||!!handling.transfer;b.textContent=i>=0?'V · Préparer la case '+(i+1):'V · Ranger en stock';}
}
let rackGroup=null,quayMarks=[],workSlots=[],cartPack;
function placard(label,width,height){
  const c=document.createElement('canvas');c.width=512;c.height=128;
  const ctx=c.getContext('2d');ctx.fillStyle='#153837';ctx.fillRect(0,0,512,128);ctx.font='bold 54px sans-serif';ctx.fillStyle='#ffe193';ctx.textAlign='center';ctx.fillText(label,256,84);
  return new THREE.Mesh(new THREE.PlaneGeometry(width,height),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(c),side:THREE.DoubleSide}));
}
function buildWorkWorld(){
  const board=placard('PLANNING   [P]',3.2,.8);board.position.set(1,2.1,-8.7);scene.add(board);
  $('world').addEventListener('click',event=>{
    if(!camera||menuOpen||shopOpen||dayOpen||panel)return;
    const rect=$('world').getBoundingClientRect(),ray=new THREE.Raycaster();
    ray.setFromCamera({x:2*(event.clientX-rect.left)/rect.width-1,y:1-2*(event.clientY-rect.top)/rect.height},camera);
    if(ray.intersectObject(board).length)openBoard('plan');
  });
  const endTex=new THREE.TextureLoader().load(AtelierSurfaces.reel);
  endTex.encoding=THREE.sRGBEncoding;
  const rubber=new THREE.MeshStandardMaterial({color:0x303535,roughness:.85});
  const ends=new THREE.MeshStandardMaterial({map:endTex,roughness:.76});
  const timber=new THREE.MeshStandardMaterial({color:0xa27b51,roughness:.88});
  function pallet(){
    const g=new THREE.Group(),slats=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),timber,8);
    const pose=new THREE.Object3D();let index=0;
    function slat(x,y,z,w,h,d){
      pose.position.set(x,y,z);pose.scale.set(w,h,d);pose.updateMatrix();slats.setMatrixAt(index++,pose.matrix);
    }
    for(const x of [-.38,0,.38])slat(x,.055,0,.12,.11,.95);
    for(let i=-2;i<=2;i++)slat(0,.15,i*.19,.92,.07,.155);
    slats.castShadow=slats.receiveShadow=true;g.add(slats);
    const roll=new THREE.Mesh(new THREE.CylinderGeometry(.39,.39,.66,48),[rubber,ends,ends]);
    roll.position.y=.575;roll.rotation.z=Math.PI/2;roll.castShadow=roll.receiveShadow=true;g.add(roll);
    const bandMat=new THREE.MeshStandardMaterial({color:0xf7cb67,roughness:.42,metalness:.32});
    for(const x of [-.23,.23]){
      const band=new THREE.Mesh(new THREE.CylinderGeometry(.394,.394,.033,48,1,true),bandMat);
      band.position.set(x,.575,0);band.rotation.z=Math.PI/2;g.add(band);
    }
    g.userData.band=bandMat;return g;
  }
  for(let i=0;i<3;i++){
    const g=new THREE.Group(),c=document.createElement('canvas');c.width=512;c.height=384;
    const ctx=c.getContext('2d');ctx.translate(c.width/2,c.height/2);
    ctx.strokeStyle='#e7b958';ctx.lineWidth=12;ctx.setLineDash([70,24]);
    ctx.strokeRect(-244,-180,488,360);
    // La plaque et le cadre partagent le centre de la même texture, même après un déplacement.
    ctx.fillStyle='#153837';ctx.fillRect(-202,-68,404,136);
    ctx.fillStyle='#ffe193';ctx.font='bold 56px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillText('CASE '+(i+1),0,0);
    const texture=new THREE.CanvasTexture(c);texture.encoding=THREE.sRGBEncoding;
    texture.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
    const pad=new THREE.Mesh(new THREE.PlaneGeometry(1.43,1.08),new THREE.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false}));
    pad.rotation.x=-Math.PI/2;pad.position.y=.019;g.add(pad);
    const item=pallet();g.add(item);scene.add(g);workSlots.push({g,item});
  }
  cartPack=pallet();scene.add(cartPack);
}
function syncLayout(){
  const rack=layoutPos(0),quay=layoutPos(2);Object.assign(STOCK,rack);Object.assign(dispatch,quay);
  if(rackGroup)rackGroup.position.set(rack.x-bases[0].x,0,rack.z-bases[0].z);
  for(const m of quayMarks){m.position.x=quay.x;m.position.z=quay.z;}
  if(camion){camion.group.position.x=quay.x;camion.origin.z=quay.z+1.25;camion.dock.position.set(quay.x-3.8,0,quay.z-4.2);}
  function paint(g,p){g.visible=!!p;if(p)g.userData.band.color.setHex(Tycoon.grades[p.grade].color);}
  workSlots.forEach(({g,item},i)=>{const p=slotPos(i);g.position.set(p.x,0,p.z);paint(item,ws().slots[i]);});
  if(cartPack){paint(cartPack,ws().cargo);cartPack.position.set(handling.cart.x,.15,handling.cart.z);cartPack.rotation.order='YXZ';cartPack.rotation.set(sway.x,handling.cart.yaw,sway.z);}
}
function drawWorkPlan(ctx,P){
  ctx.save();ctx.font='bold 10px sans-serif';ctx.textAlign='center';
  for(let i=0;i<3;i++){const p=slotPos(i),v=P(p.x,p.z);ctx.fillStyle=ws().slots[i]?'#ffbf51':'#80b3ad';ctx.fillText(String(i+1),...v);}
  ctx.fillStyle='#81b9ff';ctx.fillText('Stock',...P(STOCK.x,STOCK.z));ctx.restore();
}
const repairs={
  'Courroie déchirée':['Courroie','Tendre la courroie',68],
  'Roulement grippé':['Roulement','Doser la graisse',42],
  'Moteur en surchauffe':['Moteur','Régler la ventilation',84],
  'Capteur de tension HS':['Capteur','Calibrer le signal',55],
  'Frein bloqué':['Frein','Régler le jeu',32]
};
let boardTab='plan',layoutTool=1,boardSig='';
const board=$('workBoard'),content=$('workContent');
function workAction(kind,i,v,extra){
  if(guestAct('workshop',[kind,i,v,extra]))return;
  const w=ws();
  if(kind==='assign'&&[0,1,2].includes(i)&&(!i||economy.lines[i-1].owned)&&(v===0||economy.orders.some(o=>o.id===v)))w.plan[i]=v;
  else if(kind==='priority'){
    const n=economy.orders.findIndex(o=>o.id===i);if(n<=0||economy.truck.cargo.length&&economy.truck.state==='dock')return;
    economy.orders.unshift(...economy.orders.splice(n,1));
  }else if(kind==='market')economy.signMarket(i);
  else if(kind==='layout'&&validLayout(i,v)){
    w.layout[i]=v;syncLayout();if(handling.autopilot)endAuto();
  }else if(kind==='fix'){
    const spec=repairs[economy.broken?.name];
    if(!spec||reel.moving||spec[0]!==i||!Number.isFinite(v)||Math.abs(v-spec[2])>3||extra!==economy.broken.name)return;
    if(!economy.repair&&!economy.startRepair())return;
    economy.repairTick(economy.repair.total);Sfx.play('repair');notify('Réglage validé · machine réparée.');
  }
  phoneSig='';persist();worldSend(true);renderBoard(true);
}
function openBoard(tab){
  boardTab=tab;input.clear();runHeld=false;
  if(!board.open)board.showModal();renderBoard(true);
}
function ui(tag,parent,text){
  const n=document.createElement(tag);if(text!==undefined)n.textContent=text;parent.append(n);return n;
}
function action(parent,label,fn,disabled=false){const b=ui('button',parent,label);b.type='button';b.disabled=disabled;b.onclick=fn;return b;}
function renderBoard(force=false){
  if(!board.open)return;
  const w=ws(),orders=economy.orders;
  const sig=JSON.stringify([boardTab,w,orders.map(o=>[o.id,Math.ceil(o.time/5),o.loaded]),economy.lines.map(l=>[l.owned,l.on,Math.floor(l.progress*20)]),economy.broken?.name,economy.truck.state]);
  if(!force&&sig===boardSig)return;
  if(!force&&(boardTab==='repair'&&economy.broken?.name===content.dataset.fault||content.contains(document.activeElement)&&document.activeElement.tagName==='SELECT'))return;
  boardSig=sig;content.dataset.fault=economy.broken?.name||'';content.replaceChildren();
  for(const b of board.querySelectorAll('[data-work]'))b.setAttribute('aria-pressed',String(b.dataset.work===boardTab));
  if(boardTab==='plan'){
    ui('h3',content,'Ordre des expéditions');
    if(!orders.length)ui('p',content,'Accepte une commande sur le téléphone (T) pour l’affecter à une ligne.');
    orders.forEach((o,j)=>{
      const row=ui('div',content);row.className='work-row';
      const secs=Math.max(0,Math.ceil(o.time));const label=ui('strong',row,o.client+' · '+o.loaded+'/'+o.qty+' '+Tycoon.grades[o.grade].name+' · '+Math.floor(secs/60)+' min '+secs%60+' s');
      if(secs<(o.qty-o.loaded)*95)label.className='work-urgent';
      if(j)action(row,'Expédier en premier',()=>workAction('priority',o.id),economy.truck.state==='dock'&&!!economy.truck.cargo.length);
    });
    ui('h3',content,'Affectation des lignes');
    for(let i=0;i<3;i++){
      const l=economy.lines[i-1],row=ui('label',content);row.className='work-row';
      ui('span',row,'Ligne '+(i+1)+' · '+(!i?'pupitre':!l.owned?'à débloquer':l.progress>=1?'sortie pleine':l.loaded?Math.round(l.progress*100)+' %':l.on?'disponible':'arrêtée'));
      const select=ui('select',row);select.disabled=i>0&&!l.owned;
      select.add(new Option('Production libre','0'));for(const o of orders)select.add(new Option(o.client,String(o.id)));
      select.value=String(orders.some(o=>o.id===w.plan[i])?w.plan[i]:0);select.onchange=()=>workAction('assign',i,Number(select.value));
    }
    ui('h3',content,'Palettes prêtes');
    ui('p',content,w.slots.map((p,i)=>(i+1)+' · '+(p?Tycoon.grades[p.grade].name:'libre')).join('   /   '));
    ui('p',content,'Au volant, R prend une palette. V dépose une bobine pleine sur une case ou expédie au quai vert.');
  }else if(boardTab==='clients'){
    ui('p',content,'Trois commandes livrées au même client débloquent un marché de trois jours. Chaque jour apporte un bon. Les trois livraisons rapportent une prime finale de 1 500 €.');
    const m=w.market;if(m)ui('strong',content,m.client+' · jour '+(economy.day.n-m.start+1)+'/3 · '+m.done+' bon(s) livré(s)');
    const pairs=Object.entries(w.loyal).filter(([,n])=>n>0).sort((a,b)=>b[1]-a[1]);
    if(!pairs.length)ui('p',content,'Ta première livraison fera apparaître le client ici.');
    for(const [client,n] of pairs){const row=ui('div',content);row.className='work-row';ui('span',row,client+' · '+n+' livraison(s)');action(row,'Signer le marché',()=>workAction('market',client),!!m||n<3||orders.length>=3);}
  }else if(boardTab==='layout'){
    ui('p',content,'Choisis un équipement puis clique sur une case verte. Le rack longe le mur du fond et le quai suit la façade.');
    const bar=ui('div',content);bar.className='work-tabs';
    ['Rack de stock','Sortie des lignes','Quai camion'].forEach((label,i)=>{const b=action(bar,label,()=>{layoutTool=i;renderBoard(true);});b.setAttribute('aria-pressed',String(i===layoutTool));});
    const map=ui('canvas',content);map.width=525;map.height=500;map.className='work-map';map.setAttribute('aria-label','Plan de placement');
    const ctx=map.getContext('2d'),cw=25,ch=20;
    for(let y=0;y<25;y++)for(let x=0;x<21;x++){
      const id=y*21+x+1;ctx.fillStyle=validLayout(layoutTool,id)?'#36765c':'#293c40';ctx.fillRect(x*cw,y*ch,cw-1,ch-1);
    }
    function pin(p,t){const x=(p.x*2+10.5)*cw,y=(p.z*2+13.5)*ch;ctx.font='bold 14px sans-serif';ctx.fillStyle='#ffda78';ctx.textAlign='center';ctx.fillText(t,x,y);}
    pin(point(0,0),'MACHINE');['STOCK','SORTIE','QUAI'].forEach((s,i)=>pin(layoutPos(i),s));
    map.onclick=e=>{const r=map.getBoundingClientRect(),code=1+Math.floor((e.clientX-r.left)/r.width*21)+21*Math.floor((e.clientY-r.top)/r.height*25);if(validLayout(layoutTool,code))workAction('layout',layoutTool,code);};
  }else{
    const b=economy.broken,spec=repairs[b?.name];
    if(!spec){ui('p',content,'Machine disponible.');return;}
    ui('h3',content,b.name);ui('p',content,'Sélectionne la pièce sur le schéma de la machine, puis règle-la dans la plage demandée. Intervention · '+money(b.cost));
    const parts=ui('div',content);parts.className='work-parts';
    if(renderer&&scene&&modelView){
      const preview=ui('canvas',parts);preview.width=540;preview.height=240;
      const inspectCamera=new THREE.PerspectiveCamera(36,renderer.domElement.width/renderer.domElement.height,.05,60);
      inspectCamera.position.set(3.2,2.4,3.8);inspectCamera.lookAt(0,.65,0);renderer.render(scene,inspectCamera);
      preview.getContext('2d').drawImage(renderer.domElement,0,0,540,240);preview.style.cssText='width:100%;height:auto;';
    }
    const area=ui('section',content);
    for(const [part] of Object.values(repairs))action(parts,part,()=>{
      area.replaceChildren();
      if(part!==spec[0]){ui('p',area,'Cette pièce fonctionne. Inspecte un autre élément.');return;}
      const sequences={
        Courroie:['Retirer la courroie','Poser la courroie neuve'],
        Roulement:['Extraire le roulement','Emmancher la bague neuve'],
        Moteur:['Dégager la grille','Relancer le ventilateur'],
        Capteur:['Brancher la sonde','Appliquer la référence'],
        Frein:['Libérer le levier','Réaligner les patins']
      };
      const steps=sequences[part];let step=0;
      const task=ui('div',area);task.className='work-row';
      const status=ui('span',task,'Intervention 1 / 2');
      const next=action(task,steps[0],()=>{
        step++;
        if(step<steps.length){status.textContent='Intervention 2 / 2';next.textContent=steps[step];}
        else{task.remove();slider.disabled=false;confirm.disabled=false;}
      });
      const label=ui('label',area,spec[1]+' · plage '+(spec[2]-3)+' à '+(spec[2]+3)+' %');
      const slider=ui('input',label);slider.type='range';slider.min=0;slider.max=100;slider.value=0;
      slider.disabled=true;const out=ui('output',label,'0 %');slider.oninput=()=>out.textContent=slider.value+' %';
      const confirm=action(area,'Valider la réparation',()=>{
        if(Math.abs(Number(slider.value)-spec[2])>3){out.textContent=slider.value+' % · hors plage';return;}
        if(!economy.repair&&economy.cash<b.cost){out.textContent='Trésorerie insuffisante';return;}
        workAction('fix',part,Number(slider.value),b.name);
      },true);
    });
  }
}
$('workBtn').onclick=()=>openBoard('plan');$('workClose').onclick=()=>board.close();
board.querySelectorAll('[data-work]').forEach(b=>b.onclick=()=>openBoard(b.dataset.work));
setInterval(()=>renderBoard(),1000);

// Tournées courtes, communes à la salle. Le chronomètre suit le temps joué de l'usine.
const teamSignals=new Map();
let lastSignal=-Infinity;
function removeSignal(id){
  const entry=teamSignals.get(id);
  if(entry?.mesh){scene.remove(entry.mesh);disposeObj(entry.mesh);}
  teamSignals.delete(id);
}
function placeSignal(id,name,x,z){
  if(!Number.isFinite(x)||!Number.isFinite(z))return;
  removeSignal(id);
  const marker={x,z,until:performance.now()+8000,mesh:null};
  if(renderer&&scene){
    const group=new THREE.Group(),ring=new THREE.Mesh(new THREE.RingGeometry(.30,.345,32),new THREE.MeshBasicMaterial({color:0x79cbff,side:THREE.DoubleSide,depthWrite:false}));
    ring.rotation.x=-Math.PI/2;group.add(ring);
    const label=nameSprite(String(name).slice(0,12)+' · Ici !','#235270');label.scale.set(1.7,.425,1);label.position.y=1.85;group.add(label);
    group.position.set(x,.04,z);scene.add(group);marker.mesh=group;
  }
  teamSignals.set(id,marker);
}
function pingHere(){
  const now=performance.now();if(!MP.on||!MP.worldReady||now-lastSignal<1000)return;
  lastSignal=now;placeSignal(MP.id,settings.name||'Moi',player.x,player.z);
  mpPost({t:'e',e:'ici',x:player.x,z:player.z});
}
function updateSignals(){
  const now=performance.now();
  for(const [id,p] of teamSignals){
    if(!MP.on||p.until<now||id!==MP.id&&!MP.players.has(id)){removeSignal(id);continue;}
    if(p.mesh)p.mesh.children[0].scale.setScalar(1+.25*Math.sin((p.until-now)*.005));
  }
}
function drawSignals(ctx,project,compact=false){
  if(!teamSignals.size)return;
  ctx.save();ctx.strokeStyle='#7ed6ff';ctx.fillStyle='#cef0ff';ctx.lineWidth=2;ctx.font='bold 11px sans-serif';ctx.textAlign='center';
  for(const p of teamSignals.values()){
    const [x,y]=project(p.x,p.z);ctx.beginPath();ctx.arc(x,y,compact?4:8,0,Math.PI*2);ctx.stroke();if(!compact)ctx.fillText('Ici !',x,y-12);
  }
  ctx.restore();
}
const tourUI={key:'',entered:0,held:null,lastTap:-1,menuKey:'',orphanSince:0};
const localActorId=()=>MP.on?MP.id:'solo';
const tourTime=()=>performance.now()/1000;
const tourSites={
  bench:{x:-4.92,z:-2.18,label:'Établi',height:.969},guide:{x:-.65,z:-2.18,label:'Guide-bande',height:.77},
  desk:{...station,label:'Pupitre',height:1.12},inbound:{...reception,label:'Réception',height:.72}
};
const tourVerbs={inspect:'Inspecter le poste',decision:'Classer la bobine',restart:'Relancer le poste',mark:'Allumer la balise',take:'Prendre le petit rouleau',give:'Donner le rouleau',pass:'Passer le rouleau',scan:'Scanner l’étiquette',adjust:'Ajuster le couple'};
const isDelivery=r=>!!r&&Tournees.delivery(r.kind);
const tourPeople=id=>id===localActorId()?{...player,drv:handling.driving,ko:ko.t>0,cr:!!ko.carriedBy}:MP.players.get(id)?.target;
const teammateName=id=>MP.players.get(id)?.name||'ton ami';
function relayPartner(){
  const owner=sampleOwner();
  if(owner!==localActorId())return owner;
  let best=null,dist=Infinity;
  for(const p of MP.players.values()){
    const s=p.target;if(!s||s.drv||s.ko||s.cr)continue;
    const d=Math.hypot(s.x-player.x,s.z-player.z);if(d<dist){dist=d;best=p.id;}
  }
  return best;
}
const deliveryPath={key:'',points:[],x:Infinity,z:Infinity,tx:Infinity,tz:Infinity,at:0,mesh:null};
function guidedPath(){
  const r=economy.tour.run,step=Tournees.current(economy.tour);
  if(!isDelivery(r)||!goal?.tour||handling.driving||r.leg>0&&step.action!=='pass'&&r.owner!==localActorId())return [];
  const target=tourSite(step.place);if(!target||Math.hypot(player.x-target.x,player.z-target.z)<1.42)return [];
  const key=economy.tour.serial+'/'+r.leg,now=tourTime(),p=deliveryPath;
  if(key===p.key&&now-p.at<1.6&&Math.hypot(player.x-p.x,player.z-p.z)<.65&&Math.hypot(target.x-p.tx,target.z-p.tz)<.5)return p.points;
  p.key=key;p.at=now;p.x=player.x;p.z=player.z;p.tx=target.x;p.tz=target.z;
  const candidates=[];
  for(const distance of [0,.9,1.18]){
    const count=distance?8:1;
    for(let i=0;i<count;i++){
      const a=i*2*Math.PI/count,x=target.x+Math.sin(a)*distance,z=target.z+Math.cos(a)*distance;
      if(overlap(x,z,.24)===0)candidates.push({x,z});
    }
  }
  candidates.sort((a,b)=>Math.hypot(a.x-player.x,a.z-player.z)-Math.hypot(b.x-player.x,b.z-player.z));
  const arrivals=candidates.slice(0,5);
  for(const dest of arrivals){
    const path=findPath(player,dest,true);if(path.length){p.points=path;return path;}
  }
  p.points=[];return p.points;
}
function drawDeliveryLine(ctx,project){
  const path=guidedPath();if(!path.length)return;
  ctx.save();ctx.beginPath();ctx.moveTo(...project(player.x,player.z));
  for(const p of path)ctx.lineTo(...project(p.x,p.z));
  ctx.strokeStyle='#a1f2c9';ctx.lineWidth=2;ctx.setLineDash([4,3]);ctx.stroke();ctx.restore();
}
function updateDeliveryArrows(){
  const path=guidedPath();let mesh=deliveryPath.mesh;
  if(!path.length){if(mesh)mesh.visible=false;return;}
  if(!mesh){
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute([-.115,0,-.076,0,0,.135,.115,0,-.076, -.115,0,-.076,.115,0,-.076,0,0,-.017],3));
    mesh=deliveryPath.mesh=new THREE.InstancedMesh(geo,new THREE.MeshBasicMaterial({color:0x78edba,side:THREE.DoubleSide,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2}),28);
    mesh.frustumCulled=false;mesh.renderOrder=3;mesh.userData.pen=new THREE.Object3D();scene.add(mesh);
  }
  let x=player.x,z=player.z,cursor=.52,n=0;const pen=mesh.userData.pen;
  for(const next of path){
    const dx=next.x-x,dz=next.z-z,length=Math.hypot(dx,dz);
    while(cursor<length&&n<28){
      pen.position.set(x+dx*cursor/length,.032,z+dz*cursor/length);pen.rotation.y=Math.atan2(dx,dz);pen.updateMatrix();mesh.setMatrixAt(n++,pen.matrix);cursor+=.72;
    }
    cursor-=length;x=next.x;z=next.z;if(n===28)break;
  }
  mesh.count=n;mesh.visible=n>0;mesh.instanceMatrix.needsUpdate=true;
}
function tourSite(place){
  if(place==='friend'){const id=relayPartner(),p=id&&tourPeople(id);return p?{x:p.x,z:p.z,height:1.55,label:teammateName(id)}:null;}
  if(place==='rack')return {...layoutPos(0),label:'Stock',height:.86};
  if(place==='quay')return {...layoutPos(2),label:'Quai d’expédition',height:.76};
  return tourSites[place];
}
function localTourStep(){
  const r=economy.tour.run;if(r?.kind!==4)return Tournees.current(economy.tour);
  let nearest=null,d=Infinity;
  for(const s of Tournees.remainingMarks(r)){
    const p=tourSite(s.place),distance=Math.hypot(p.x-player.x,p.z-player.z);
    if(distance<d){nearest=s;d=distance;}
  }
  return nearest;
}
function sampleOwner(){return economy.tour.run?.owner||'';}
function tourGoal(){
  const f=economy.tour,r=f.run;if(!r)return null;
  const step=localTourStep(),target=tourSite(step.place),other=r.owner&&r.owner!==localActorId();
  const who=other?(MP.players.get(r.owner)?.name||'Ton collègue'):'';
  const instruction=other?who+' apporte le rouleau':tourVerbs[step.action];
  let text=instruction+' · '+(target?.label||'Rendez-vous');
  if(r.pair&&r.lastActor===localActorId())return {tour:true,step:r.leg+1,text:'Au tour d’un coéquipier · '+target.label,target};
  if(r.kind===5)return {tour:true,step:r.leg+1,text:'Urgence : relance le poste « '+target.label+' ».',target};
  if(r.kind===4)return {tour:true,step:r.leg+1,text:handling.driving?'Descends à pied pour allumer une balise.':target.label+' · approche-toi d’une balise bleue.',target};
  if(isDelivery(r)){
    const destination='→ '+(target?.label||'Point de remise');
    if(handling.driving)text='Descends de l’engin pour continuer à pied.';
    else if(step.action==='take')text='Prends le petit rouleau · '+target.label+'.';
    else if(step.action==='pass')text=target?'Rejoins '+target.label+' pour passer le rouleau.':'Attends un ami à pied pour passer le rouleau.';
    else text=other?who+' apporte le rouleau '+destination+'.':'Apporte le rouleau '+destination+'.';
  }
  return {tour:true,step:r.leg+1,text,target};
}
function tourFocus(){
  if(!ready||panel||help||menuOpen||shopOpen||dayOpen||phoneOpen||paused||!$('questModal').hidden||
    $('workBoard').open||!$('chatInput').hidden||handling.driving||ko.t>0||ko.carriedBy||player.y>.12)return null;
  const f=economy.tour,step=localTourStep();
  if(!step||(f.run?.pair&&f.run.lastActor===localActorId())||evt.cur?.id==='fire'||course.running||step.action==='give'&&sampleOwner()!==localActorId())return null;
  const target=tourSite(step.place);
  return target&&Math.hypot(player.x-target.x,player.z-target.z)<=(isDelivery(f.run)?1.48:1.32)?{step,target,key:f.serial+'/'+f.run.leg+(f.run.kind===4?'/'+step.place:'')}:null;
}
function setTourText(id,text){const e=$(id);if(e.textContent!==text)e.textContent=text;}
function tourInput(now=tourTime()){
  const focus=tourFocus(),key=focus?.key||'';
  if(key!==tourUI.key){tourUI.key=key;tourUI.entered=now;tourUI.held=null;tourUI.missUntil=0;}
  return focus;
}
function meterValue(adjust,now=tourTime()){
  const b=Tournees.band(economy.tour);
  return Tournees.needle(adjust?(tourUI.held?now-tourUI.held.at:0):now-tourUI.entered,adjust,b.period);
}
function refreshTour(){
  const f=economy.tour,r=f.run,now=tourTime(),focus=tourInput(now);
  const mainGoal=!!goal?.tour;
  if(MP.on)setTeamButtons();
  $('tourQuick').parentElement.classList.toggle('tour-active',mainGoal);
  $('pin').classList.toggle('tour-pin',mainGoal);$('offArrow').classList.toggle('tour-pin',mainGoal);
  if(mainGoal&&!near())$('interact').hidden=true;
  setTourText('tourQuick',r?'Tournée en cours · J':'▶ '+Tournees.cards[f.next].name);
  if(mainGoal){
    const total=Tournees.steps(r.kind,r.variant).length,remain=Tournees.remaining(f,economy.playTime);
    setTourText('missionStep',Tournees.cards[r.kind].name+' · '+(r.leg+1)+'/'+total+(Number.isFinite(remain)?' · '+Math.ceil(remain)+' s':''));
  }
  if(panel)setTourText('tourTempo','Cadence de jeu ×'+fmt1(productionClock())+(f.boost>0?' · bonus enroulement '+Math.ceil(f.boost)+' s':''));
  $('tourPrompt').hidden=!focus;
  if(focus){
    $('interact').hidden=true;
    const a=focus.step.action,meter=a==='scan'||a==='adjust';
    $('tourMeter').hidden=!meter;
    $('tourAct').hidden=a==='decision';$('tourDecisions').hidden=a!=='decision';
    setTourText('tourAct',a==='adjust'?(tourUI.held?'Relâche dans le vert':'Maintenir E · Ajuster'):'E · '+tourVerbs[a]);
    setTourText('tourHint',a==='inspect'||a==='decision'?Tournees.clue(r):r.kind===4?'Reste près de la balise pour l’allumer.':isDelivery(r)?'Approche-toi, l’échange se fait automatiquement.':tourUI.missUntil>now?'Hors zone · réessaie.':a==='scan'?'Appuie quand le trait entre dans le vert.':a==='adjust'?'Maintiens puis relâche dans la zone verte.':focus.target.label);
    if(meter){const band=Tournees.band(f);sty('tourBand','left',(100*(band.center-band.width/2))+'%');
      sty('tourBand','width',(100*band.width)+'%');sty('tourNeedle','left',(100*meterValue(a==='adjust',now)).toFixed(1)+'%');}
  }
  if(!$('questModal').hidden){renderTourMenu();refreshDispatch();}
}
let questCategory='all';
for(const b of $('tourFilters').querySelectorAll('button')){
  b.onclick=()=>{questCategory=b.dataset.category;for(const c of $('tourFilters').querySelectorAll('button'))c.setAttribute('aria-pressed',String(c===b));renderTourMenu();};
}
function renderTourMenu(){
  const f=economy.tour,r=f.run,key=JSON.stringify([questCategory,f.serial,r?.leg||0,!!r,f.best,f.wins,MP.on,MP.players.size]);
  if(key===tourUI.menuKey)return;tourUI.menuKey=key;
  const box=$('tourList');box.replaceChildren();
  const ids=[6,5,0,1,2,3,4,...Tournees.cards.map((_,i)=>i).slice(7)].filter(i=>{
    const c=Tournees.cards[i];
    const group=c.group||({0:'logistique',1:'qualite',2:'maintenance',3:'logistique',4:'maintenance',5:'maintenance'})[i];
    return questCategory==='all'||questCategory==='team'&&c.coop||questCategory===group;
  });
  ui('h3',box,'Quêtes secondaires · '+ids.length);
  ui('p',box,r?'En cours : '+Tournees.cards[r.kind].name+'. Termine-la ou arrête-la avant d’en choisir une autre.':'Choisis une quête pendant la production. Une réussite accélère l’enroulement de 50 % pendant 16 s.');
  if(r){const b=ui('button',box,'Arrêter la quête en cours');b.type='button';b.className='tour-stop';
    b.onclick=()=>{sendTour(['stop',f.serial]);toggleQuests(false);};}
  const count=[1,2,4].filter(mask=>f.stamps&mask).length;
  ui('p',box,'Prime de polyvalence · '+count+'/3 spécialités · +60 € pour les trois.'+(f.relays?'  Relais réussis : '+f.relays+'.':''));
  ids.forEach(i=>{
    const card=Tournees.cards[i];
    const b=ui('button',box);b.type='button';b.className=i===5||i===6?'tour-card rush-card':'tour-card';b.disabled=!!r||!!card.coop&&(!MP.on||!MP.players.size);
    ui('b',b,(f.stamps&(1<<i)?'✓ ':'')+card.name);
    ui('em',b,(card.coop?(i===3||i===16?'Relais à 2':'Équipe'):(card.limit?card.limit+' s':'Sans chrono'))+' · '+money(card.pay));
    ui('small',b,card.detail+(f.best[i]?' Record : '+fmt1(f.best[i])+' s.':''));
    b.onclick=()=>beginTour(i);
  });
}
function sendTour(args){if(guestAct('tour',args))return;applyTour(args,localActorId());}
function beginTour(kind){
  if(!ready||economy.tour.run||MP.on&&!MP.worldReady||Tournees.cards[kind]?.coop&&(!MP.on||!MP.players.size))return;
  if(!$('questModal').hidden)toggleQuests(false);
  if(panel)openPanel(false);
  sendTour(['start',economy.tour.serial,kind]);
}
function tourStep(focus,value){
  const f=economy.tour;if(!f.run||tourUI.key!==focus.key)return;
  const a=focus.step.action,b=Tournees.band(f);
  const target=focus.target;
  if(Math.hypot(player.x-target.x,player.z-target.z)>.1)player.yaw=Math.atan2(player.x-target.x,player.z-target.z);
  playGesture(a==='pass'?(sampleOwner()===localActorId()?'give':'take'):a==='mark'||a==='inspect'||a==='decision'?'scan':a);
  if((a==='scan'||a==='adjust')&&Math.abs(value-b.center)>b.width/2){
    Sfx.play('error');setTourText('tourHint','Hors zone · réessaie.');tourUI.missUntil=tourTime()+.85;return;
  }
  if(mpGuest())mpSendState(true);
  sendTour(['step',f.serial,f.run.leg,a==='pass'?(sampleOwner()===localActorId()?relayPartner():localActorId()):a==='mark'?focus.step.place:value]);
}
function pressTour(){
  const now=tourTime(),focus=tourInput(now);if(!focus)return false;
  if(focus.step.action==='decision'){ $('tourDecisions').querySelector('button').focus();return true;}
  if(now-tourUI.lastTap<.24)return true;tourUI.lastTap=now;
  if(focus.step.action==='adjust'){tourUI.held={key:focus.key,at:now};playGesture('adjust');}
  else tourStep(focus,focus.step.action==='scan'?meterValue(false,now):0);
  return true;
}
function releaseTour(){
  const now=tourTime(),focus=tourInput(now),held=tourUI.held;
  if(!held)return;
  const value=meterValue(true,now);tourUI.held=null;
  if(focus&&held.key===focus.key)tourStep(focus,value);
}
function applyTour(a,who){
  const f=economy.tour,r=f.run,now=economy.playTime;
  const [cmd,serial,leg,value]=a;
  if(serial!==f.serial||!who)return;
  if(cmd==='start'){
    if(Tournees.cards[leg]?.coop&&(!MP.on||!MP.players.size))return;
    if(!Tournees.start(f,leg,now,serial,MP.on&&MP.players.size>0))return;
    Sfx.play('start');
    if(leg===5)notify('Alerte atelier : 50 s pour relancer trois postes !'+(f.run.pair?' Alternez à chaque poste.':''),'goal');
    if(leg===4)notify('Trouvez les trois balises bleues ! Répartissez-vous les postes.','goal');
    if(leg===3)notify('Relais à deux lancé ! Un de vous prend le rouleau sur l’établi. Prime si vous finissez en 35 s.','goal');
  }else if(cmd==='stop'&&r){
    f.run=null;notify('Tournée arrêtée. Choisis-en une autre avec J.');
  }else if(cmd==='step'&&r){
    const step=Tournees.current(f),p=tourPeople(who);
    const onFoot=v=>v&&[v.x,v.z].every(Number.isFinite)&&!v.drv&&!v.ko&&!v.cr&&(v.y||0)<.30;
    if(!step||!onFoot(p))return;
    let credited=who;
    if(step.action==='pass'){
      const to=value,owner=tourPeople(r.owner),receiver=tourPeople(to);
      if(!to||to===r.owner||(who!==r.owner&&who!==to)||!onFoot(owner)||!onFoot(receiver)||Math.hypot(owner.x-receiver.x,owner.z-receiver.z)>1.70)return;
      credited=to;
    }else{
      if(r.kind===4&&!Tournees.remainingMarks(r).some(s=>s.place===value))return;
      const target=tourSite(r.kind===4?value:step.place);if(!target||Math.hypot(p.x-target.x,p.z-target.z)>1.70)return;
    }
    const result=Tournees.finishStep(f,now,serial,leg,credited,value);
    if(!result)return;
    if(result.miss){
      if(result.diagnostic){notify('Ce choix ne colle pas aux deux indices. Relis le bilan et réessaie : la prime est réduite.','warn');if(!MP.remoteAction)worldSend(true);persist();}
      return;
    }
    if(result.marked)notify(tourSite(value).label+' · balise allumée ('+result.count+'/3).');
    if(result.restarted)notify('Poste relancé · '+f.run.leg+'/3'+(f.run.pair?' · À un autre joueur !':'')+'.');
    if(result.passed)notify('Rouleau transmis ! Direction le point de remise.','goal');
    if(result.next){Sfx.play(step.action==='take'?'pickup':'checkpoint');}
    else{
      economy.credit(result.reward);floatGain(result.reward);Sfx.play('bonus');confetti(28);
      notify(Tournees.cards[result.kind].name+' · '+fmt1(result.seconds)+' s · +'+money(result.reward)+(result.speedBonus?' · prime chrono incluse':result.variety?' · prime polyvalence incluse':result.record?' · record !':'')+' · cadence +50 %','goal');
      checkGoals();
    }
  }else return;
  if(!MP.remoteAction)worldSend(true);persist();refresh();
}
let nearDeliveryKey='',nearDeliveryTime=0;
function autoDelivery(dt){
  const r=economy.tour.run,focus=isDelivery(r)||r?.kind===4?tourInput(tourTime()):null;
  if(!focus){nearDeliveryKey='';nearDeliveryTime=0;return;}
  if(focus.key!==nearDeliveryKey){nearDeliveryKey=focus.key;nearDeliveryTime=0;}
  nearDeliveryTime+=dt;
  if(nearDeliveryTime>=.40){nearDeliveryTime=-.82;tourStep(focus,0);}
}
function tourTick(dt){
  const f=economy.tour;
  if(Tournees.expire(f,economy.playTime)){notify('Temps écoulé · une nouvelle tournée est disponible.');worldSend(true);persist();}
  if(f.run?.kind===3&&(!MP.on||!MP.players.size)){
    tourUI.alone=(tourUI.alone||0)+dt;
    if(tourUI.alone>3){
      const carry=f.run.owner===localActorId();Object.assign(f.run,{kind:0,variant:1,leg:carry?1:0,owner:carry?localActorId():''});
      f.serial++;notify('Ton ami est parti. Tu peux finir la livraison en solo.');worldSend(true);persist();
    }
  }else tourUI.alone=0;
  if(f.run?.pair&&(!MP.on||MP.players.size===0)){f.run.pair=false;notify('Tu peux terminer les postes en solo.');worldSend(true);persist();}
  if(f.run?.kind===16&&f.run.leg===1&&(!MP.on||!MP.players.size)&&f.run.owner===localActorId()){f.run.leg=2;notify('Ton ami est parti : apporte directement le rouleau au quai.');worldSend(true);persist();}
  const owner=sampleOwner();
  if(owner&&owner!==localActorId()&&!MP.players.has(owner)){
    tourUI.orphanSince+=dt;
    if(tourUI.orphanSince>3){Tournees.leave(f,owner);tourUI.orphanSince=0;worldSend(true);}
  }else tourUI.orphanSince=0;
}
$('tourQuick').onclick=()=>{if(economy.tour.run)toggleQuests(true);else beginTour(economy.tour.next);};
for(const button of $('tourDecisions').querySelectorAll('button')){
  button.onclick=()=>{const focus=tourInput();if(focus?.step.action==='decision')tourStep(focus,button.dataset.verdict);};
}
const tourButton=$('tourAct');
tourButton.onpointerdown=e=>{if(tourFocus()?.step.action!=='adjust')return;e.preventDefault();tourButton.setPointerCapture(e.pointerId);pressTour();};
tourButton.onpointerup=releaseTour;tourButton.onpointercancel=tourButton.onlostpointercapture=()=>{tourUI.held=null;};
tourButton.onclick=()=>{if(tourFocus()?.step.action!=='adjust')pressTour();};
tourButton.onkeydown=e=>{if((e.key===' '||e.key==='Enter')&&tourFocus()?.step.action==='adjust'){e.preventDefault();e.stopPropagation();if(!e.repeat)pressTour();}};
tourButton.onkeyup=e=>{if((e.key===' '||e.key==='Enter')&&tourUI.held){e.preventDefault();e.stopPropagation();releaseTour();}};

let tourMarker=null;
function buildTourMarker(){
  const group=new THREE.Group(),mint=new THREE.MeshBasicMaterial({color:0x79e8b3,side:THREE.DoubleSide});
  const ring=new THREE.Mesh(new THREE.RingGeometry(.45,.49,40),mint);ring.rotation.x=-Math.PI/2;ring.position.y=.024;group.add(ring);
  const tag=new THREE.Group();group.add(tag);
  const backing=new THREE.Mesh(new THREE.BoxGeometry(.30,.23,.023),new THREE.MeshStandardMaterial({color:0xf7e9be,roughness:.60}));tag.add(backing);
  const ink=new THREE.MeshBasicMaterial({color:0x163630});
  for(let i=0;i<10;i++){const w=i%3===0?.016:.007;const bar=new THREE.Mesh(new THREE.BoxGeometry(w,.12,.026),ink);bar.position.x=-.106+i*.023;tag.add(bar);}
  const sample=new THREE.Group();group.add(sample);
  for(const [x,r,w,color] of [[0,.106,.29,0x283c3a],[-.153,.117,.014,0xabb9b3],[.153,.117,.014,0xabb9b3],[0,.109,.045,0xffbb52]]){
    const part=new THREE.Mesh(new THREE.CylinderGeometry(r,r,w,20),new THREE.MeshStandardMaterial({color,roughness:.52}));part.rotation.z=Math.PI/2;part.position.x=x;part.castShadow=true;sample.add(part);
  }
  scene.add(group);group.visible=false;tourMarker={group,ring,tag,sample,time:0};
}
const surveyMarkers=[];
function drawSurvey(ctx,project,compact=false){
  const r=economy.tour.run;if(r?.kind!==4||!goal?.tour)return;
  ctx.save();ctx.lineWidth=compact?1.4:2.5;ctx.strokeStyle='#c9f3ff';ctx.fillStyle='#268cd4';
  for(const s of Tournees.remainingMarks(r)){
    const p=tourSite(s.place),[x,y]=project(p.x,p.z),size=compact?3.5:6;
    ctx.beginPath();ctx.arc(x,y,size,0,2*Math.PI);ctx.fill();ctx.stroke();
  }
  ctx.restore();
}
function updateSurvey(){
  const r=economy.tour.run,sites=r?.kind===4&&goal?.tour?Tournees.remainingMarks(r):[];
  for(let i=0;i<Math.max(sites.length,surveyMarkers.length);i++){
    let g=surveyMarkers[i];if(!sites[i]){g.visible=false;continue;}
    if(!g){
      g=new THREE.Group();const light=new THREE.MeshBasicMaterial({color:0x79deff});
      const shell=new THREE.Mesh(new THREE.CylinderGeometry(.098,.115,.084,16),new THREE.MeshStandardMaterial({color:0x17394a,roughness:.48}));shell.position.y=.044;g.add(shell);
      const lens=new THREE.Mesh(new THREE.SphereGeometry(.077,16,10),light);lens.scale.y=1.2;lens.position.y=.12;g.add(lens);
      const halo=new THREE.Mesh(new THREE.TorusGeometry(.144,.010,6,24),light);halo.rotation.x=Math.PI/2;g.add(halo);
      scene.add(g);surveyMarkers.push(g);
    }
    const p=tourSite(sites[i].place);g.position.set(p.x,p.height,p.z);g.visible=true;
    const u=.5+.5*Math.sin(performance.now()*.004+i);g.children[2].position.y=.19+.12*u;g.children[2].scale.setScalar(.85+.28*u);
  }
}
function updateTourMarker(dt){
  if(!tourMarker)return;updateSurvey();updateDeliveryArrows();const m=tourMarker,step=localTourStep();
  m.group.visible=!!step&&step.action!=='mark'&&evt.cur?.id!=='fire'&&!course.running;if(!m.group.visible)return;
  const target=tourSite(step.place);if(!target){m.group.visible=false;return;}m.time+=dt;m.group.position.set(target.x,0,target.z);
  m.ring.scale.setScalar(1+.1*Math.sin(m.time*4));
  m.sample.visible=step.action==='take';m.sample.position.y=target.height+.10;
  m.tag.visible=!m.sample.visible;m.tag.position.y=target.height+.16+.025*Math.sin(m.time*3);
  m.tag.rotation.y=Math.atan2(camera.position.x-target.x,camera.position.z-target.z);
}

// La magasinière attend le témoin au point de remise et l'emporte après l'échange.
let tourReceiver=null;
function updateReceiver(dt){
  const f=economy.tour,r=f.run,active=isDelivery(r);
  if(!tourReceiver){
    if(!active)return;
    const root=Humain.build({gender:'f',skin:3,hair:0,hairStyle:'pony',vest:0x45a383,helmet:0xf0f0d7});
    scene.add(root);
    tourReceiver={rig:AnimationAtelier.rig(root),blob:blob(.78,.78,.39),serial:-1,time:0,finish:0,phase:0,wins:0,yaw:0,released:false};
  }
  const n=tourReceiver;
  if(active){
    const place=Tournees.steps(r.kind,r.variant).at(-1).place,target=tourSite(place);
    if(n.serial!==f.serial||n.bayX!==target.x||n.bayZ!==target.z){
      n.serial=f.serial;n.bayX=target.x;n.bayZ=target.z;n.wins=f.wins;n.finish=0;n.released=false;
      const side=target.x>4.7?-1:1,forward=target.z>3.7?-1:1;
      const offsets=[[side*.60,forward*.55],[-side*.62,forward*.38],[side*.64,0],[0,-forward*.62]];
      const [dx,dz]=offsets.find(([dx,dz])=>clearAt(target.x+dx,target.z+dz,.24))||offsets[0];
      n.x=target.x+dx;n.z=target.z+dz;n.yaw=Math.atan2(dx,dz);
      n.homeYaw=n.yaw;n.exit=null;
      for(const delta of [Math.PI,2.1,-2.1,1.3,-1.3]){
        const yaw=n.yaw+delta,ex=n.x-1.6*Math.sin(yaw),ez=n.z-1.6*Math.cos(yaw);
        if(clearAt(ex,ez,.25)&&lineFree(n,{x:ex,z:ez},true)){n.exit={yaw,dx:ex-n.x,dz:ez-n.z};break;}
      }
    }
  }else if(!n.released){
    n.released=true;n.success=f.wins>n.wins;
    if(!n.success)n.finish=4;
  }
  if(!active)n.finish+=dt;
  const visible=active||n.finish<3.8;
  n.rig.root.visible=visible;n.blob.visible=visible;if(!visible)return;
  n.time+=dt;
  const carrier=r?.owner,other=carrier&&carrier!==localActorId()?MP.players.get(carrier):null;
  const p=other?.pos||player;
  const close=active&&Tournees.current(f).action==='give'&&Math.hypot(n.x-p.x,n.z-p.z)<2.7;
  const end=!active&&n.success,walk=end&&n.exit?Math.max(0,Math.min(1,(n.finish-.9)/1.65)):0;
  const x=n.x+(n.exit?.dx||0)*walk,z=n.z+(n.exit?.dz||0)*walk;
  const yaw=walk>0?n.exit.yaw:close?Math.atan2(n.x-p.x,n.z-p.z):n.homeYaw;
  n.yaw+=Math.atan2(Math.sin(yaw-n.yaw),Math.cos(yaw-n.yaw))*(1-Math.exp(-7*dt));
  const moving=walk>0&&walk<1;if(moving)n.phase+=.97*dt*Math.PI*2/AnimationAtelier.cycle(0);
  AnimationAtelier.pose(n.rig,{x,y:0,z,yaw:n.yaw,time:n.time,phase:n.phase,move:moving?.82:0,
    carry:end&&n.finish>=.35,gesture:end&&n.finish<.9?'receive':'',gestureT:Math.min(1,n.finish/.9),
    armL:close?[.65,1.05]:null,armR:close?[.7,1.05]:null,
    tool:!close&&!end?'phone':'',look:close?0:.18*Math.sin(n.time*.9)},dt);
  n.blob.position.set(x,.008,z);
}

addEventListener('pagehide',persist);refreshTycoon();startup();
if(invitationSalle){toggleMenu(true);menuTab('mp');}
requestAnimationFrame(animate);

})();

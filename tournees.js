// Les durées sont des secondes de jeu. Une seule tournée est en cours par usine.
const Tournees=(()=>{
  const cards=[
    {name:'Échantillon express',limit:55,pay:65,detail:'Prends le rouleau témoin à l’établi et remets-le au destinataire.'},
    {name:'Traçabilité',limit:55,pay:75,detail:'Scanne deux étiquettes quand le trait entre dans la zone verte.'},
    {name:'Réglage minute',limit:65,pay:90,detail:'Dose le réglage de la borne, puis contrôle son numéro de lot.'}
  ];
  function fresh(){return {serial:0,next:0,run:null,best:[0,0,0],wins:0,stamps:0,boost:0};}
  function steps(kind,variant){
    const step=(place,action)=>({place,action});
    if(kind===0)return [step('bench','take'),step(variant?'inbound':'quay','give')];
    if(kind===1)return [step(variant?'rack':'inbound','scan'),step(variant?'inbound':'quay','scan')];
    return [step(variant?'bench':'guide','adjust'),step(variant?'rack':'desk','scan')];
  }
  const validKind=k=>Number.isInteger(k)&&k>=0&&k<cards.length;
  const validCount=v=>Number.isSafeInteger(v)&&v>=0;
  function restore(data){
    const f=fresh();if(!data)return f;
    if(validCount(data.serial))f.serial=data.serial;
    if(validCount(data.wins))f.wins=data.wins;
    if(Number.isInteger(data.stamps)&&data.stamps>=0&&data.stamps<7)f.stamps=data.stamps;
    if(validKind(data.next))f.next=data.next;
    if(Number.isFinite(data.boost))f.boost=Math.max(0,Math.min(16,data.boost));
    f.best=f.best.map((_,i)=>Number.isFinite(data.best?.[i])?Math.max(0,Math.min(cards[i].limit,data.best[i])):0);
    const r=data.run;
    if(r&&validKind(r.kind)&&[0,1].includes(r.leg)&&Number.isFinite(r.start)&&r.start>=0){
      const owner=typeof r.owner==='string'?r.owner.slice(0,40):'';
      f.run={kind:r.kind,variant:r.variant?1:0,start:r.start,leg:r.kind===0&&!owner?0:r.leg,
        owner:r.kind===0&&r.leg===1?owner:'',perfect:r.perfect===1?1:0};
    }
    return f;
  }
  function start(f,kind,now,token){
    if(f.run||!validKind(kind)||token!==f.serial)return false;
    f.run={kind,variant:f.serial%2,start:now,leg:0,owner:'',perfect:0};
    f.serial++;f.next=(kind+1)%cards.length;return true;
  }
  function current(f){const r=f.run;return r?steps(r.kind,r.variant)[r.leg]:null;}
  function remaining(f,now){return f.run?Math.max(0,cards[f.run.kind].limit-(now-f.run.start)):0;}
  function expire(f,now){if(!f.run||remaining(f,now)>0)return false;f.run=null;return true;}
  function leave(f,who){if(!who||!f.run||f.run.owner!==who)return;f.run.owner='';f.run.leg=0;}
  function band(f){
    const r=f.run,adjust=current(f)?.action==='adjust';
    const center=[.47,.56,.64,.72][(f.serial+(r?.leg||0)*2)%4];
    return {center,width:adjust?.28:.32,period:adjust?1.55:2.4};
  }
  function needle(seconds,adjust,period){
    const u=Math.max(0,seconds)/period;
    return adjust?Math.min(1,u):1-Math.abs(2*(u%1)-1);
  }
  function finishStep(f,now,token,leg,who,value){
    const r=f.run;if(!r||token!==f.serial||leg!==r.leg||!remaining(f,now))return null;
    const action=current(f).action;
    if(action==='give'&&r.owner!==who)return null;
    if(action==='scan'||action==='adjust'){
      if(!Number.isFinite(value)||value<0||value>1)return null;
      const {center,width}=band(f),error=Math.abs(value-center);
      if(error>width/2)return {miss:true};
      if(error<=width*.2)r.perfect++;
    }
    if(leg===0){r.leg=1;if(action==='take')r.owner=who;return {next:true};}
    const seconds=Math.max(.1,Math.round((now-r.start)*10)/10);
    const stamped=f.stamps|(1<<r.kind),variety=stamped===7?60:0;
    f.stamps=variety?0:stamped;
    const reward=cards[r.kind].pay+variety+10*r.perfect+(seconds<cards[r.kind].limit*.5?20:0);
    const record=!f.best[r.kind]||seconds<f.best[r.kind];if(record)f.best[r.kind]=seconds;
    f.wins++;f.boost=16;f.run=null;
    return {reward,variety,seconds,record,kind:r.kind};
  }
  // Avance la production plus vite au premier moteur, puis réduit l'aide à mesure des achats.
  function clock(maxRpm,boost){return (1+4*Math.sqrt(10/maxRpm))*(boost>0?1.5:1);}
  return {cards,fresh,restore,start,current,steps,remaining,expire,leave,band,needle,finishStep,clock};
})();

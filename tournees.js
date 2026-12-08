// Les durées sont des secondes de jeu. Une seule tournée est en cours par usine.
const Tournees=(()=>{
  const cards=[
    {name:'Livrer le petit rouleau',limit:null,pay:65,detail:'Suis les flèches à pied. Le rouleau se prend à l’établi et se dépose tout seul à la réception.'},
    {name:'Traçabilité',limit:55,pay:75,detail:'Scanne deux étiquettes quand le trait entre dans la zone verte.'},
    {name:'Réglage minute',limit:65,pay:90,detail:'Dose le réglage de la borne, puis contrôle son numéro de lot.'},
    {name:'Relais à deux',coop:true,limit:null,pay:160,detail:'Passe le rouleau à un ami, puis laisse-le livrer à la réception. Bonus de 40 € en 35 s ou moins.'},
    {name:'Chasse aux balises',coop:true,limit:null,pay:120,detail:'Répartissez-vous les trois balises bleues. Allumez-les dans l’ordre que vous voulez. Bonus de 30 € en 35 s ou moins.'},
    {name:'Alerte atelier',limit:50,pay:200,special:true,detail:'Relance trois postes dans l’ordre en moins de 50 s. En équipe, un autre joueur doit prendre le poste suivant. Prime si vous finissez en 25 s.'}
  ];
  // Indices ajoutés à la fin : les record/sauvegardes des six tournées précédentes restent valides.
  const side=[
    ['Bobine douteuse','qualite',145,'Contrôle le bord et l’étiquette, puis décide : valider ou mettre en quarantaine.',[['bench','inspect'],['rack','inspect'],['desk','decision']]],
    ['Inventaire du matin','qualite',95,'Vérifie le stock entrant, les casiers et les étiquettes du quai.',[['inbound','inspect'],['rack','scan'],['quay','scan']]],
    ['Échantillon au labo','logistique',90,'Prends un petit rouleau à la réception et apporte-le à l’établi.',[['inbound','take'],['bench','give']]],
    ['Priorité expédition','logistique',100,'Sors un petit rouleau du stock et amène-le au quai.',[['rack','take'],['quay','give']]],
    ['Bon de livraison égaré','logistique',110,'Compare les références au quai, scanne au stock, puis valide la réception.',[['quay','inspect'],['rack','scan'],['inbound','restart']]],
    ['Maintenance préventive','maintenance',145,'Contrôle la machine, ajuste le guide-bande puis fais un essai au pupitre.',[['bench','inspect'],['guide','adjust'],['desk','restart']]],
    ['Capteur capricieux','maintenance',125,'Retrouve le bon lot, règle le guide puis vérifie la lecture au pupitre.',[['inbound','scan'],['guide','adjust'],['desk','scan']]],
    ['Tour de sécurité','maintenance',105,'Contrôle trois zones : réception, guide-bande et quai.',[['inbound','inspect'],['guide','inspect'],['quay','inspect']]],
    ['Double contrôle','qualite',175,'À deux : l’un inspecte le bord, l’autre scanne l’étiquette, puis vous validez au pupitre.',[['bench','inspect'],['rack','scan'],['desk','restart']],true],
    ['Passage de consignes','maintenance',185,'En équipe, alternez à chaque poste : réception, guide, pupitre et quai.',[['inbound','restart'],['guide','adjust'],['desk','scan'],['quay','restart']],true],
    ['Relais de quai','logistique',175,'Un ami prend le rouleau au stock, le passe à un autre, qui livre au quai.',[['rack','take'],['friend','pass'],['quay','give']],true],
    ['Dernier lot du client','qualite',150,'Vérifie le dossier au pupitre, scanne le lot au stock, puis valide le contrôle au quai.',[['desk','inspect'],['rack','scan'],['quay','restart']]]
  ].map(([name,group,pay,detail,route,coop=false])=>({name,group,pay,detail,coop,limit:null,route}));
  cards.push(...side);
  function checks(r){
    const edge=(r.variant===1||r.variant===3),label=(r.variant===2||r.variant===3);
    return {edge,label,verdict:edge||label?'reject':'approve'};
  }
  function clue(r){
    if(r.kind!==6)return 'Vérifie le poste en appuyant sur le bouton.';
    const {edge,label}=checks(r);
    const bord=edge?'bord effiloché':'bord propre',lot=label?'lot différent du bon':'lot conforme';
    return r.leg===0?'Contrôle visuel : '+bord+'.':r.leg===1?'Étiquette : '+lot+'.':'Bilan : '+bord+' · '+lot+'.';
  }
  const delivery=kind=>kind===0||kind===3||cards[kind]?.route?.[0]?.[1]==='take';
  const alternates=kind=>kind===5||kind===14||kind===15;
  function fresh(){return {serial:0,next:0,run:null,best:cards.map(()=>0),wins:0,relays:0,stamps:0,boost:0};}
  function steps(kind,variant){
    const step=(place,action)=>({place,action});
    if(cards[kind]?.route)return cards[kind].route.map(([place,action])=>step(place,action));
    if(kind===4){
      const sites=[['bench','desk','quay'],['quay','rack','inbound'],['bench','inbound','quay'],['rack','desk','inbound']];
      return sites[variant%sites.length].map(place=>step(place,'mark'));
    }
    if(kind===5){
      const sites=[['guide','inbound','desk'],['rack','bench','quay'],['inbound','guide','rack'],['desk','quay','bench']];
      return sites[variant%sites.length].map(place=>step(place,'restart'));
    }
    if(kind===3)return [step('bench','take'),step('friend','pass'),step('inbound','give')];
    if(kind===0)return [step('bench','take'),step(variant?'inbound':'quay','give')];
    if(kind===1)return [step(variant?'rack':'inbound','scan'),step(variant?'inbound':'quay','scan')];
    return [step(variant?'bench':'guide','adjust'),step(variant?'rack':'desk','scan')];
  }
  function remainingMarks(r){return steps(r.kind,r.variant).filter((_,i)=>!(r.mask&(1<<i)));}
  const validKind=k=>Number.isInteger(k)&&k>=0&&k<cards.length;
  const validCount=v=>Number.isSafeInteger(v)&&v>=0;
  function restore(data){
    const f=fresh();if(!data)return f;
    if(validCount(data.serial))f.serial=data.serial;
    if(validCount(data.wins))f.wins=data.wins;
    if(validCount(data.relays))f.relays=data.relays;
    if(Number.isInteger(data.stamps)&&data.stamps>=0&&data.stamps<7)f.stamps=data.stamps;
    if(validKind(data.next)&&data.next<3)f.next=data.next;
    if(Number.isFinite(data.boost))f.boost=Math.max(0,Math.min(16,data.boost));
    f.best=f.best.map((_,i)=>Number.isFinite(data.best?.[i])?Math.max(0,Math.min(cards[i].limit??Number.MAX_SAFE_INTEGER,data.best[i])):0);
    const r=data.run;
    if(r&&validKind(r.kind)&&Number.isInteger(r.leg)&&r.leg>=0&&r.leg<steps(r.kind,0).length&&Number.isFinite(r.start)&&r.start>=0){
      const owner=typeof r.owner==='string'?r.owner.slice(0,40):'',carry=delivery(r.kind);
      f.run={kind:r.kind,variant:r.kind>=4&&Number.isInteger(r.variant)?Math.max(0,Math.min(3,r.variant)):r.variant?1:0,start:r.start,leg:carry&&!owner?0:r.leg,
        owner:carry&&r.leg>0?owner:'',perfect:Number.isInteger(r.perfect)?Math.max(0,Math.min(4,r.perfect)):0};
      if(alternates(r.kind)){f.run.pair=r.pair===true;f.run.lastActor=typeof r.lastActor==='string'?r.lastActor.slice(0,40):'';}
      if(r.kind===6)f.run.wrong=r.wrong===true;
      if(r.kind===4){
        f.run.mask=Number.isInteger(r.mask)&&r.mask>=0&&r.mask<7?r.mask:0;
        f.run.leg=3-remainingMarks(f.run).length;
      }
    }
    return f;
  }
  function start(f,kind,now,token,pair=false){
    if(f.run||!validKind(kind)||token!==f.serial)return false;
    f.run={kind,variant:kind===0?1:kind>=4?f.serial%4:f.serial%2,start:now,leg:0,owner:'',perfect:0};
    if(kind===4)f.run.mask=0;
    if(alternates(kind)){f.run.pair=!!pair;f.run.lastActor='';}
    f.serial++;if(kind<3)f.next=(kind+1)%3;return true;
  }
  function current(f){const r=f.run;return r?(r.kind===4?remainingMarks(r)[0]:steps(r.kind,r.variant)[r.leg]):null;}
  function remaining(f,now){if(!f.run)return 0;const limit=cards[f.run.kind].limit;return limit===null?Infinity:Math.max(0,limit-(now-f.run.start));}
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
    const r=f.run;if(!r||token!==f.serial||(r.kind!==4&&leg!==r.leg)||!remaining(f,now))return null;
    const action=current(f).action;
    if(action==='mark'){
      const i=steps(r.kind,r.variant).findIndex(s=>s.place===value);
      if(i<0||r.mask&(1<<i))return null;
      r.mask|=1<<i;r.leg++;
      if(r.mask!==7)return {next:true,marked:true,count:r.leg};
    }
    if(r.pair&&(!who||r.lastActor===who))return null;
    if(action==='decision'){
      if(!['approve','reject'].includes(value))return null;
      if(value!==checks(r).verdict){r.wrong=true;return {miss:true,diagnostic:true};}
    }
    if(action==='give'&&r.owner!==who)return null;
    if(action==='take'&&!who)return null;
    if(action==='pass'){
      if(!who||who===r.owner)return null;
      r.leg++;r.owner=who;return {next:true,passed:true};
    }
    if(action==='scan'||action==='adjust'){
      if(!Number.isFinite(value)||value<0||value>1)return null;
      const {center,width}=band(f),error=Math.abs(value-center);
      if(error>width/2)return {miss:true};
      if(error<=width*.2)r.perfect++;
    }
    if(action!=='mark'&&r.leg<steps(r.kind,r.variant).length-1){
      r.leg++;
      if(action==='take')r.owner=who;
      if(r.pair)r.lastActor=who;
      return {next:true,restarted:action==='restart'};
    }
    const seconds=Math.max(.1,Math.round((now-r.start)*10)/10);
    const stamped=r.kind>=3?f.stamps:f.stamps|(1<<r.kind),variety=stamped===7?60:0;
    f.stamps=variety?0:stamped;
    const card=cards[r.kind],speedBonus=r.kind===3?(seconds<=35?40:0):r.kind===4?(seconds<=35?30:0):r.kind===5?(seconds<=25?50:0):card.limit&&seconds<card.limit*.5?20:0;
    const reward=(r.wrong?Math.floor(card.pay*.65):card.pay)+variety+10*r.perfect+speedBonus;
    const record=!f.best[r.kind]||seconds<f.best[r.kind];if(record)f.best[r.kind]=seconds;
    f.wins++;if(r.kind===3)f.relays++;f.boost=16;f.run=null;
    return {reward,variety,seconds,record,kind:r.kind,speedBonus};
  }
  // Avance la production plus vite au premier moteur, puis réduit l'aide à mesure des achats.
  function clock(maxRpm,boost){return (1+4*Math.sqrt(10/maxRpm))*(boost>0?1.5:1);}
  return {cards,fresh,restore,start,current,steps,remainingMarks,remaining,expire,leave,band,needle,finishStep,clock,delivery,clue};
})();

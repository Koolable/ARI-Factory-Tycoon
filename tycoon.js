/* Economy and progression — fictional gameplay values, not industrial specifications. */
const Tycoon = (()=>{
  const motors=[
    {name:'M1 · Standard',rpm:10,torque:70,price:0,color:0x68818a},
    {name:'M2 · Performance',rpm:25,torque:150,price:180,color:0x3f83a0},
    {name:'M3 · Turbo',rpm:50,torque:300,price:650,color:0x35a58a},
    {name:'M4 · Industriel',rpm:75,torque:450,price:1800,color:0xd08b39},
    {name:'M5 · Extrême',rpm:100,torque:600,price:4500,color:0x9a6aca}
  ];
  const grades=[
    {name:'Standard',rate:4,bonus:90,price:35,color:0xffffff},
    {name:'Renforcée',rate:7,bonus:160,price:100,color:0x81b9ff},
    {name:'Premium',rate:12,bonus:280,price:230,color:0x84e8b3},
    {name:'Haute résistance',rate:20,bonus:480,price:450,color:0xffbd72},
    {name:'Carbone Pro',rate:35,bonus:850,price:850,color:0xe1b4ff}
  ];
  // Améliorations permanentes à plusieurs niveaux. values[niveau] = effet appliqué.
  const upgrades=[
    {id:'express',name:'Livraison express',detail:'Délai de livraison des bobines',prices:[120,450,1400],values:[4,2.5,1,.3],format:v=>v+' s'},
    {id:'sales',name:'Service commercial',detail:'Prix de vente des bobines',prices:[300,1200,3500],values:[0,.1,.2,.35],format:v=>'+'+Math.round(v*100)+' %'},
    {id:'checks',name:'Équipe qualité',detail:'Prime des contrôles de l’atelier',prices:[200,800],values:[35,60,100],format:v=>v+' €'},
    {id:'guide',name:'Guidage de bande',detail:'Recentrage automatique de la bande pendant l’enroulement',prices:[500,1800],values:[.15,.6,1.5],format:v=>v<.2?'Basique':v<1?'Assisté':'Automatique'},
    {id:'cooling',name:'Refroidissement moteur',detail:'Ralentit l’usure de la machine',prices:[400,1500],values:[1,.75,.5],format:v=>v===1?'Standard':'−'+Math.round((1-v)*100)+' % d’usure'},
    {id:'solar',name:'Panneaux solaires',detail:'Réduit la facture d’électricité',prices:[1200,3500],values:[0,.3,.6],format:v=>'−'+Math.round(v*100)+' %'},
    {id:'insurance',name:'Assurance pannes',detail:'Réduit le coût des réparations',prices:[600,2000],values:[0,.4,.7],format:v=>'−'+Math.round(v*100)+' %'},
    {id:'storage',name:'Extension du stock',detail:'Places dans la zone STOCK',prices:[300,900],values:[3,4,5],format:v=>v+' places'},
    {id:'training',name:'Formation du personnel',detail:'Vitesse de travail des employés',prices:[800,2500],values:[1,1.3,1.6],format:v=>'×'+String(v).replace('.',',')},
    {id:'marketing',name:'Marketing',detail:'Primes des commandes et fréquence des appels',prices:[500,1800],values:[1,1.25,1.5],format:v=>'×'+String(v).replace('.',',')},
    {id:'fleet',name:'Flotte de camions',detail:'Durée d’un aller-retour du camion',prices:[2500,6000],values:[20,12,6],format:v=>v+' s'}
  ];
  // Engins de manutention : speed = vitesse max, accel = reprise/freinage, turn = braquage, load = pénalité due au poids de la bobine.
  // Caractéristiques physiques des engins (valeurs plausibles, simplifiées pour le jeu).
  // mass kg · force N (effort de traction max) · power W · vmax m/s · brake N · steerRate rad/s · maxSteer rad · halfTrack m · cg m (centre de gravité à vide)
  const vehicles=[
    {name:'Transpalette manuel',mass:75,force:450,power:400,vmax:1.4,brake:450,steerRate:2.6,maxSteer:1.45,halfTrack:.26,cg:.25,price:0,color:0xe6a026,detail:'Poussé à la force des bras : une bobine pleine de 1,5 t démarre et s’arrête lentement.'},
    {name:'Transpalette électrique',mass:260,force:1500,power:1100,vmax:1.7,brake:2600,steerRate:3,maxSteer:1.45,halfTrack:.28,cg:.3,price:250,color:0x2f7fd0,detail:'Moteur 1,1 kW et frein électromagnétique : reprise et arrêts francs.'},
    {name:'Gerbeur compact',mass:750,force:3000,power:2400,vmax:2,brake:5500,steerRate:3.2,maxSteer:1.4,halfTrack:.38,cg:.45,price:750,color:0x2fa36b,detail:'Châssis large et lourd : plus stable en virage avec une charge haute.'},
    {name:'Chariot élévateur',mass:2900,force:9500,power:9000,vmax:2.8,brake:18000,steerRate:3.4,maxSteer:1.35,halfTrack:.52,cg:.55,price:1700,color:0xd04a3a,detail:'Contrepoids de 2,9 t : la bobine pèse peu face à l’engin. Attention aux virages rapides.'},
    {name:'Chariot turbo',mass:2400,force:13000,power:16000,vmax:3.6,brake:24000,steerRate:3.9,maxSteer:1.35,halfTrack:.58,cg:.5,price:4000,color:0x8e5ad6,detail:'16 kW, 13 km/h. Très rapide : un virage serré à pleine vitesse fait glisser la bobine.'}
  ];

  // Personnel : chaque employé automatise une partie du cycle. salary = € par minute de jeu.
  const staff=[
    {id:'operator',name:'Régleur',icon:'🧑‍🔧',price:400,salary:6,color:0x3d7fd1,detail:'Lance l’enroulement dès qu’une bobine vide est montée et l’arrête à 100 %.'},
    {id:'buyer',name:'Acheteur',icon:'🧾',price:600,salary:8,color:0x2fa36b,detail:'Commande une bobine vide quand l’atelier n’en a plus (la gamme de la commande en cours, sinon la meilleure abordable).'},
    {id:'sales',name:'Commercial',icon:'💼',price:900,salary:10,color:0x8e5ad6,detail:'Répond au téléphone et accepte les offres réalisables quand il reste de la place.'},
    {id:'tech',name:'Technicien',icon:'🛠️',price:1200,salary:12,color:0xe0a020,detail:'Répare les pannes et fait l’entretien préventif de la machine dès qu’elle s’use.'},
    {id:'driver',name:'Cariste',icon:'🚜',price:1500,salary:15,color:0xd04a3a,detail:'Conduit l’engin tout seul : réception → machine → camion. Il attend si tu bloques le passage.'}
  ];
  const achievements=[
    ...Escouade.niveau({tour:{relays:0,best:[0,0,0,0,0]},shipped:0,contractsDone:0}).map((o,i)=>({id:o.id,name:o.titre,detail:o.cible+' × '+o.unite,reward:o.prime,test:e=>Escouade.niveau(e)[i].actuel>=o.cible})),
    {id:'first',name:'Première vente',detail:'Vendre une bobine',reward:50,test:e=>e.shipped>=1},
    {id:'five',name:'Petite série',detail:'Vendre 5 bobines',reward:150,test:e=>e.shipped>=5},
    {id:'twenty',name:'Production en série',detail:'Vendre 20 bobines',reward:600,test:e=>e.shipped>=20},
    {id:'checks',name:'Rigueur',detail:'Valider 10 contrôles de l’atelier',reward:200,test:e=>e.checksDone>=10},
    {id:'contracts',name:'Client fidèle',detail:'Livrer 5 commandes clients par camion',reward:400,test:e=>e.contractsDone>=5},
    {id:'meters',name:'Kilomètre',detail:'Enrouler 1 000 m de bande',reward:300,test:e=>e.meters>=1000},
    {id:'m3',name:'Turbo',detail:'Posséder le moteur M3',reward:200,test:e=>e.ownedMotor.includes(2)},
    {id:'premium',name:'Montée en gamme',detail:'Vendre une bobine Premium ou mieux',reward:250,test:e=>e.bestGrade>=2},
    {id:'forklift',name:'Cariste',detail:'Posséder le Chariot élévateur',reward:400,test:e=>e.ownedVehicle.includes(3)},
    {id:'turbo',name:'Pilote',detail:'Posséder le Chariot turbo',reward:1200,test:e=>e.ownedVehicle.includes(4)},
    {id:'m5',name:'Pleine puissance',detail:'Posséder le moteur M5',reward:1000,test:e=>e.ownedMotor.includes(4)},
    {id:'carbon',name:'Haut de gamme',detail:'Vendre une bobine Carbone Pro',reward:800,test:e=>e.bestGrade>=4},
    {id:'team',name:'Chef d’atelier',detail:'Embaucher les 5 employés',reward:1500,test:e=>staff.every(s=>e.staff[s.id].hired)},
    {id:'rep5',name:'Fournisseur de référence',detail:'Atteindre 4,8 étoiles de réputation',reward:2000,test:e=>e.rep>=4.8},
    {id:'line2',name:'Expansion',detail:'Acheter la ligne 2',reward:1000,test:e=>e.lines[0].owned},
    {id:'days',name:'Semaine de travail',detail:'Terminer 5 journées',reward:500,test:e=>e.day.n>5},
    {id:'rich',name:'Magnat',detail:'Gagner 25 000 € au total',reward:2000,test:e=>e.earned>=25000}
  ];
  const clients=['Logistique Nord','Carrières du Sud','Agro Distribution','Port Atlantique','Minerai Est','Recyclage Ouest','Céréales Centre','BTP Rhône'];
  // Données physiques de la bobine : bande caoutchouc 20 mm × 800 mm ≈ 19 kg/m, mandrin acier + flasques 60 kg.
  const physics={beltMass:19,coreMass:60,palletMass:25,coreInertia:1.4};
  const key='ari-tycoon-v2';
  const TRUCK_CAPACITY=3,TRUCK_TRIP=20,DAY_LEN=360;
  // Lignes automatiques supplémentaires : achat, durée d'un cycle complet (s).
  const lineDefs=[{name:'Ligne 2',price:6000,cycle:95,rent:4},{name:'Ligne 3',price:15000,cycle:75,rent:6}];
  const breakdowns=[{name:'Courroie déchirée',cost:180},{name:'Roulement grippé',cost:320},{name:'Moteur en surchauffe',cost:480},{name:'Capteur de tension HS',cost:150},{name:'Frein bloqué',cost:260}];
  const finite=v=>Number.isFinite(v)&&v>=0;
  class Economy {
    constructor(){
      this.tour=Tournees.fresh();
      this.workshop={slots:[null,null,null], cargo:null, plan:[0,0,0], layout:[0,0,0], loyal:{}, market:null};
      this.cash=100;this.earned=0;this.shipped=0;this.motor=0;this.grade=0;this.ownedMotor=[0];this.ownedGrade=[0];this.peak=0;this.order=null;
      this.vehicle=0;this.ownedVehicle=[0];this.quality=1;this.levels=Object.fromEntries(upgrades.map(u=>[u.id,0]));this.contractsDone=0;this.checksDone=0;this.meters=0;this.bestSale=0;this.bestGrade=-1;this.done=[];this.playTime=0;
      // Téléphone et camion : offres reçues, commandes acceptées, camion d'expédition.
      this.quest={i:0,n:0,best:null,mask:0};this.stock=[];this.records=[];this.cosmetics=[];this.style={};this.items={repairkit:0};this.boost={coffee:0};this.rep=2.5;this.wear=0;this.broken=null;this.repair=null;this.tips=[];this.history=[];
      this.lines=lineDefs.map(()=>({owned:false,on:true,grade:0,progress:0,loaded:false}));
      this.day={n:1,income:0,wages:0,power:0,rent:0,repairs:0,delivered:0,failed:0,sold:0,breakdowns:0,cashStart:this.cash,repStart:this.rep};
      this.staff=Object.fromEntries(staff.map(s=>[s.id,{hired:false,on:true}]));this.wages=0;
      this.offers=[];this.orders=[];this.truck={state:'dock',timer:0,cargo:[]};this.nextOfferIn=6;this.orderSeq=1;this.ordersFailed=0;this.messages=[];
    }
    get maxRpm(){return motors[this.motor].rpm;}
    get rate(){return grades[this.grade].rate*(1+this.effect('sales'));}
    effect(id){const u=upgrades.find(u=>u.id===id);return u.values[this.levels[id]];}
    credit(n){if(n>0&&Number.isFinite(n)){this.cash+=n;this.earned+=n;this.day.income+=n;}return n;}
    spend(n,kind){const paid=Math.min(this.cash,Math.max(0,n));this.cash-=paid;if(kind)this.day[kind]+=paid;return paid;}
    produce(length){const delta=Math.max(0,length-this.peak);this.meters+=delta;this.peak=Math.max(this.peak,length);return delta*this.rate;}
    value(length,grade=this.grade){return Math.round((length*grades[grade].rate+grades[grade].bonus)*(1+this.effect('sales')));}
    buyReel(i){const item=grades[i];if(!item||this.order||this.cash<item.price)return false;this.cash-=item.price;this.order={grade:i,eta:this.effect('express')};return true;}
    receive(){if(!this.order||this.order.eta>0)return null;const i=this.order.grade;this.order=null;this.quality=1;return i;}
    hire(id){const s=staff.find(s=>s.id===id);if(!s||this.staff[id].hired||this.cash<s.price)return false;this.cash-=s.price;this.staff[id]={hired:true,on:true};this.log('🤝 '+s.name+' embauché.');return true;}
    toggleStaff(id){const st=this.staff[id];if(!st?.hired)return false;st.on=!st.on;return true;}
    working(id){const st=this.staff[id];return !!st&&st.hired&&st.on;}
    get payroll(){return staff.reduce((t,s)=>t+(this.working(s.id)?s.salary:0),0);}
    payWages(dt){const cost=this.payroll*dt/60;if(cost>0)this.wages+=this.spend(cost,'wages');}
    // Charges : loyer (augmente avec les lignes) et électricité (proportionnelle à la vitesse des moteurs).
    get rentRate(){return 3+this.lines.reduce((t,l,i)=>t+(l.owned?lineDefs[i].rent:0),0);}
    powerRate(rpm){return (.5+Math.abs(rpm)*.08+this.lines.filter(l=>l.owned&&l.on&&l.loaded).length*3)*(1-this.effect('solar'));}
    payCharges(dt,rpm){this.spend(this.rentRate*dt/60,'rent');this.spend(this.powerRate(rpm)*dt/60,'power');}
    // Usure de la machine : beaucoup plus rapide à haute vitesse (∝ vitesse²) et avec les gammes lourdes.
    wearTick(dt,rpm){
      if(this.broken||!rpm)return null;
      this.wear=Math.min(100,this.wear+dt*(.04+(Math.abs(rpm)/100)**2*.45)*(1+.1*this.grade)*this.effect('cooling'));
      const risk=this.wear>=100?1:this.wear>60?((this.wear-60)/40)**2*.08*dt:0;
      if(Math.random()<risk){const b=breakdowns[Math.floor(Math.random()*breakdowns.length)];this.broken={name:b.name,cost:Math.round(b.cost*(1+.3*this.motor)*(1-this.effect('insurance')))};this.day.breakdowns++;this.repair=null;this.log('🔧 Panne : '+b.name+' (réparation '+money(this.broken.cost)+').');return this.broken;}
      return null;
    }
    get serviceCost(){return Math.round(this.wear*3+20);}
    startRepair(){if(!this.broken||this.repair||this.cash<this.broken.cost)return false;this.spend(this.broken.cost,'repairs');this.repair={kind:'repair',t:0,total:7};return true;}
    startService(){if(this.broken||this.repair||this.wear<5||this.cash<this.serviceCost)return false;this.spend(this.serviceCost,'repairs');this.repair={kind:'service',t:0,total:4};return true;}
    repairTick(dt,speed=1){
      if(!this.repair)return null;this.repair.t+=dt*speed;if(this.repair.t<this.repair.total)return null;
      const kind=this.repair.kind;this.repair=null;
      if(kind==='repair'){this.log('✅ Machine réparée : '+this.broken.name+'.');this.broken=null;this.wear=Math.min(this.wear,25);}else{this.wear=0;this.log('🛠️ Entretien préventif effectué.');}
      return kind;
    }
    // Lignes automatiques : achètent une bobine vide, l'enroulent, puis la livrent au camion ou au négoce.
    buyLine(i){const d=lineDefs[i],l=this.lines[i];if(!d||l.owned||this.cash<d.price||(i>0&&!this.lines[i-1].owned))return false;this.cash-=d.price;l.owned=true;this.log('🏭 '+d.name+' achetée.');return true;}
    lineTick(dt,capacity){
      const events=[];
      this.lines.forEach((l,i)=>{
        if(!l.owned||!l.on)return;
        const order=this.orders.find(o=>o.id===this.workshop.plan[i+1]);
        if(!l.loaded){
          if(dt<=0)return;
          if(order){
            const waiting=[...this.workshop.slots,this.workshop.cargo].filter(v=>v?.order===order.id).length;
            const running=this.lines.filter(v=>v.loaded&&v.job===order.id).length;
            if(waiting+running>=order.qty-order.loaded)return;
            l.grade=order.grade;
          }
          const price=grades[l.grade].price;
          if(this.cash<price)return;
          this.cash-=price;l.loaded=true;l.progress=0;l.batch=l.grade;l.job=order?.id||0;
          return;
        }
        l.progress=Math.min(1,l.progress+dt/lineDefs[i].cycle);
        if(l.progress<1)return;
        const slot=this.workshop.slots.indexOf(null);
        if(slot<0)return;
        this.workshop.slots[slot]={grade:l.batch??l.grade,length:capacity,order:l.job||0,quality:1};
        l.loaded=false;l.progress=0;events.push({type:'staged',line:i,slot});

      });
      return events;
    }
    // Clôture de la journée : renvoie le bilan et prépare le jour suivant.
    closeDay(){
      const d=this.day,profit=this.cash-d.cashStart,expenses=d.wages+d.power+d.rent+d.repairs,purchases=Math.max(0,d.cashStart+d.income-expenses-this.cash);
      const summary={...d,profit,expenses,purchases,cash:this.cash,repEnd:this.rep};
      this.history.push({day:d.n,cash:Math.round(this.cash),profit:Math.round(profit)});this.history=this.history.slice(-14);
      this.day={n:d.n+1,income:0,wages:0,power:0,rent:0,repairs:0,delivered:0,failed:0,sold:0,breakdowns:0,cashStart:this.cash,repStart:this.rep};
      const m=this.workshop.market;
      if(m&&this.day.n>=m.start+3){
        this.workshop.market=null;this.log('Marché terminé · '+m.done+'/3 livraisons.');
      }
      return summary;
    }
    signMarket(client){
      if(this.workshop.market||!clients.includes(client)||(this.workshop.loyal[client]||0)<3||this.orders.length>=3)return false;
      this.workshop.market={client,start:this.day.n,issued:0,done:0};
      this.marketOrder();return true;
    }
    marketOrder(){
      const m=this.workshop.market;
      if(!m||m.issued===this.day.n||this.orders.length>=3)return;
      const o=this.makeOffer(),day=this.day.n-m.start;
      Object.assign(o,{client:m.client,market:true,grade:Math.min(4,day+1),qty:1,bonus:600+day*250,time:DAY_LEN,total:DAY_LEN});
      this.orders.push(o);m.issued=this.day.n;this.log('Marché · bon du jour pour '+m.client);
    }
    addRep(v){this.rep=Math.max(0,Math.min(5,this.rep+v));}
    get currentOrder(){return this.orders[0]||null;}
    // La bobine pleine part soit dans le camion (si elle correspond à la commande en cours), soit au négoce (−10 %).
    canLoad(g=this.grade){const o=this.currentOrder;return !!o&&this.truck.state==='dock'&&g>=o.grade&&this.truck.cargo.length<TRUCK_CAPACITY;}
    ship(length){const r=this.deliver(this.grade,length,this.quality);this.peak=0;this.quality=1;return r;}
    deliver(grade,length,quality,source=''){
      const full=Math.round(this.value(length,grade)*quality),o=this.currentOrder,load=this.canLoad(grade);
      const price=load?full:Math.round(full*.9);let bonus=0,done=null;
      if(load){
        o.loaded++;this.truck.cargo.push(grade);
        if(o.loaded>=o.qty){bonus=o.bonus;done=o;this.orders.shift();this.contractsDone++;this.day.delivered++;this.truck.state='away';this.truck.timer=this.effect('fleet');
          if(clients.includes(o.client))this.workshop.loyal[o.client]=(this.workshop.loyal[o.client]||0)+1;
          const market=this.workshop.market;
          if(o.market&&market?.client===o.client&&++market.done===3){bonus+=1500;this.log('Marché honoré · prime finale de 1 500 €');}
          const early=o.time>(o.total||o.time)*.5;this.addRep(.2+(early?.1:0));
          this.log('✅ '+o.client+' : commande livrée, prime '+money(o.bonus)+'.');}
        else this.log('🚚 '+(source?source+' : ':'')+'bobine chargée pour '+o.client+' ('+o.loaded+'/'+o.qty+').');
      }else this.log('🏷️ '+(source?source+' : ':'')+'bobine '+grades[grade].name+' vendue au négoce : '+money(price)+'.');
      this.shipped++;this.day.sold++;this.bestSale=Math.max(this.bestSale,price+bonus);this.bestGrade=Math.max(this.bestGrade,grade);
      this.credit(price+bonus);
      return {price,bonus,quality,loaded:load,done,order:o};
    }
    log(text){this.messages.unshift({t:this.playTime,text});this.messages.length=Math.min(this.messages.length,40);}
    makeOffer(){
      let top=0;grades.forEach((g,i)=>{if(g.price<=Math.max(100,this.cash*.6))top=i;});
      const grade=Math.min(4,Math.max(0,top-1+Math.floor(Math.random()*3)+(this.rep>=4?1:0)));
      const qty=Math.min(3,1+Math.floor(Math.random()*Math.min(3,1+this.contractsDone/2+(this.rep>=3.5?1:0))));
      const used=new Set([...this.offers,...this.orders].map(o=>o.client));const free=clients.filter(c=>!used.has(c));
      const client=(free.length?free:clients)[Math.floor(Math.random()*(free.length||clients.length))];
      const perReel=(240+2400/this.maxRpm)*(1.15-.06*this.rep),time=Math.round(qty*perReel+150);
      return {id:this.orderSeq++,client,grade,qty,loaded:0,bonus:Math.round(qty*(grades[grade].bonus*1.1+grades[grade].price*.6)*(1+.12*(qty-1))*(.6+.2*this.rep)*this.effect('marketing')),time,total:time,expires:120};
    }
    rushOffer(){
      if([...this.offers,...this.orders].some(o=>o.rush))return null;
      const o={id:this.orderSeq++,client:'URGENT · Hôpital Nord',grade:0,qty:1,loaded:0,bonus:900,time:300,total:300,expires:90,rush:true};
      this.offers.unshift(o);this.log('🚨 Commande urgente : Hôpital Nord, 1 bobine Standard en 5 min.');return o;
    }
    accept(id){const i=this.offers.findIndex(o=>o.id===id);if(i<0||this.orders.length>=3)return false;const [o]=this.offers.splice(i,1);this.orders.push(o);this.log('📝 Commande acceptée : '+o.client+', '+o.qty+' × '+grades[o.grade].name+'.');return true;}
    refuse(id){const i=this.offers.findIndex(o=>o.id===id);if(i<0)return false;const [o]=this.offers.splice(i,1);this.log('✖️ Offre refusée : '+o.client+'.');return true;}
    // Avance le temps du téléphone et du camion ; renvoie les événements à afficher.
    tickLogistics(dt){
      const events=[];
      this.marketOrder();
      for(const o of [...this.offers]){o.expires-=dt;if(o.expires<=0){this.offers.splice(this.offers.indexOf(o),1);this.addRep(-.05);this.log('⌛ Offre expirée : '+o.client+'.');events.push({type:'offerExpired',order:o});}}
      this.nextOfferIn-=dt;
      if(this.nextOfferIn<=0){
        this.nextOfferIn=(55-5*this.rep+Math.random()*40)/this.effect('marketing');
        if(this.offers.length<3&&this.orders.length<3){const o=this.makeOffer();this.offers.push(o);this.log('📞 '+o.client+' demande '+o.qty+' × '+grades[o.grade].name+(o.grade<4?' ou mieux':'')+'.');events.push({type:'offer',order:o});}
      }
      for(const o of [...this.orders]){
        o.time-=dt;
        if(o.time<=0){
          const first=o===this.orders[0];this.orders.splice(this.orders.indexOf(o),1);this.ordersFailed++;this.day.failed++;this.addRep(-.6);
          const penalty=Math.min(this.cash,Math.round(o.bonus*.2));this.cash-=penalty;
          this.log('❌ Délai dépassé pour '+o.client+' : pénalité '+money(penalty)+'.');events.push({type:'failed',order:o,penalty});
          if(first&&this.truck.cargo.length&&this.truck.state==='dock'){this.truck.state='away';this.truck.timer=this.effect('fleet');}
        }
      }
      if(this.truck.state==='away'){this.truck.timer-=dt;if(this.truck.timer<=0){this.truck={state:'dock',timer:0,cargo:[]};this.log('🚛 Le camion est de retour à quai.');events.push({type:'truckBack'});}}
      return events;
    }
    upgrade(id){const u=upgrades.find(u=>u.id===id);if(!u)return false;const lvl=this.levels[id],price=u.prices[lvl];if(price===undefined||this.cash<price)return false;this.cash-=price;this.levels[id]++;return true;}
    equipVehicle(i){const item=vehicles[i];if(!item)return false;if(!this.ownedVehicle.includes(i)){if(this.cash+1e-8<item.price)return false;this.cash-=item.price;this.ownedVehicle.push(i);}this.vehicle=i;return true;}
    equip(i){const item=motors[i];if(!item)return false;if(!this.ownedMotor.includes(i)){if(this.cash+1e-8<item.price)return false;this.cash-=item.price;this.ownedMotor.push(i);}this.motor=i;return true;}
    // Débloque les objectifs atteints et renvoie ceux qui viennent de l'être.
    checkAchievements(){const fresh=achievements.filter(a=>!this.done.includes(a.id)&&a.test(this));for(const a of fresh){this.done.push(a.id);this.credit(a.reward);}return fresh;}
    restore(data){
      if(!data)return;
      this.tour=Tournees.restore(data.tour);
      for(const k of ['cash','earned','shipped','peak','contractsDone','checksDone','meters','bestSale','playTime'])if(finite(data[k]))this[k]=data[k];
      if(Number.isFinite(data.quality))this.quality=Math.max(.4,Math.min(1,data.quality));
      if(Number.isInteger(data.bestGrade)&&data.bestGrade>=-1&&data.bestGrade<grades.length)this.bestGrade=data.bestGrade;
      if(Array.isArray(data.ownedMotor))this.ownedMotor=[...new Set([0,...data.ownedMotor.filter(i=>Number.isInteger(i)&&motors[i])])];
      if(this.ownedMotor.includes(data.motor))this.motor=data.motor;
      if(Array.isArray(data.ownedVehicle))this.ownedVehicle=[...new Set([0,...data.ownedVehicle.filter(i=>Number.isInteger(i)&&vehicles[i])])];
      if(this.ownedVehicle.includes(data.vehicle))this.vehicle=data.vehicle;
      if(grades[data.grade])this.grade=data.grade;
      if(data.order&&grades[data.order.grade]&&Number.isFinite(data.order.eta))this.order={grade:data.order.grade,eta:Math.max(0,Math.min(4,data.order.eta))};
      if(data.levels)for(const u of upgrades){const l=data.levels[u.id];if(Number.isInteger(l)&&l>=0&&l<u.values.length)this.levels[u.id]=l;}
      const order=o=>o&&grades[o.grade]&&typeof o.client==='string'&&[o.id,o.qty,o.loaded,o.bonus,o.time,o.expires].every(finite)?{id:o.id,client:o.client.slice(0,40),grade:o.grade,qty:Math.min(3,Math.max(1,o.qty|0)),loaded:o.loaded|0,bonus:o.bonus,time:o.time,total:finite(o.total)?o.total:o.time,expires:o.expires,rush:!!o.rush,market:!!o.market}:null;
      if(Array.isArray(data.offers))this.offers=data.offers.map(order).filter(Boolean).slice(0,3);
      if(Array.isArray(data.orders))this.orders=data.orders.map(order).filter(Boolean).slice(0,3);
      for(const k of ['nextOfferIn','orderSeq','ordersFailed'])if(finite(data[k]))this[k]=data[k];
      this.orderSeq=Math.max(this.orderSeq,1+Math.max(0,...this.offers.map(o=>o.id),...this.orders.map(o=>o.id)));
      const t=data.truck;if(t&&(t.state==='dock'||t.state==='away')&&finite(t.timer)&&Array.isArray(t.cargo))this.truck={state:t.state,timer:Math.min(TRUCK_TRIP,t.timer),cargo:t.cargo.filter(g=>grades[g]).slice(0,TRUCK_CAPACITY)};
      if(data.staff)for(const s of staff){const v=data.staff[s.id];if(v&&typeof v.hired==='boolean')this.staff[s.id]={hired:v.hired,on:v.on!==false};}
      if(finite(data.wages))this.wages=data.wages;
      if(data.quest&&finite(data.quest.i)&&finite(data.quest.n))this.quest={i:data.quest.i|0,n:data.quest.n,best:finite(data.quest.best)?data.quest.best:null,mask:finite(data.quest.mask)?data.quest.mask|0:0};
      if(Array.isArray(data.stock))this.stock=data.stock.filter(x=>x&&grades[x.g]&&finite(x.q)).slice(0,5).map(x=>({g:x.g,q:Math.min(1,Math.max(.4,x.q))}));
      if(Array.isArray(data.cosmetics))this.cosmetics=data.cosmetics.filter(c=>typeof c==='string').slice(0,30);
      if(data.style&&typeof data.style==='object')for(const k of ['helmet','vest','cart'])if(typeof data.style[k]==='string'&&this.cosmetics.includes(data.style[k]))this.style[k]=data.style[k];
      if(data.items&&finite(data.items.repairkit))this.items.repairkit=Math.min(9,data.items.repairkit|0);
      if(data.boost&&finite(data.boost.coffee))this.boost.coffee=Math.min(180,data.boost.coffee);
      if(Array.isArray(data.records))this.records=data.records.filter(r=>r&&finite(r.t)&&finite(r.hits)).slice(0,5);
      if(finite(data.rep))this.rep=Math.min(5,data.rep);if(finite(data.wear))this.wear=Math.min(100,data.wear);
      if(data.broken&&typeof data.broken.name==='string'&&finite(data.broken.cost))this.broken={name:data.broken.name.slice(0,40),cost:data.broken.cost};
      if(data.repair&&['repair','service'].includes(data.repair.kind)&&finite(data.repair.t)&&finite(data.repair.total))this.repair={kind:data.repair.kind,t:data.repair.t,total:data.repair.total};
      if(this.repair?.kind==='repair'&&!this.broken)this.repair=null;
      if(Array.isArray(data.tips))this.tips=data.tips.filter(t=>typeof t==='string').slice(0,30);
      if(Array.isArray(data.history))this.history=data.history.filter(h=>h&&[h.day,h.cash].every(finite)&&Number.isFinite(h.profit)).slice(-14);
      if(Array.isArray(data.lines))data.lines.slice(0,lineDefs.length).forEach((l,i)=>{if(l&&typeof l.owned==='boolean')this.lines[i]={owned:l.owned,on:l.on!==false,grade:grades[l.grade]?l.grade:0,progress:finite(l.progress)?Math.min(1,l.progress):0,loaded:!!l.loaded,batch:grades[l.batch]?l.batch:l.grade,job:finite(l.job)?l.job:0};});
      const d=data.day;if(d&&finite(d.n)&&d.n>=1){for(const k of Object.keys(this.day))if(Number.isFinite(d[k]))this.day[k]=d[k];}else this.day={...this.day,n:Math.floor(this.playTime/DAY_LEN)+1,cashStart:this.cash,repStart:this.rep};
      const w=data.workshop;
      if(w){
        const pack=v=>v&&Number.isInteger(v.grade)&&grades[v.grade]&&finite(v.length)?{grade:v.grade,length:v.length,quality:finite(v.quality)?Math.min(1,v.quality):1,order:finite(v.order)?v.order:0}:null;
        this.workshop.slots=[0,1,2].map(i=>pack(w.slots?.[i]));
        this.workshop.cargo=pack(w.cargo);
        this.workshop.plan=[0,1,2].map(i=>finite(w.plan?.[i])?w.plan[i]:0);
        this.workshop.layout=[0,1,2].map(i=>Number.isInteger(w.layout?.[i])&&w.layout[i]>=0&&w.layout[i]<=525?w.layout[i]:0);
        for(const c of clients)if(finite(w.loyal?.[c]))this.workshop.loyal[c]=Math.floor(w.loyal[c]);
        const m=w.market;
        if(m&&clients.includes(m.client)&&[m.start,m.issued,m.done].every(finite))this.workshop.market={client:m.client,start:m.start,issued:m.issued,done:m.done};
      }
      if(Array.isArray(data.messages))this.messages=data.messages.filter(m=>m&&typeof m.text==='string'&&finite(m.t)).slice(0,40).map(m=>({t:m.t,text:m.text.slice(0,140)}));
      if(Array.isArray(data.done))this.done=data.done.filter(id=>achievements.some(a=>a.id===id));
      // Anciennes sauvegardes : les objectifs déjà remplis sont validés sans prime rétroactive.
      else this.done=achievements.filter(a=>a.test(this)).map(a=>a.id);
    }
  }
  function read(){try{return JSON.parse(localStorage.getItem(key));}catch{return null;}}
  function save(data){try{localStorage.setItem(key,JSON.stringify(data));return true;}catch{return false;}}
  const MONEY_FMT=new Intl.NumberFormat('fr-FR',{style:'currency',currency:'EUR',maximumFractionDigits:0});
  const money=n=>MONEY_FMT.format(n); // formateur réutilisé : il était recréé à chaque affichage
  return {motors,grades,upgrades,vehicles,staff,physics,achievements,lineDefs,DAY_LEN,TRUCK_CAPACITY,TRUCK_TRIP,Economy,read,save,money,key};
})();

/* Petits sons synthétisés (aucun fichier audio). */
const Sfx = (()=>{
  let ctx=null,hum=null,humGain=null,filter=null,muted=false,volume=1;
  try{const st=JSON.parse(localStorage.getItem('ari-tycoon-settings')||'{}');if(Number.isFinite(st.volume))volume=Math.max(0,Math.min(1,st.volume));}catch{}
  try{muted=localStorage.getItem('ari-tycoon-muted')==='1';}catch{}
  function audio(){
    if(muted)return null;
    if(!ctx){const A=window.AudioContext||window.webkitAudioContext;if(!A)return null;try{ctx=new A();}catch{return null;}}
    if(ctx.state==='suspended')ctx.resume();
    return ctx;
  }
  function tone(freq,dur=.12,type='sine',vol=.12,delay=0,slide=0){
    const a=audio();if(!a)return;
    const t=a.currentTime+delay,o=a.createOscillator(),g=a.createGain();
    o.type=type;o.frequency.setValueAtTime(freq,t);if(slide)o.frequency.exponentialRampToValueAtTime(freq*slide,t+dur);
    vol*=volume;if(vol<=.0002)return;
    g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(vol,t+.01);g.gain.exponentialRampToValueAtTime(.0001,t+dur);
    o.connect(g).connect(a.destination);o.start(t);o.stop(t+dur+.02);
  }
  const sounds={
    click:()=>tone(660,.06,'triangle',.07),
    cash:()=>{tone(988,.12,'square',.06);tone(1319,.28,'square',.06,.08);},
    bonus:()=>{[523,659,784,1047].forEach((f,i)=>tone(f,.22,'triangle',.09,i*.08));},
    arrive:()=>{tone(440,.12,'sine',.1);tone(660,.2,'sine',.1,.1);},
    error:()=>tone(180,.18,'sawtooth',.06,0,.7),
    load:()=>tone(220,.35,'triangle',.08,0,1.6),
    full:()=>{tone(784,.15,'sine',.1);tone(784,.15,'sine',.1,.2);},
    thud:()=>{tone(90,.22,'sine',.22,0,.45);tone(160,.08,'square',.05);},
    warn:()=>tone(1200,.07,'square',.035),
    step:()=>tone(95+Math.random()*30,.05,'triangle',.035,0,.6),
    jump:()=>tone(260,.16,'sine',.06,0,1.9),
    land:()=>{tone(80,.16,'sine',.14,0,.5);tone(140,.05,'square',.03);},
    ring:()=>{for(let i=0;i<3;i++){tone(1318,.09,'sine',.07,i*.22);tone(1568,.09,'sine',.07,i*.22+.1);}},
    sms:()=>{tone(1568,.08,'sine',.07);tone(2093,.12,'sine',.07,.09);},
    truck:()=>{tone(70,.9,'sawtooth',.05,0,1.3);tone(110,.9,'sawtooth',.03,0,1.2);},
    alarm:()=>{for(let i=0;i<4;i++)tone(i%2?620:880,.18,'square',.06,i*.2);},
    repair:()=>{tone(523,.1,'triangle',.08);tone(784,.18,'triangle',.08,.1);},
    knock:()=>tone(150+Math.random()*60,.07,'triangle',.07,0,.7),
    cone:()=>{tone(520,.06,'square',.03,0,.6);tone(260,.12,'triangle',.05,.04,.7);},
    checkpoint:()=>{tone(880,.08,'sine',.08);tone(1320,.12,'sine',.07,.07);},
    pickup:()=>{[988,1319,1760].forEach((f,i)=>tone(f,.12,'sine',.07,i*.06));},
    start:()=>{tone(440,.12,'square',.05);tone(440,.12,'square',.05,.3);tone(880,.25,'square',.06,.6);},
    quest:()=>{[523,659,784,1047,1319].forEach((f,i)=>tone(f,.25,'triangle',.09,i*.09));},
    clank:()=>{tone(220+Math.random()*180,.25,'square',.012,0,.6);tone(1400+Math.random()*600,.08,'sine',.01,.02);},
    beep:()=>tone(1050,.12,'square',.025),
    siren:()=>{for(let i=0;i<6;i++)tone(i%2?600:900,.25,'sawtooth',.035,i*.26);},
    power:()=>tone(300,.8,'sawtooth',.06,0,.2),
    punch:()=>{tone(140,.12,'square',.09,0,.5);tone(90,.18,'sine',.12,.02,.6);},
    swing:()=>tone(700,.12,'sine',.03,0,.4),
    ko:()=>{[880,740,620,520].forEach((f,i)=>tone(f,.14,'triangle',.05,.15+i*.12));},
    slide:()=>{tone(180+Math.random()*80,.22,'sawtooth',.012,0,1.4);},
    horn:()=>{tone(392,.32,'square',.045);tone(494,.32,'square',.04);}
  };
  function play(name){try{sounds[name]?.();}catch{}}
  // Ronronnement du moteur, proportionnel à la vitesse de la bobine.
  function motor(rpm,max){
    if(muted||!ctx){if(humGain&&ctx)humGain.gain.setTargetAtTime(0,ctx.currentTime,.05);return;}
    if(!hum){
      hum=ctx.createOscillator();hum.type='sawtooth';filter=ctx.createBiquadFilter();filter.type='lowpass';filter.frequency.value=300;
      humGain=ctx.createGain();humGain.gain.value=0;hum.connect(filter).connect(humGain).connect(ctx.destination);hum.start();
    }
    const k=Math.min(1,Math.abs(rpm)/Math.max(10,max));
    humGain.gain.setTargetAtTime(rpm?(.015+.03*k)*volume:0,ctx.currentTime,.08);
    hum.frequency.setTargetAtTime(45+110*k,ctx.currentTime,.08);filter.frequency.setTargetAtTime(220+600*k,ctx.currentTime,.08);
  }
  // Ambiance d'usine : bruit brun filtré en boucle (ronronnement de la halle).
  let amb=null,musicTimer=null,step=0;
  function ambient(on){
    const a=on&&!muted?audio():ctx;if(!a)return;
    if(on&&!muted&&!amb){const len=a.sampleRate*3,buf=a.createBuffer(1,len,a.sampleRate),d=buf.getChannelData(0);let l=0;for(let i=0;i<len;i++){l=(l+.02*(Math.random()*2-1))/1.02;d[i]=l*3.2;}
      const src=a.createBufferSource();src.buffer=buf;src.loop=true;const f=a.createBiquadFilter();f.type='lowpass';f.frequency.value=380;const g=a.createGain();g.gain.value=0;src.connect(f).connect(g).connect(a.destination);src.start();amb={g};}
    if(amb)amb.g.gain.setTargetAtTime(on&&!muted?.055*volume:0,a.currentTime,.6);
  }
  // Musique générative douce (gamme pentatonique), désactivable.
  function music(on){
    if(musicTimer){clearInterval(musicTimer);musicTimer=null;}
    if(!on)return;
    const scale=[220,247,294,330,392,440,494,587],bass=[110,98,123,82];
    musicTimer=setInterval(()=>{if(muted||!ctx)return;step++;
      if(step%2===0)tone(scale[(step*3+Math.floor(step/8))%scale.length],.35,'triangle',.022);
      if(step%8===0)tone(bass[Math.floor(step/8)%bass.length],1.6,'sine',.03);
      if(step%4===2&&Math.random()<.5)tone(scale[Math.floor(Math.random()*scale.length)]*2,.2,'sine',.012);},260);
  }
  function setMuted(m){muted=m;try{localStorage.setItem('ari-tycoon-muted',m?'1':'0');}catch{}if(m&&humGain&&ctx)humGain.gain.setTargetAtTime(0,ctx.currentTime,.03);if(!m)audio();}
  return {play,motor,ambient,music,unlock:audio,setMuted,get muted(){return muted;},get volume(){return volume;},set volume(v){volume=Math.max(0,Math.min(1,v));}};
})();

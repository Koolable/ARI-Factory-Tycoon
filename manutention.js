// Le point de référence du transpalette se trouve au milieu des fourches.
class Manutention {
  constructor() {
    this.cart={x:4.55,z:-4.3,yaw:Math.PI};
    this.speed=0;
    this.turnRate=0;
    this.wheelPhase=0;
    this.driving=false;
    this.location='machine';
    this.ground=null;
    this.transfer=null;
    this.tier=0;
    this.spec=null; // Engin choisi dans la boutique de véhicules (masse, effort, puissance…).
    this.steer=0;this.crr=.008;this.impact=0;this.lateral=0;this.tip=0;
  }
  get tillerAngle(){return -this.steer*(this.tier===2?.40:.64);}
  handle(c=this.cart) {
    // Sur les transpalettes, les pieds accompagnent légèrement le déplacement du timon.
    const walking=this.tier<2,turn=this.tillerAngle;
    const x=walking?.47*Math.sin(turn):0;
    const z=walking?1.43-.24*(1-Math.cos(turn)):this.tier===2?1.23:1.18;
    const sn=Math.sin(c.yaw),cs=Math.cos(c.yaw);
    return {x:c.x+x*cs+z*sn,z:c.z-x*sn+z*cs,yaw:c.yaw+(walking?.55*turn:this.tier===2?.14*turn:0)};
  }
  driverPose(){
    return {...this.handle(),y:0,air:false,drive:true,seated:this.tier>=3,platform:this.tier===2,
      steer:this.steer,backward:this.speed<-.08,grips:this.grips};
  }
  atDock() {
    const {x,z}=this.cart;
    return x>=1.9&&x<=3.35&&Math.abs(z)<=1.05;
  }
  inReach(p) {
    const h=this.handle();
    return Math.hypot(p.x-h.x,p.z-h.z)<1.15;
  }
  nearPallet() {
    return this.ground&&Math.hypot(this.cart.x-this.ground.x,this.cart.z-this.ground.z)<.83;
  }
  toggle(p,clear) {
    if(this.transfer)return;
    if(this.driving){if(!this.rolling){this.driving=false;this.turnRate=this.speed=0;}return;}
    const h=this.handle();
    if(!this.inReach(p)||!clear(h.x,h.z,.22))return;
    Object.assign(p,h);this.driving=true;
  }
  get rolling(){return Math.abs(this.speed)>.035||Math.abs(this.turnRate)>.10;}
  move(p,throttle,turn,dt,depth,load,braking=false,precision=false){
    if(!(dt>0))return;
    const c=this.cart,v=this.spec,mass=v.mass+load.mass;
    const wheelbase=[1.11,1.14,1.23,1.45,1.48][this.tier];
    const u=this.speed,gravity=9.81;
    const steerLimit=v.maxSteer/(1+.38*(Math.abs(u)/v.vmax)**2);
    const targetSteer=-turn*steerLimit,delta=targetSteer-this.steer;
    this.steer+=Math.sign(delta)*Math.min(Math.abs(delta),v.steerRate*dt);
    const top=precision?Math.min(.48,v.vmax):v.vmax;
    const target=braking?0:throttle*top*(throttle<0?.65:1)*(1-.30*Math.abs(Math.sin(this.steer)));
    const reversing=u*target<0,goal=reversing?0:target;
    const slowing=braking||reversing||Math.abs(goal)<Math.abs(u);
    const resistance=this.crr*mass*gravity;
    const effort=slowing?v.brake*(braking?1.55:throttle?1:.62)+resistance
      :Math.min(v.force,v.power/Math.max(.25,Math.abs(u)))-resistance;
    // Une charge posée sur les fourches limite aussi le démarrage des engins les plus puissants.
    const loadFactor=1-.38*load.mass/mass;
    const brakeLimit=(braking?4:throttle?3:1.75)*loadFactor;
    const acceleration=Math.min(slowing?brakeLimit:2.6*loadFactor,Math.max(0,effort)/mass);
    const next=u+Math.sign(goal-u)*Math.min(Math.abs(goal-u),acceleration*dt);
    const travel=(u+next)*dt/2,axle=.49;
    const dYaw=travel*Math.sin(this.steer)/wheelbase,mid=c.yaw+dYaw/2;
    const forward=travel*Math.cos(this.steer),yaw=c.yaw+dYaw;
    const dx=-Math.sin(mid)*forward+axle*(Math.sin(yaw)-Math.sin(c.yaw));
    const dz=-Math.cos(mid)*forward+axle*(Math.cos(yaw)-Math.cos(c.yaw));
    const overlap=t=>depth(c.x+dx*t,c.z+dz*t,c.yaw+dYaw*t);
    let fraction=1;
    if(travel!==0&&overlap(1)>0){
      const start=overlap(0);
      // Une ancienne sauvegarde ou un changement d'engin peut commencer en contact.
      if(start===0||overlap(1)>=start-1e-8){
        let lo=0,hi=1;
        for(let i=0;i<9;i++){const m=(lo+hi)/2;if(overlap(m)<=start+1e-9)lo=m;else hi=m;}
        fraction=lo;this.impact=Math.max(this.impact,Math.abs(u));
      }
    }
    c.x+=fraction*dx;c.z+=fraction*dz;c.yaw+=fraction*dYaw;
    this.speed=fraction<1?0:next;
    this.turnRate=fraction*dYaw/dt;
    this.wheelPhase-=fraction*travel/.085;
    this.lateral=Math.abs(this.speed*Math.cos(this.steer)*this.turnRate)+axle*this.turnRate**2;
    const cg=(load.mass*load.height+v.mass*v.cg)/mass;
    this.tip=load.mass>25?this.lateral/Math.min(gravity*v.halfTrack/Math.max(.2,cg),.35*gravity):0;
    Object.assign(p,this.handle());
  }
  start(to,reel) {
    if(this.transfer||!(this.driving||this.autopilot)||this.rolling||reel.moving)return false;
    const from=this.location;
    if(to==='machine'&&(from!=='cart'||!this.atDock()))return false;
    if(to==='cart'&&!(from==='machine'&&this.atDock()||from==='ground'&&this.nearPallet()))return false;
    if(to==='ground'&&from!=='cart')return false;
    if(to==='ground')this.ground={...this.cart};
    this.speed=this.turnRate=0;
    this.transfer={from,to,t:0};return true;
  }
  tick(dt) {
    if(!this.transfer)return;
    this.transfer.t=Math.min(1,this.transfer.t+dt/.95);
    if(this.transfer.t===1){
      this.location=this.transfer.to;
      if(this.location!=='ground')this.ground=null;
      this.transfer=null;
    }
  }
  pose(where,radius) {
    if(where==='machine')return {x:0,y:1.25,z:0,yaw:0};
    const c=where==='ground'?this.ground:this.cart;
    return {...c,y:(where==='ground' ? .19 : .31)+Math.max(.30,radius)};
  }
  cargoPose(radius) {
    if(!this.transfer)return this.pose(this.location,radius);
    const {from,to,t}=this.transfer,a=this.pose(from,radius),b=this.pose(to,radius);
    const k=t*t*(3-2*t),angle=Math.atan2(Math.sin(b.yaw-a.yaw),Math.cos(b.yaw-a.yaw));
    return {x:a.x+(b.x-a.x)*k,y:a.y+(b.y-a.y)*k+Math.sin(k*Math.PI)*(from==='machine'||to==='machine' ? .25 : .05)*((this.tier??0)>=2?3:1),z:a.z+(b.z-a.z)*k,yaw:a.yaw+angle*k};
  }
  build(scene,model) {
    // Repère local : fourches vers -z, timon / poste de conduite vers +z.
    const mat=(color,o={})=>new THREE.MeshStandardMaterial({color,roughness:o.r??.55,metalness:o.m??.2,...(o.e?{emissive:o.e,emissiveIntensity:o.ei??1}:{}) ,...(o.t?{transparent:true,opacity:o.t,depthWrite:false}:{})});
    const add=(parent,geo,material,x,y,z,rx=0,ry=0,rz=0)=>{
      const mesh=new THREE.Mesh(geo,material);mesh.position.set(x,y,z);mesh.rotation.set(rx,ry,rz);mesh.castShadow=mesh.receiveShadow=true;parent.add(mesh);return mesh;
    };
    const B=(w,h,d)=>new THREE.BoxGeometry(w,h,d),C=(rt,rb,h,s=20)=>new THREE.CylinderGeometry(rt,rb,h,s);
    const box=(parent,w,h,d,x,y,z,color)=>add(parent,B(w,h,d),mat(color,{r:.63,m:.15}),x,y,z);
    const cart=this.body=new THREE.Group(),wood=this.wood=new THREE.Group(),cargo=this.cargo=new THREE.Group();
    scene.add(cart,wood,cargo);
    this.wheels=[];this.kit=[];this.paintable=[];this.lamps=[];
    const paint=mat(0xe6a026,{r:.34,m:.32});this.paintable.push(paint);
    const steel=mat(0x3c4447,{r:.45,m:.6}),dark=mat(0x1e2426,{r:.7,m:.1}),chrome=mat(0xd3d9dc,{r:.18,m:.95}),rubber=mat(0x1b1f20,{r:.9,m:0});
    // Pièce optionnelle : visible seulement pour certains engins (0 manuel … 4 turbo).
    const only=(tiers,mesh)=>{mesh.userData.tiers=tiers;this.kit.push(mesh);return mesh;};
    // Fourches en acier avec pointes biseautées et galets de charge.
    for(const x of [-.26,.26]){
      add(cart,B(.16,.06,1.2),steel,x,.1,-.02);
      add(cart,B(.16,.04,.16),steel,x,.09,-.68,.35,0,0);
      add(cart,B(.012,.061,1.0),paint,x+.074*Math.sign(x),.1,0);
      for(const z of [-.49,.62]){
        const wheel=add(cart,C(.075,.075,.10,22),rubber,x,.075,z,0,0,Math.PI/2);this.wheels.push(wheel);
        add(wheel,C(.04,.04,.102,12),chrome,0,0,0);
      }
    }
    if(typeof AmbianceAtelier!=='undefined'){
      rubber.bumpMap=AmbianceAtelier.motif('pneu');rubber.bumpScale=.002;rubber.roughnessMap=rubber.bumpMap;
    }
    // Châssis / capot arrondi + bandes de sécurité jaune/noir.
    add(cart,B(.72,.22,.34),paint,0,.2,.6);
    add(cart,C(.17,.17,.72,24,1,false),paint,0,.31,.6,0,0,Math.PI/2).scale.set(1,1,.9);
    for(let i=0;i<6;i++)add(cart,B(.11,.07,.01),i%2?dark:mat(0xf2c230),-.30+i*.12,.17,.775,0,0,.5);
    const logo=document.createElement('canvas');logo.width=256;logo.height=96;const g=logo.getContext('2d');
    g.fillStyle='#ffc255';g.fillRect(0,0,256,96);g.fillStyle='#162227';g.font='900 64px sans-serif';g.textAlign='center';g.fillText('ARI',128,72);
    const badgeMap=new THREE.CanvasTexture(logo);badgeMap.encoding=THREE.sRGBEncoding;badgeMap.anisotropy=4;
    const decal=new THREE.MeshStandardMaterial({map:badgeMap,roughness:.48,metalness:.1});
    for(const x of [-.361,.361])add(cart,new THREE.PlaneGeometry(.22,.08),decal,x,.22,.6,0,Math.sign(x)*Math.PI/2,0);
    // Roue motrice / directrice centrale.
    this.steerHub=new THREE.Group();this.steerHub.position.set(0,.1,.66);cart.add(this.steerHub);
    this.wheels.push(add(this.steerHub,C(.1,.1,.09,24),rubber,0,0,0,0,0,Math.PI/2));

    // ---- Engins à conducteur accompagnant (0, 1, 2) : timon ----
    const walker=[0,1,2];
    const tiller=this.tiller=only(walker,new THREE.Group());
    tiller.position.set(0,.32,.66);cart.add(tiller);
    add(tiller,C(.025,.025,.86,12),steel,0,.40,.17,.36);
    add(tiller,B(.2,.09,.11),paint,0,.78,.34);
    const bar=add(tiller,C(.022,.022,.50,16),rubber,0,.81,.38,0,0,Math.PI/2);
    // Chaque repère est enfant de la pièce tenue. Son axe X suit le tube.
    const grip=(parent,side,x,y,z)=>{
      const node=new THREE.Object3D();node.name=side===1?'gripL':'gripR';
      node.position.set(x,y,z);parent.add(node);return node;
    };
    this.barGrips=[1,-1].map(side=>{
      const sleeve=add(bar,C(.025,.025,.13,16),dark,0,-side*.183,0);
      const node=grip(sleeve,side,0,0,0);
      node.rotation.set(.72,0,-Math.PI/2,'ZYX');
      return node;
    });
    only([0],add(cart,C(.045,.045,.22,16),chrome,0,.44,.6));
    only([0],add(cart,C(.06,.06,.04,16),steel,0,.56,.6));
    // Électrique et gerbeur : bloc batterie, écran, arrêt d'urgence.
    only([1,2],add(cart,B(.6,.28,.28),paint,0,.46,.6));
    only([1,2],add(cart,B(.62,.03,.3),dark,0,.61,.6));
    only([1,2],add(tiller,B(.12,.05,.012),mat(0x58ff8c,{e:0x2bd66a,ei:1.2}),0,.81,.284));
    only([1,2],add(tiller,C(.028,.028,.03,14),mat(0xe0332a,{e:0x700000}),.07,.84,.29,Math.PI/2,0,0));
    // Gerbeur : plateforme conducteur rabattable + bras de protection.
    only([2],add(cart,B(.56,.04,.42),dark,0,.12,1.2));
    for(const x of [-.31,.31]){only([2],add(cart,B(.04,.04,.42),paint,x,.62,1.2));only([2],add(cart,B(.04,.5,.04),paint,x,.38,1.0));}

    // ---- Mât de levage (gerbeur, élévateur, turbo) ----
    const masted=[2,3,4];
    for(const x of [-.5,.5]){
      only(masted,add(cart,B(.08,1.95,.1),steel,x,1.04,.42));
      only(masted,add(cart,B(.03,1.6,.03),dark,x*.92,1.0,.35));          // chaîne
      only(masted,add(cart,C(.05,.05,.04,14),chrome,x*.92,1.82,.35,0,0,Math.PI/2)); // poulie
    }
    for(const y of [.95,2.0])only(masted,add(cart,B(1.08,.08,.1),steel,0,y,.42));
    this.carriage=only(masted,add(cart,B(.98,.16,.08),mat(0x23292b,{r:.5,m:.5}),0,.3,.36));
    only(masted,add(cart,C(.03,.03,1.3,10),chrome,.36,.8,.48));          // vérin

    // ---- Chariots à conducteur porté (3, 4) : cabine ----
    const rider=[3,4];
    this.rearHubs=[];
    for(const x of [-.42,.42]){
      const hub=only(rider,new THREE.Group());hub.position.set(x,.22,1.43);cart.add(hub);
      const wheel=add(hub,C(.22,.22,.13,24),rubber,0,0,0,0,0,Math.PI/2);
      add(wheel,C(.12,.12,.14,16),steel,0,0,0);
      add(wheel,B(.15,.012,.026),chrome,0,Math.sign(x)*.075,0);
      this.rearHubs.push({hub,wheel});
    }
    only(rider,add(cart,B(.84,.14,.9),dark,0,.28,1.12));                         // plancher
    only(rider,add(cart,B(.86,.62,.4),paint,0,.56,1.55));                         // contrepoids
    only(rider,add(cart,C(.2,.2,.86,20),paint,0,.87,1.55,0,0,Math.PI/2)).scale.set(1,.6,1);
    if(typeof AmbianceAtelier!=='undefined'){
      only(rider,add(cart,new THREE.PlaneGeometry(.76,.33),AmbianceAtelier.plaqueEngin(),0,.60,1.753));
      const reflect=mat(0xc84931,{r:.31,m:.16,e:0xa83826,ei:.20});
      for(const x of [-.35,.35])only(rider,add(cart,B(.1,.05,.018),reflect,x,.84,1.729));
    }
    const seat=mat(0x323d42,{r:.82,m:.04});
    if(typeof AmbianceAtelier!=='undefined'){seat.bumpMap=AmbianceAtelier.motif('siege');seat.bumpScale=.003;}
    only(rider,add(cart,B(.44,.09,.4),seat,0,.62,1.2));          // siège
    only(rider,add(cart,B(.44,.42,.08),seat,0,.86,1.39,-.12,0,0));
    only(rider,add(cart,C(.03,.03,.5,10),steel,0,.78,.84,-.5,0,0));                // colonne de direction
    const columnTop=only(rider,new THREE.Group());columnTop.position.set(0,1.02,.76);
    columnTop.rotation.x=-.95;cart.add(columnTop);
    const wheel=this.steeringWheel=add(columnTop,new THREE.TorusGeometry(.15,.02,12,36),dark,0,0,0);
    add(wheel,C(.039,.039,.037,16),steel,0,0,0,Math.PI/2);
    for(const angle of [Math.PI/6,5*Math.PI/6,-Math.PI/2]){
      add(wheel,B(.123,.012,.014),steel,.083*Math.cos(angle),.083*Math.sin(angle),0,0,0,angle);
    }
    const crown=add(wheel,new THREE.TorusGeometry(.15,.0225,12,5,.15),mat(0xe9a323,{r:.7,m:.08}),0,0,0);
    crown.rotation.z=Math.PI/2-.075;
    this.wheelGrips=[1,-1].map(side=>{
      const angle=side===1?Math.PI/12:Math.PI-Math.PI/12;
      const node=grip(wheel,side,.15*Math.cos(angle),.15*Math.sin(angle),0);
      node.rotation.set(Math.PI/2,0,angle+Math.PI/2,'ZXY');
      return node;
    });
    only(rider,add(cart,B(.5,.28,.2),dark,0,.48,.8));                             // tableau de bord
    only(rider,add(cart,B(.14,.06,.012),mat(0x7fd1ff,{e:0x2a90d0,ei:1.1}),0,.63,.70));
    for(const x of [-.4,.4])for(const z of [.6,1.42])only(rider,add(cart,B(.06,1.75,.06),steel,x,1.15,z));
    only(rider,add(cart,B(.88,.06,.9),steel,0,2.04,1.01));
    for(let i=0;i<5;i++)only(rider,add(cart,B(.04,.02,.86),dark,-.32+i*.16,2.08,1.01));
    // Gyrophare orange + phares + « blue spot » de sécurité projeté devant l'engin.
    const beacon=this.beacon=only(rider,new THREE.Group());beacon.position.set(.3,2.13,1.35);cart.add(beacon);
    add(beacon,C(.05,.06,.03,16),dark,0,0,0);
    const lampMat=mat(0xffa21f,{e:0xff8a00,ei:1.5,t:.92});this.beaconMat=lampMat;
    add(beacon,C(.045,.045,.09,16),lampMat,0,.06,0);
    add(beacon,B(.012,.07,.05),dark,.035,.06,0);
    for(const x of [-.4,.4])this.lamps.push(only(rider,add(cart,B(.1,.07,.04),mat(0xfff6c8,{e:0xfff0b0,ei:1.6}),x,1.62,.56)));
    const spotMat=new THREE.MeshBasicMaterial({color:0x3aa8ff,transparent:true,opacity:.55,depthWrite:false});this.spotMat=spotMat;
    const spot=only(rider,new THREE.Mesh(new THREE.CircleGeometry(.32,32),spotMat));spot.rotation.x=-Math.PI/2;spot.position.set(0,.012,-2.1);cart.add(spot);

    // ---- Turbo : aileron, néons sous caisse, échappements, bande de course ----
    only([4],add(cart,B(1.0,.04,.22),paint,0,2.2,1.5,.12,0,0));
    for(const x of [-.36,.36])only([4],add(cart,B(.03,.14,.05),dark,x,2.13,1.5));
    this.neon=only([4],add(cart,B(.8,.012,1.5),new THREE.MeshBasicMaterial({color:0xc06bff,transparent:true,opacity:.6,depthWrite:false}),0,.015,.2));
    for(const x of [-.22,.22])only([4],add(cart,C(.035,.04,.16,12),chrome,x,.35,1.78,Math.PI/2,0,0));
    only([4],add(cart,B(.14,.625,.405),mat(0xffffff,{r:.4}),0,.56,1.55));

    // Palette bois.
    for(const x of [-.44,0,.44])for(const z of [-.41,0,.41])box(wood,.12,.12,.15,x,.068,z,0x91663f);
    for(let i=-2;i<=2;i++)box(wood,.995,.05,.17,0,.15,i*.205,0xba935e);
    for(const z of [-.25,.25])box(wood,.85,.12,.10,0,.226,z,0x946d42).rotation.x=Math.sign(z)*.35;
    this.rot=model.getObjectByName('rot');this.belt=model.getObjectByName('belt');
    this.copy=this.rot.clone(true);this.copy.position.set(0,0,0);cargo.add(this.copy);
    const marker=new THREE.Mesh(new THREE.RingGeometry(.70,.73,48),new THREE.MeshBasicMaterial({color:0xefb746,side:THREE.DoubleSide}));
    marker.rotation.x=-Math.PI/2;marker.position.set(2.6,.008,0);scene.add(marker);
    if(this.spec)this.setVehicle(this.spec,this.tier??0);
  }
  setVehicle(spec,tier){
    this.spec=spec;this.tier=tier;
    this.grips=tier>=3?this.wheelGrips:this.barGrips;
    if(!this.paintable)return;
    for(const m of this.paintable)m.color.setHex(spec.color);
    for(const m of this.kit)m.visible=m.userData.tiers.includes(tier);
    if(this.beaconMat)this.beaconMat.color.setHex(tier===4?0x7a5cff:0xffa21f),this.beaconMat.emissive.setHex(tier===4?0x6a3cff:0xff8a00);
  }
  paint(radius){
    const c=this.cart,installed=this.location==='machine'&&!this.transfer;
    this.body.position.set(c.x,0,c.z);this.body.rotation.y=c.yaw;
    this.tiller.rotation.y=this.tillerAngle;this.steeringWheel.rotation.z=this.steer*.72;
    // Le tablier du mât suit la hauteur de la charge pendant les transferts.
    if(this.carriage?.visible){const lift=this.transfer?Math.max(0,this.cargoPose(radius).y-.31-Math.max(.3,radius)):0;this.carriage.position.y+=((.3+lift)-this.carriage.position.y)*.25;}
    // Gyrophare tournant, phares et blue spot qui pulsent quand l'engin est conduit.
    const now=performance.now()/1000,on=this.driving;
    if(this.beacon){this.beacon.rotation.y=on?now*7:this.beacon.rotation.y;this.beaconMat.emissiveIntensity=on?1.2+Math.sin(now*14)*.8:.15;}
    if(this.spotMat)this.spotMat.opacity=on?.4+.2*Math.sin(now*6):0;
    if(this.neon)this.neon.material.opacity=on?.45+.2*Math.sin(now*3):.15;
    for(const l of this.lamps)l.material.emissiveIntensity=on?1.6:.1;
    for(const {hub,wheel} of this.rearHubs){
      hub.rotation.y=-this.steer;
      wheel.rotation.set(0,-this.wheelPhase*.085/.22,Math.PI/2,'ZYX');
    }
    this.steerHub.rotation.y=-this.steer;
    for(const wheel of this.wheels)wheel.rotation.set(0,-this.wheelPhase,Math.PI/2,'ZYX');
    this.rot.visible=installed;this.belt.visible=installed;
    this.cargo.visible=!installed&&this.location!=='none';
    if(this.cargo.visible){
      const p=this.cargoPose(radius);
      this.cargo.position.set(p.x,p.y,p.z);this.cargo.rotation.y=p.yaw;
      this.copy.rotation.copy(this.rot.rotation);
    }
    const t=this.transfer;
    const groundMove=t&&(t.from==='ground'||t.to==='ground');
    const base=groundMove?this.cargoPose(radius):(this.location==='ground'?this.ground:c);
    this.wood.visible=this.location!=='none';
    const lift=groundMove?base.y-(.19+Math.max(.30,radius)):this.location==='ground'?0:.12;
    this.wood.position.set(base.x,lift,base.z);this.wood.rotation.y=base.yaw;
  }
}

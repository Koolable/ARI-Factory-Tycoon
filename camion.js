// Camion porteur à plateau garé au quai d'expédition (derrière la zone, côté +z).
// Repère local : origine = arrière du plateau, l'avant du camion vers +z (porte du mur du fond).
class Camion {
  constructor(scene,origin={x:3.8,z:5.45}){
    this.origin=origin;this.wheels=[];this.cargoCount=null;this.elapsed=0;
    this.indicators=null;
    const g=this.group=new THREE.Group();g.position.set(origin.x,0,origin.z);scene.add(g);
    const mat=(color,o={})=>new THREE.MeshStandardMaterial({color,roughness:o.r??.55,metalness:o.m??.25,...(o.e?{emissive:o.e,emissiveIntensity:o.ei??1}:{})});
    const add=(parent,geo,m,x,y,z,rx=0,ry=0,rz=0)=>{const mesh=new THREE.Mesh(geo,m);mesh.position.set(x,y,z);mesh.rotation.set(rx,ry,rz);mesh.castShadow=mesh.receiveShadow=true;parent.add(mesh);return mesh;};
    const B=(w,h,d)=>new THREE.BoxGeometry(w,h,d),C=(r,h,s=24)=>new THREE.CylinderGeometry(r,r,h,s);
    const body=mat(0x1f4f7a,{r:.4,m:.35}),steel=mat(0x3b4347,{r:.5,m:.6}),dark=mat(0x1b2022,{r:.8,m:.1}),chrome=mat(0xd3d9dc,{r:.15,m:.95}),orange=mat(0xe58a2a,{r:.5}),glass=mat(0x1b2a33,{r:.08,m:.6});
    // Châssis et plateau.
    for(const x of [-.45,.45])add(g,B(.18,.28,6.3),steel,x,.92,3.1);
    add(g,B(2.45,.16,4.7),mat(0x4a3a2a,{r:.85,m:0}),0,1.15,2.35);
    for(const x of [-1.2,1.2]){add(g,B(.06,.26,4.7),mat(0xf2c230,{r:.5}),x,1.12,2.35);}
    for(let z=.35;z<4.6;z+=1.1)for(const x of [-1.2,1.2])add(g,B(.07,.85,.07),orange,x,1.65,z);
    add(g,B(2.45,1.5,.12),steel,0,1.98,4.66);                        // ridelle avant
    add(g,B(2.4,.12,.12),dark,0,.55,-.05);                            // pare-cycliste arrière
    this.indicators=mat(0xffad31,{e:0xf4891a,ei:.4});
    for(const x of [-.95,.95]){add(g,B(.28,.12,.04),mat(0xff3020,{e:0xd01000,ei:.9}),x,.75,-.07);add(g,B(.12,.12,.04),this.indicators,x*.72,.75,-.07);}
    // Roues : tandem arrière + essieu avant, avec ailes.
    const wheel=(x,z)=>{
      const pivot=new THREE.Group();pivot.position.set(x,.5,z);g.add(pivot);this.wheels.push(pivot);
      add(pivot,C(.5,.36),dark,0,0,0,0,0,Math.PI/2);
      add(pivot,C(.26,.37,16),chrome,0,0,0,0,0,Math.PI/2);
      for(let i=0;i<6;i++){const a=i*Math.PI/3;add(pivot,C(.033,.035,6),steel,Math.sign(x)*.192,.18*Math.cos(a),.18*Math.sin(a),0,0,Math.PI/2);}
    };
    for(const z of [.9,2.0])for(const x of [-1.0,1.0])wheel(x,z);
    for(const x of [-1.0,1.0]){wheel(x,5.35);add(g,B(.42,.06,2.3),dark,x,1.05,1.45);}
    // Cabine.
    add(g,B(2.4,2.6,1.75),body,0,2.45,5.55);
    add(g,B(2.42,.5,1.77),mat(0xf2f4f2,{r:.4}),0,3.95,5.55);              // déflecteur de toit
    add(g,B(2.2,1.0,.04),glass,0,2.95,6.44);                              // pare-brise
    for(const x of [-1.21,1.21]){add(g,B(.04,.8,.9),glass,x,3.05,5.75);add(g,B(.08,.36,.06),dark,x*1.12,3.0,6.3);}
    add(g,B(2.3,.5,.1),chrome,0,1.4,6.45);add(g,B(1.4,.7,.05),dark,0,2.05,6.45);
    for(const x of [-.85,.85])add(g,B(.36,.16,.05),mat(0xfff6d0,{e:0xfff0c0,ei:.8}),x,1.72,6.46);
    add(g,C(.08,1.6,14),chrome,1.0,3.3,4.62);                              // échappement
    for(const x of [-1.21,1.21])add(g,B(.04,.5,1.2),mat(0x1b2022),x,1.6,5.4);
    // Logo « ARI TRANSPORTS » sur les portières et sur la ridelle.
    const c=document.createElement('canvas');c.width=512;c.height=160;const x2=c.getContext('2d');
    x2.fillStyle='#1f4f7a';x2.fillRect(0,0,512,160);x2.fillStyle='#ffc255';x2.fillRect(18,28,150,104);x2.fillStyle='#162227';x2.font='900 76px sans-serif';x2.fillText('ARI',26,108);
    x2.fillStyle='#fff';x2.font='800 54px sans-serif';x2.fillText('TRANSPORTS',182,100);
    const logo=new THREE.MeshStandardMaterial({map:new THREE.CanvasTexture(c),roughness:.5});
    for(const x of [-1.215,1.215])add(g,new THREE.PlaneGeometry(1.5,.47),logo,x,2.25,5.4,0,Math.sign(x)*Math.PI/2,0);
    add(g,new THREE.PlaneGeometry(2.0,.62),logo,0,2.1,4.595,0,Math.PI,0);
    // Bobines chargées (3 emplacements) avec cales en bois.
    this.slots=[];
    for(const z of [.8,2.3,3.8]){
      const s=new THREE.Group();s.position.set(0,1.23,z);g.add(s);s.visible=false;
      for(const dz of [-.55,.55])add(s,B(1.0,.14,.2),mat(0xb08a5a,{r:.9,m:0}),0,.07,dz);
      add(s,C(.71,.8,32),mat(0x24282a,{r:.85,m:0}),0,.74,0,0,0,Math.PI/2);
      const capMat=mat(0xa6afb2,{r:.35,m:.6});s.userData.cap=capMat;
      AmbianceAtelier.flasque(capMat);
      for(const x of [-.42,.42])add(s,C(.74,.04,32),capMat,x,.74,0,0,0,Math.PI/2);
      add(s,C(.2,.9,16),chrome,0,.74,0,0,0,Math.PI/2);
      add(s,new THREE.TorusGeometry(.72,.02,6,32,Math.PI),orange,0,.74,0,0,Math.PI/2,0); // sangle
      s.userData.slotZ=z;this.slots.push(s);
    }
    // Quai : niveleur, butoirs, feu de quai, porte sectionnelle ouverte dans le mur du fond.
    const dock=this.dock=new THREE.Group();scene.add(dock);
    const d=(geo,m,x,y,z)=>add(dock,geo,m,origin.x+x,y,origin.z+z);
    d(B(2.6,.04,.45),steel,0,.02,-.2);
    for(let i=0;i<7;i++)d(B(.37,.045,.08),i%2?dark:mat(0xf2c230),-1.11+i*.37,.03,-.44);
    for(const x of [-1.4,1.4])d(B(.3,.45,.18),dark,x,.5,-.05);
    d(C(.04,2.4,10),steel,-1.65,1.2,-.1);
    this.redLight=mat(0xff3b30,{e:0xff1a10,ei:.1});this.greenLight=mat(0x3ad46b,{e:0x20c050,ei:.1});
    d(new THREE.SphereGeometry(.09,16,12),this.redLight,-1.65,2.5,-.1);d(new THREE.SphereGeometry(.09,16,12),this.greenLight,-1.65,2.25,-.1);
    d(B(3.0,4.6,.04),new THREE.MeshBasicMaterial({color:0x10171a}),0,2.3,6.42);
    for(const x of [-1.58,1.58])for(let i=0;i<9;i++)d(B(.14,.5,.03),i%2?dark:mat(0xf2c230),x,.25+i*.5,6.4);
    this.offset=0;
  }
  // truck = état du camion dans l'économie ; colors = couleurs des gammes.
  update(dt,truck,colors,trip,cart){
    this.elapsed+=dt;
    const clamp=n=>Math.max(0,Math.min(1,n)),smooth=n=>n*n*(3-2*n);
    const away=truck.state==='away',age=away?Math.max(0,trip-truck.timer):0;
    const depart=Math.min(3,trip*.39),back=Math.min(4,trip*.44);
    const offset=away?13*Math.min(smooth(clamp((age-.65)/depart)),smooth(clamp(truck.timer/back))):0;
    this.offset=offset;this.group.position.z=this.origin.z+offset;this.group.visible=offset<12.5;
    for(const w of this.wheels)w.rotation.x=offset/.50;
    this.indicators.emissiveIntensity=away&&offset<11?(Math.sin(this.elapsed*9)>0?2.1:.12):.28;
    const cargo=away&&age>=depart+.65?[]:truck.cargo;
    this.slots.forEach((s,i)=>{
      const slot=s.userData;s.visible=i<cargo.length;
      if(!s.visible){slot.lift=null;return;}
      if(cart&&this.cargoCount!==null&&i>=this.cargoCount){
        slot.lift={t:0,x:cart.x-this.group.position.x,z:cart.z-this.group.position.z,yaw:Math.atan2(Math.sin(cart.yaw),Math.cos(cart.yaw))};
      }
      const c=colors[cargo[i]];slot.cap.color.setHex(c===0xffffff?0xa6afb2:c);
      if(slot.lift){
        const lift=slot.lift;lift.t+=dt;
        const u=clamp(lift.t/.88),v=smooth(u);
        s.position.set(lift.x*(1-v),.16+1.07*v+.35*Math.sin(Math.PI*u),lift.z+(slot.slotZ-lift.z)*v);
        s.rotation.set(0,lift.yaw*(1-v),.035*Math.sin(Math.PI*2*u));
        if(u===1)slot.lift=null;
      }else{s.position.set(0,1.23,slot.slotZ);s.rotation.set(0,0,0);}
    });
    this.cargoCount=cargo.length;
    this.greenLight.emissiveIntensity=away?.05:1.6;
    this.redLight.emissiveIntensity=away?(Math.sin(this.elapsed*8)>0?1.6:.2):.05;
  }
}

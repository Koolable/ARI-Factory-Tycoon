
// Coordinates in metres, as in the GLB. The reel and the two guides share the X axis.
const Reel = (() => {
  const tau = 2 * Math.PI;
  const thickness = .020, half = thickness / 2, width = .80;
  const core = .200, inner = core + half, full = .75172 - half;
  const pitch = (thickness + .00015) / tau;
  const drum = {y:1.25, z:0};
  const brake = {y:.78, z:-2.15, r:.12 + half};
  const entry = {y:.42, z:-2.75, r:.08 + half};
  const floor = {y:half + .004 + .20, z:-3.40, r:.20};
  const floorEnd = -12.25; // End of the visible feed bay.
  const rpmEmpty = 10, rpmFull = 1;
  const acceleration = 8, braking = 14;  // tr/min par seconde
  const radiansPerRpmSecond = tau / 60;
  const spiralStep = tau / 96, maxSweep = (full - inner) / pitch;

  function primitive(r) {
    return (r * Math.hypot(r, pitch) + pitch * pitch * Math.asinh(r / pitch)) / (2 * pitch);
  }
  const startLength = primitive(inner);
  const arcLength = r => primitive(r) - startLength;
  const capacity = arcLength(full);

  // The straight span touches each guide on its upper tangent. For the floor
  // bend the signed radius is negative since the belt leaves its underside.
  function tangent(from, to, rFrom, rTo) {
    const dy = to.y - from.y, dz = to.z - from.z;
    return Math.asin((rFrom - rTo) / Math.hypot(dz, dy)) - Math.atan2(dy, dz);
  }
  const brakeIn = tangent(entry, brake, entry.r, brake.r);
  const entryIn = tangent(floor, entry, -floor.r, entry.r);

  function station(center, radius, angle, normal = angle) {
    return {y:center.y + radius * Math.cos(angle), z:center.z + radius * Math.sin(angle), normal};
  }
  function coilStation(sweep) {
    const r = inner + pitch * sweep;
    return {y:r * Math.cos(sweep), z:-r * Math.sin(sweep),
      normal:-sweep + Math.atan2(pitch, r), material:arcLength(r)};
  }

  function shaftAngle(radius) {
    const lead = Math.atan2(pitch, radius);
    const contact = tangent(brake, drum, brake.r, radius * Math.cos(lead)) - lead;
    return contact + (radius - inner) / pitch;
  }
  const emptyAngle = shaftAngle(inner), fullAngle = shaftAngle(full);

  class Motion {
    constructor() {
      this.length = 0;
      this.rpm = 0;
      this.direction = 0;
      this.velocity = 0;
      this.update();
    }
    get setpoint() {
      // Un court palier à chaque extrémité laisse tourner la bobine au régime annoncé.
      const fill = Math.max(0, Math.min(1, (this.length / capacity - .01) / .98));
      const blend = fill * fill * (3 - 2 * fill);
      return rpmEmpty + (rpmFull - rpmEmpty) * blend;
    }
    get moving() {
      return this.direction !== 0 || this.rpm !== 0;
    }
    get percent() {
      if (this.length===0) return 0;
      if (this.length===capacity) return 100;
      return Math.max(1,Math.min(99,Math.round(100*this.length/capacity)));
    }
    can(direction) {
      return (direction >= 0 || this.length > 0) && (direction <= 0 || this.length < capacity);
    }
    command(direction, immediate = false) {
      if (!this.can(direction)) return;
      this.direction = direction;
      if (immediate && direction === 0) {
        this.rpm = 0;
        this.velocity = 0;
      }
    }
    advance(dt) {
      if (!this.moving || !(dt > 0)) return false;
      const target = this.direction * this.setpoint;
      const rate = this.direction ? (this.accel ?? acceleration) : (this.brakeRate ?? braking);
      const ramp = Math.min(dt, Math.abs(target - this.rpm) / rate);
      const next = ramp === dt ? this.rpm + Math.sign(target - this.rpm) * rate * ramp : target;
      const turn = ((this.rpm + next) * ramp / 2 + target * (dt - ramp)) * radiansPerRpmSecond;
      const angle = this.angle + turn;
      const start = this.length;
      this.rpm = next;
      if (angle <= emptyAngle || angle >= fullAngle) {
        this.length = angle <= emptyAngle ? 0 : capacity;
        this.rpm = 0;
        if (!this.can(this.direction)) this.direction = 0;
      } else {
        // Le point de tangence sur la bobine change à mesure qu’elle grossit.
        // On impose l'angle de l'arbre puis on en déduit la longueur de bande.
        let radius = this.radius + pitch * turn;
        for (let i = 0; i < 3; i++) radius += pitch * (angle - shaftAngle(radius));
        this.length = Math.max(0, Math.min(capacity, arcLength(radius)));
      }
      this.update();
      this.velocity = (this.length - start) / dt;
      if (!this.moving) this.velocity = 0;
      return true;
    }
    update() {
      // Inverser la longueur de la spirale sans dérive d’angle entre deux images.
      let r = Math.sqrt(inner * inner + 2 * pitch * this.length);
      for (let i = 0; i < 2; i++) r -= (arcLength(r) - this.length) * pitch / Math.hypot(r, pitch);
      this.radius = Math.max(inner, Math.min(full, r));
      this.sweep = (this.radius - inner) / pitch;
      const lead = Math.atan2(pitch, this.radius);
      this.guideAngle = tangent(brake, drum, brake.r, this.radius * Math.cos(lead));
      this.contact = this.guideAngle - lead;
      // The clamp is fixed at local angle zero. Its angle also drives the square shaft.
      this.angle = this.contact + this.sweep;
      this.route = this.freeSpan();
    }
    freeSpan() {
      const first = station(drum, this.radius, this.contact, this.guideAngle);
      first.material = this.length;
      const route = [first];
      const push = p => {
        const last = route[route.length - 1];
        p.material = last.material + Math.hypot(p.y - last.y, p.z - last.z);
        route.push(p);
      };
      function arc(center, radius, from, to) {
        for (let i=0; i<=8; i++) push(station(center, radius, from + (to-from)*i/8));
      }
      arc(brake, brake.r, this.guideAngle, brakeIn);
      arc(entry, entry.r, brakeIn, entryIn);
      arc(floor, -floor.r, entryIn, 0);
      push({y:floor.y-floor.r,z:floorEnd,normal:0});

      // At the last turns the real free end passes over the guides and reaches
      // the drum. Beyond the workshop only the visible stretch is rendered.
      for (let i=1; i<route.length; i++) {
        const end = route[i];
        if (end.material <= capacity) continue;
        const start = route[i-1];
        const f = Math.max(0, (capacity-start.material)/(end.material-start.material));
        if (f === 0) { route.length = i; break; }
        route[i] = {y:start.y+(end.y-start.y)*f,z:start.z+(end.z-start.z)*f,
          normal:start.normal+(end.normal-start.normal)*f,material:capacity};
        route.length = i+1;
        break;
      }
      return route;
    }
  }

  function rubberMaterial() {
    // Surface tread across the first part of the atlas, textile plies across the last.
    const size = 256, data = new Uint8Array(size*size*4);
    let seed = 193;
    for (let y=0; y<size; y++) for (let x=0; x<size; x++) {
      seed = (Math.imul(seed,1664525) + 1013904223) >>> 0;
      const u=x/size, v=y/size, grain=(seed>>>28)-7;
      let rgb;
      if (u < .875) {
        const groove = (y + Math.round(38*Math.abs(u-.43))) % 17 < 2;
        const splice = Math.abs(v-.22-.11*u)<.005;
        const mark = u>.055 && u<.165 && Math.abs(v-.61-.22*u)<.013;
        const shade=57+grain-(groove?8:0)+(splice?21:0);
        rgb=mark?[163+grain,158+grain,124+grain]:[shade,shade+3,shade+4];
      } else {
        const t=(u-.875)/.125;
        const ply=Math.abs(t-.34)<.067||Math.abs(t-.65)<.065;
        const shade=(ply?116:57)+grain;
        rgb=[shade+3,shade+2,shade];
      }
      const i=(y*size+x)*4;
      data[i]=rgb[0];data[i+1]=rgb[1];data[i+2]=rgb[2];data[i+3]=255;
    }
    const map=new THREE.DataTexture(data,size,size,THREE.RGBAFormat);
    map.encoding=THREE.sRGBEncoding;map.wrapT=THREE.RepeatWrapping;
    map.magFilter=THREE.LinearFilter;map.minFilter=THREE.LinearMipmapLinearFilter;
    map.generateMipmaps=true;map.anisotropy=4;map.needsUpdate=true;
    return new THREE.MeshStandardMaterial({map,roughness:.84,metalness:.015});
  }

  // Four rectangular faces per longitudinal segment. The two edge faces
  // have separate normals and UVs, retaining the belt's real thickness.
  function stripGeometry(segments) {
    const geom=new THREE.BufferGeometry(), vertices=(segments+1)*8;
    for(const [name,n] of [["position",3],["normal",3],["uv",2]])
      geom.setAttribute(name,new THREE.BufferAttribute(new Float32Array(vertices*n),n).setUsage(THREE.DynamicDrawUsage));
    const indices=new Uint16Array(segments*24);
    for(let i=0;i<segments;i++)for(let face=0;face<4;face++){
      const a=i*8+face*2;
      indices.set([a,a+1,a+9,a,a+9,a+8],i*24+face*6);
    }
    geom.setIndex(new THREE.BufferAttribute(indices,1));
    return geom;
  }
  const sideX=[-1,1,1,-1,-1,-1,1,1], sideY=[1,1,-1,-1,-1,1,1,-1];
  const atlasU=[.002,.87,.87,.002,.88,.995,.995,.88];
  function writeStation(geom,index,p) {
    const {position,normal,uv}=geom.attributes;
    const c=Math.cos(p.normal),s=Math.sin(p.normal);
    for(let j=0;j<8;j++){
      const v=index*8+j,h=sideY[j]*half;
      position.setXYZ(v,sideX[j]*width/2,p.y+h*c,p.z+h*s);
      if(j<4)normal.setXYZ(v,0,sideY[j]*c,sideY[j]*s);
      else normal.setXYZ(v,sideX[j],0,0);
      uv.setXY(v,atlasU[j],p.material/1.26);
    }
  }
  function uploadRows(geom,first,last) {
    for(const attr of Object.values(geom.attributes)){
      const begin=first*8*attr.itemSize,end=(last+1)*8*attr.itemSize;
      const range=attr.updateRange;
      const from=range.count<0?begin:Math.min(begin,range.offset);
      const to=range.count<0?end:Math.max(end,range.offset+range.count);
      range.offset=from;range.count=to-from;
      attr.needsUpdate=true;
    }
  }

  function motorFan(shroud) {
    // The impeller turns behind the fixed grille. The motor casing stays fixed.
    const inlet=new THREE.Mesh(new THREE.CircleGeometry(.122,48),
      new THREE.MeshStandardMaterial({color:0x293033,roughness:.8}));
    inlet.position.z=.06025;shroud.add(inlet);
    const rotor=new THREE.Group();
    rotor.position.z=.06085;shroud.add(rotor);
    const profile=new THREE.Shape();
    profile.moveTo(.016,.004);profile.quadraticCurveTo(.061,.007,.108,.042);
    profile.lineTo(.103,.061);profile.quadraticCurveTo(.061,.029,.015,.025);profile.closePath();
    const blade=new THREE.ShapeGeometry(profile);
    const steel=new THREE.MeshStandardMaterial({color:0xa2adae,metalness:.55,roughness:.43,side:THREE.DoubleSide});
    for(let i=0;i<7;i++){
      const part=new THREE.Mesh(blade,steel);part.rotation.z=i*tau/7;rotor.add(part);
    }
    const hub=new THREE.Mesh(new THREE.CircleGeometry(.025,24),steel);hub.position.z=.00015;rotor.add(hub);
    return rotor;
  }

  class ModelView {
    constructor(model,state) {
      const node=name=>model.getObjectByName(name);
      this.rotors=["rot","shaft","coupling","brake_disc"].map(node);
      this.fan=motorFan(node("fan"));
      this.entry=node("roll_entry");this.brake=node("roll_brake");
      this.selector=node("selector");this.green=[node("lamp_g"),node("pup_lamp")];this.amber=node("lamp_o");
      this.cheeks=this.rotors[0].children.filter(p=>/^(flasque-?\d|hole)/.test(p.name));
      this.showLayers(true);
      // Petits repères jaunes sur les flasques tournants : la rotation reste visible
      // même si le ruban et le mandrin sont de teinte uniforme.
      const markerMat=new THREE.MeshStandardMaterial({color:0xf2bc45,metalness:.45,roughness:.36,emissive:0x49320b,emissiveIntensity:.3});
      for(const side of [-1,1]){
        for(let i=0;i<3;i++){
          const a=i*tau/3+.23;
          const mark=new THREE.Mesh(new THREE.BoxGeometry(.015,.07,.095),markerMat);
          mark.position.set(side*.457,Math.cos(a)*.56,Math.sin(a)*.56);
          mark.rotation.x=a;
          mark.castShadow=true;
          this.rotors[0].add(mark);
        }
      }

      // Témoins asymétriques sur les deux extrémités de l'arbre. Les anciennes marques
      // symétriques pouvaient paraître immobiles sur la bobine sombre.
      const pointerMat = new THREE.MeshBasicMaterial({color:0xffe267,depthTest:false});
      for (const side of [-1, 1]) {
        const pointer = new THREE.Group();
        pointer.position.set(side*.68, 0, 0);
        const arm = new THREE.Mesh(new THREE.BoxGeometry(.025,.55,.045),pointerMat);
        arm.position.y=.275;pointer.add(arm);
        const tip = new THREE.Mesh(new THREE.SphereGeometry(.055,12,8),pointerMat);
        tip.position.y=.56;pointer.add(tip);
        pointer.renderOrder=10;
        this.rotors[0].add(pointer);
      }
      const material=rubberMaterial();
      this.roll=node("bobine");
      this.roll.geometry.dispose();
      const segments=Math.ceil(maxSweep/spiralStep);
      this.roll.geometry=stripGeometry(segments);this.roll.material=material;this.roll.scale.set(1,1,1);
      const coil=this.roll.geometry;
      for(let i=0;i<=segments;i++)writeStation(coil,i,coilStation(Math.min(maxSweep,i*spiralStep)));
      coil.computeBoundingBox();coil.computeBoundingSphere();
      this.lastRow=0;

      this.belt=node("belt");
      this.belt.geometry.dispose();this.belt.geometry=stripGeometry(32);this.belt.material=material.clone();
      // The feed can shorten all the way to its attachment point.
      this.belt.geometry.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,1,-5.7),7);
      this.belt.geometry.boundingBox=new THREE.Box3(new THREE.Vector3(-.41,-.01,-12.3),new THREE.Vector3(.41,2.1,.8));
      this.guideMarks = [null, null];
      if(state.galets){
        this.guideOrigins=[this.brake.rotation.x,this.entry.rotation.x];
        for(const [roller,r] of [[this.brake,.12],[this.entry,.08]]){
          const stripe=new THREE.MeshStandardMaterial({color:0xf0af45,roughness:.54});
          for(const side of [-1,1]){
            const mark=new THREE.Mesh(new THREE.BoxGeometry(.006,r*.58,.014),stripe);
            mark.position.set(side*.464,r*.50,0);roller.add(mark);
          }
          const seam=new THREE.Mesh(new THREE.BoxGeometry(.76,.0028,.009),stripe);
          seam.position.y=r;roller.add(seam);
        }
      }
      this.paint(state);
      this.indicate(state.direction);
    }
    paintGuides(angles){
      if(!this.guideOrigins)return;
      this.brake.rotation.x=this.guideOrigins[0]+angles[0];
      this.entry.rotation.x=this.guideOrigins[1]+angles[1];
    }
    showLayers(on) {for(const mesh of this.cheeks)mesh.visible=!on;}
    indicate(dir) {
      this.selector.rotation.y=-dir*Math.PI/4;
      for(const light of this.green){
        light.material.color.setHex(dir?0x40b865:0x155a32);
        light.material.emissive.setHex(dir?0x34bf60:0x001306);
        light.material.emissiveIntensity=dir ? .9 : .15;
      }
      this.amber.material.color.setHex(dir?0x875024:0xf9a33b);
      this.amber.material.emissive.setHex(dir?0x120800:0xe08422);
      this.amber.material.emissiveIntensity=dir ? .12 : .8;
    }
    paintRotation(angle) {
      for(const rotor of this.rotors)if(rotor)rotor.rotation.set(angle,0,0);
      if(this.fan)this.fan.rotation.z=angle*4; // Rapport illustratif.
    }
    paint(state) {
      const geom=this.roll.geometry, row=Math.ceil(state.sweep/spiralStep);
      // All complete turns stay in the rotor frame. Only the contact vertex
      // and the former contact vertex need updating as more belt is wound.
      if(row!==this.lastRow)writeStation(geom,this.lastRow,coilStation(Math.min(maxSweep,this.lastRow*spiralStep)));
      writeStation(geom,row,coilStation(state.sweep));
      uploadRows(geom,Math.min(row,this.lastRow),Math.max(row,this.lastRow));
      this.lastRow=row;
      geom.setDrawRange(0,row*24);
      this.paintRotation(state.angle);

      const strip=this.belt.geometry;
      state.route.forEach((p,i)=>writeStation(strip,i,p));
      uploadRows(strip,0,state.route.length-1);
      strip.setDrawRange(0,(state.route.length-1)*24);
      // Après le passage de l’extrémité libre, le rouleau n’est plus entraîné.
      if(state.galets){this.paintGuides(state.galets.items.map(g=>g.angle));return;}
      const guides = [[this.brake, brake.r, 1], [this.entry, entry.r, 10]];
      guides.forEach(([roller, radius, row], i) => {
        const mark = state.route[row]?.material ?? capacity;
        if (this.guideMarks[i] !== null) roller.rotateX((mark - this.guideMarks[i]) / radius);
        this.guideMarks[i] = mark;
      });
    }
  }

  function drawSide(canvas,state) {
    const pixelRatio=Math.min(window.devicePixelRatio||1,2);
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h)return;
    const W=Math.round(w*pixelRatio),H=Math.round(h*pixelRatio);
    if(canvas.width!==W||canvas.height!==H){canvas.width=W;canvas.height=H;}
    const g=canvas.getContext("2d");
    g.setTransform(pixelRatio,0,0,pixelRatio,0,0);
    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, "#ccd7d7"); sky.addColorStop(.63, "#e9eeea"); sky.addColorStop(1, "#bac7c3");
    g.fillStyle = sky; g.fillRect(0, 0, w, h);
    const scale=Math.min(w/5.25,h/2.74);
    const ox=w*.73,oy=h*.82;
    const X=z=>ox+scale*z,Y=y=>oy-scale*y;
    function line(points,color,weight) {
      g.strokeStyle=color;g.lineWidth=weight;g.beginPath();
      points.forEach(([z,y],i)=>{if(i)g.lineTo(X(z),Y(y));else g.moveTo(X(z),Y(y))});g.stroke();
    }
    function disk(z,y,r,color) {
      g.fillStyle=color;g.beginPath();g.arc(X(z),Y(y),r*scale,0,tau);g.fill();
    }
    function bar(points, width, color) {
      line(points, "#304a49", Math.max(2, scale * width));
      line(points, color, Math.max(1, scale * width * .68));
    }
    function metal(z,y,r) {
      const px=X(z), py=Y(y), R=scale*r;
      const grad=g.createRadialGradient(px-R*.35,py-R*.40,R*.04,px,py,R);
      grad.addColorStop(0,"#eef1e8"); grad.addColorStop(.48,"#a3b4b1");
      grad.addColorStop(.78,"#728784"); grad.addColorStop(.93,"#c4ceca");
      grad.addColorStop(1,"#495e60"); disk(z,y,r,grad);
    }
    g.save();
    g.lineWidth=Math.max(1,scale*.008);g.strokeStyle="rgba(88,113,111,.15)";
    for(let i=-1;i<=5;i++){
      const x=w*(i+.22)/4;
      g.beginPath();g.moveTo(x,0);g.lineTo(x,h*.63);g.stroke();
    }
    g.fillStyle="rgba(255,255,255,.25)";g.fillRect(0,h*.36,w,Math.max(1,h*.012));
    const deck=g.createLinearGradient(0,h*.63,0,h);
    deck.addColorStop(0,"#b6c3bd");deck.addColorStop(.42,"#d1d9cf");deck.addColorStop(1,"#bbc8c0");
    g.fillStyle=deck;g.fillRect(0,h*.63,w,h*.37);
    g.strokeStyle="rgba(79,98,93,.17)";
    for(let i=-2;i<4;i++){g.beginPath();g.moveTo(w*(i*.4+.5),h*.63);g.lineTo(w*(i*.9+.4),h);g.stroke();}
    g.translate(X(-.8),Y(-.04));g.scale(scale*2.35,Math.max(3,scale*.10));
    const shadow=g.createRadialGradient(0,0,.03,0,0,1);
    shadow.addColorStop(0,"rgba(35,51,48,.32)");shadow.addColorStop(1,"rgba(35,51,48,0)");
    g.fillStyle=shadow;g.beginPath();g.arc(0,0,1,0,tau);g.fill();g.restore();
    g.lineJoin="round";
    bar([[-3.0,.07],[.92,.07]],.11,"#547574");
    for (const foot of [-2.84,-2.20,-.77,.76]){
      bar([[foot-.10,.025],[foot+.10,.025]],.046,"#809590");
      disk(foot,.069,.021,"#c4ccbd");
    }
    for(const [guide,row] of [[entry,10],[brake,1]]) {
      const z=guide.z,y=guide.y;
      bar([[z-.13,.12],[z,y],[z+.12,.12]],.055,"#709590");
      metal(z,y,guide.r-half);
      const mark=state.route[row]?.material ?? capacity, a=state.guideAngles?.[row===1?0:1]??mark/guide.r;
      line([[z,y],[z+.74*guide.r*Math.sin(a),y+.74*guide.r*Math.cos(a)]],"#6b6950",Math.max(1,scale*.012));
      disk(z,y,.024,"#536365");disk(z,y,.012,"#d7dfd9");
    }
    bar([[-.8,.12],[0,drum.y],[.8,.12]],.10,"#507c73");
    bar([[-.49,.56],[.49,.56]],.046,"#558079");
    for(const [z,y] of [[-.76,.15],[.76,.15],[-.47,.56],[.47,.56]]) metal(z,y,.025);
    metal(0,drum.y,core);
    const shape=[];
    for(let u=0;u<state.sweep;u+=spiralStep*2){
      const r=inner+pitch*u,a=state.angle-u;
      shape.push([r*Math.sin(a),drum.y+r*Math.cos(a)]);
    }
    const contact=state.route[0];shape.push([contact.z,contact.y]);
    line(shape,"#343c3e",Math.max(1.3,scale*thickness));
    line(shape,"#718080",Math.max(.4,scale*thickness*.18));
    const path=state.route.map(p=>[p.z,p.y]);
    line(path,"#303a3c",Math.max(2,scale*thickness));
    // Fixed marks on the actual material travel along the exposed strand.
    for(let i=1;i<state.route.length;i++){
      const a=state.route[i-1],b=state.route[i],span=b.material-a.material;
      if(span===0)continue;
      for(let m=Math.ceil(a.material/1.26)*1.26;m<b.material;m+=1.26){
        const f=(m-a.material)/span;
        disk(a.z+(b.z-a.z)*f,a.y+(b.y-a.y)*f,.009,"#e4c776");
      }
    }
    g.save();g.translate(X(0),Y(drum.y));g.rotate(state.angle);
    // Repère peint sur le mandrin et empreinte de l’arbre carré.
    g.fillStyle="#e5b752";g.fillRect(-scale*.016,-scale*.186,scale*.032,scale*.064);
    for(let i=0;i<4;i++){
      const a=i*tau/4+.48;
      g.fillStyle="#536466";g.beginPath();g.arc(Math.cos(a)*scale*.138,Math.sin(a)*scale*.138,Math.max(1,scale*.013),0,tau);g.fill();
    }
    g.fillStyle="#3d5354";g.fillRect(-scale*.062,-scale*.062,scale*.124,scale*.124);
    const steel=g.createLinearGradient(-scale*.05,-scale*.05,scale*.05,scale*.05);
    steel.addColorStop(0,"#e1e6db");steel.addColorStop(.55,"#a3b3b0");steel.addColorStop(1,"#74898b");
    g.fillStyle=steel;g.fillRect(-scale*.051,-scale*.051,scale*.102,scale*.102);
    g.restore();
  }

  return {Motion,ModelView,drawSide,capacity};
})();


// Les mêmes emprises servent au rendu de profil, au plan et aux collisions.
const mobilierAtelier=[
  {type:'rack',x:-3.35,z:4.15,w:3.60,d:1.04,color:'#516d73'},
  {type:'etabli',x:-4.85,z:-2.40,w:1.95,d:.86,color:'#a58460'}
];
function amenagerUsine(scene){
  // Regrouper les éléments fixes de même finition en un seul appel de dessin.
  const lots=new Map(),pose=new THREE.Object3D();
  function piece(x,y,z,w,h,d,color,angle=0){
    if(!lots.has(color))lots.set(color,[]);
    pose.position.set(x,y,z);pose.scale.set(w,h,d);pose.rotation.set(0,0,angle);
    pose.updateMatrix();lots.get(color).push(pose.matrix.clone());
  }
  const acier=0x516a70,orange=0xc1763b,bois=0xb99c75;
  for(const {type,x,z,w,d} of mobilierAtelier){
    if(type==='rack'){
      for(const dx of [-w/2+.055,0,w/2-.055])for(const dz of [-d/2+.055,d/2-.055]){
        piece(x+dx,1.30,z+dz,.09,2.60,.09,acier);
        piece(x+dx,.18,z+dz,.13,.36,.13,0xc39a42);
      }
      for(const h of [.30,1.36,2.38]){
        piece(x,h,z,w,.065,d-.10,bois);
        for(const dz of [-1,1])piece(x,h-.04,z+dz*(d/2-.03),w,.11,.06,orange);
      }
      for(const [dx,y,h,c] of [[-1.22,.33,.57,0xab8760],[-.47,.33,.47,0xbd9a6f],[.65,.33,.64,0x697f77],[-.96,1.39,.51,0xb99770],[.47,1.39,.36,0xb18765],[1.14,1.39,.42,0xc5a77f]]){
        piece(x+dx,y+h/2,z,.57,h,.64,c);piece(x+dx,y+h+.004,z,.065,.008,.64,0xd4c29c);
        piece(x+dx,y+h/2,z-.322,.065,h,.008,0xd4c29c);
      }
    }else{
      for(const dx of [-.84,.84])for(const dz of [-.33,.33])piece(x+dx,.44,z+dz,.075,.88,.075,acier);
      piece(x,.91,z,w,.095,d,bois);piece(x,.32,z,w-.25,.05,d-.13,acier);
      piece(x-.51,.57,z,.52,.56,.63,0x426369);
      for(const h of [.44,.61,.77])piece(x-.51,h,z-.32,.20,.025,.028,0xbfc4b7);
      piece(x+.53,1.015,z,.28,.13,.21,0x506973);
      for(const dx of [.44,.61])piece(x+dx,1.11,z,.06,.10,.23,0x889390);
    }
  }
  // Travées au-dessus de la zone de manutention et luminaires suspendus.
  for(const z of [-6,2,9]){
    piece(0,6.45,z,31.9,.26,.16,acier);
    for(const x of [-7,1,8]){
      piece(x,6.04,z,.028,.70,.028,acier);
      piece(x,5.66,z,1.95,.10,.28,0x54656b);
      piece(x,5.60,z,1.80,.025,.22,0xffefd0);
    }
  }
  for(const x of [-5.55,-4.65])piece(x,.002,.30,.043,.005,3.8,0xc7a953);
  for(let i=0;i<6;i++)piece(-5.1,.003,-1.25+i*.53,.83,.005,.16,0xd8d4b8);
  const geom=new THREE.BoxGeometry(1,1,1);
  for(const [color,matrices] of lots){
    const material=new THREE.MeshStandardMaterial({color,roughness:.72,metalness:.15});
    if(color===0xffefd0){material.emissive.setHex(0xffedc4);material.emissiveIntensity=.9;}
    const batch=new THREE.InstancedMesh(geom,material,matrices.length);
    matrices.forEach((m,i)=>batch.setMatrixAt(i,m));batch.castShadow=batch.receiveShadow=true;scene.add(batch);
  }
  return decorUsineV3(scene);
}

/* Décor d'usine enrichi (jeu uniquement). Tout est placé hors de la zone jouable
   (x ∈ [-6 ; 6], z ∈ [-7,6 ; 5,2]) ou sur ses bords : les collisions ne changent pas. */
function decorUsineV3(scene){
  const boxes=new Map(),cyls=new Map(),pose=new THREE.Object3D();
  const box=(x,y,z,w,h,d,color,ry=0)=>{if(!boxes.has(color))boxes.set(color,[]);pose.position.set(x,y,z);pose.scale.set(w,h,d);pose.rotation.set(0,ry,0);pose.updateMatrix();boxes.get(color).push(pose.matrix.clone());};
  // Cylindre : axe 'y' (vertical), 'x' ou 'z' (couché).
  const cyl=(x,y,z,r,h,color,axis='y')=>{if(!cyls.has(color))cyls.set(color,[]);pose.position.set(x,y,z);pose.scale.set(r,h,r);pose.rotation.set(axis==='z'?Math.PI/2:0,0,axis==='x'?Math.PI/2:0);pose.updateMatrix();cyls.get(color).push(pose.matrix.clone());};
  const JAUNE=0xf2c230,NOIR=0x1d2224,ACIER=0x4f646a,ORANGE=0xd9702c,BLEU=0x2d5d86,BOIS=0xb08a5a,CAOUT=0x24282a,ROUGE=0xc9302c;

  // 1. Garde-corps jaunes autour de la zone de production (passage laissé pour l'arrivée de la bande).
  function rail(x1,z1,x2,z2){
    const len=Math.hypot(x2-x1,z2-z1),n=Math.max(1,Math.round(len/1.5)),ry=Math.atan2(x2-x1,z2-z1);
    for(let i=0;i<=n;i++){const k=i/n,x=x1+(x2-x1)*k,z=z1+(z2-z1)*k;box(x,.5,z,.07,1,.07,JAUNE);box(x,.03,z,.16,.06,.16,ACIER);}
    for(const [y,h] of [[.95,.06],[.5,.05]])box((x1+x2)/2,y,(z1+z2)/2,.05,h,len,JAUNE,ry);
    const stripes=Math.floor(len/.4);for(let i=0;i<stripes;i++){const k=(i+.5)/stripes;box(x1+(x2-x1)*k,.1,z1+(z2-z1)*k,.035,.12,.2,i%2?NOIR:JAUNE,ry);}
  }
  rail(-6.12,-7.74,-6.12,5.36);rail(6.12,-7.74,6.12,5.36);rail(-6.12,5.36,2.3,5.36);rail(5.3,5.36,6.12,5.36); // ouverture du quai camion
  rail(-6.12,-7.74,-.75,-7.74);rail(.75,-7.74,6.12,-7.74);

  // 2. Poteaux de charpente (profilés H) avec protections jaune/noir.
  for(const x of [-9.5,9.5])for(const z of [-6,2,9]){
    box(x,3.25,z,.3,6.5,.08,ACIER);box(x,3.25,z-.13,.3,6.5,.05,ACIER);box(x,3.25,z+.13,.3,6.5,.05,ACIER);
    for(let i=0;i<4;i++)box(x,.15+i*.25,z,.42,.24,.42,i%2?NOIR:JAUNE);
    box(x+(x<0?.24:-.24),1.3,z,.12,.42,.16,ROUGE);cyl(x+(x<0?.3:-.3),.95,z,.08,.5,ROUGE); // extincteur
    box(x+(x<0?.3:-.3),1.23,z,.06,.08,.06,NOIR);
  }

  // 3. Stock de bobines finies sur palettes (côté gauche).
  const gradeCaps=[0xa6afb2,0x81b9ff,0x84e8b3,0xffbd72,0xe1b4ff];
  let k=0;
  for(const x of [-7.4,-8.7])for(const z of [-4.6,-3.2,-1.8,-.4,1]){
    if(x===-8.7&&z===1)continue;
    const r=.5+((k*37)%5)*.05,cap=gradeCaps[(k*3)%5];k++;
    box(x,.07,z,1,.14,1.05,BOIS);
    cyl(x,.14+r,z,r,.8,CAOUT,'x');cyl(x,.14+r,z,.2,.82,0x8f999c,'x');
    for(const s of [-1,1])cyl(x+s*.43,.14+r,z,Math.min(.75,r+.06),.04,cap,'x');
  }
  // Palettes vides empilées près de la réception.
  for(let i=0;i<7;i++){box(7.1,.07+i*.15,-1.4,1,.12,1.2,BOIS);box(7.1,.14+i*.15,-1.4,1,.02,1.2,0x8d6a40);}
  for(let i=0;i<4;i++)box(7.1,.07+i*.15,.1,1,.12,1.2,BOIS);

  // 4. Grand rayonnage à palettes contre le mur du fond gauche.
  for(let x=-14.6;x<=-10.2;x+=2.2){
    for(const dz of [-.5,.5])for(const zz of [6.5,9.5])box(x,2.6,zz+dz,.09,5.2,.09,BLEU);
  }
  for(const zz of [6.5,9.5])for(const y of [.15,1.8,3.45]){
    for(const dz of [-.5,.5])box(-12.4,y,zz+dz,4.5,.12,.07,ORANGE);
    for(let x=-14.05;x<=-10.8;x+=1.1){
      const n=((x*7+y*3+zz)|0)&3;
      box(x,y+.12,zz,1,.1,.95,BOIS);
      if(n===0){cyl(x,y+.62,zz,.45,.75,CAOUT,'x');cyl(x,y+.62,zz,.17,.77,0x8f999c,'x');}
      else if(n===1){box(x,y+.5,zz,.9,.66,.85,0xc49a6c);box(x,y+.84,zz,.92,.02,.87,0xd8c29a);}
      else if(n===2){for(let j=0;j<3;j++)box(x-.28+j*.28,y+.45,zz,.25,.55,.8,0x587886);}
    }
  }

  // 5. Deuxième ligne de production en fond : convoyeur + presse de vulcanisation.
  const lineZ=7.6;
  for(let x=-5.6;x<=1.8;x+=1.48){box(x,.4,lineZ-.42,.08,.8,.08,ACIER);box(x,.4,lineZ+.42,.08,.8,.08,ACIER);}
  box(-1.9,.82,lineZ-.42,7.4,.1,.06,JAUNE);box(-1.9,.82,lineZ+.42,7.4,.1,.06,JAUNE);
  for(let x=-5.6;x<=1.8;x+=.25)cyl(x,.8,lineZ,.045,.8,0x9aa5a8,'z');
  box(-1.9,.86,lineZ,7.4,.02,.78,CAOUT);
  // Presse : bâti massif bleu, plateaux chauffants, vérins chromés, armoire électrique.
  const px=-3.2,pz=lineZ;
  for(const dx of [-1.1,1.1])for(const dz of [-.75,.75])box(px+dx,1.6,pz+dz,.32,3.2,.32,BLEU);
  box(px,3.3,pz,2.6,.45,1.9,BLEU);box(px,.35,pz,2.6,.7,1.9,BLEU);
  box(px,1.45,pz,2.0,.16,1.5,0x7a8488);box(px,1.0,pz,2.0,.12,1.5,0x6b7478);
  for(const dx of [-.6,.6])cyl(px+dx,2.35,pz,.12,1.6,0xd3d9dc);
  box(px+1.75,1.0,pz+.8,.7,2,.5,0x7d8b8f);box(px+1.75,1.5,pz+.546,.5,.5,.01,0x18232a);
  box(-6.5,.006,pz,.01,.01,.01,JAUNE);
  // Zone hachurée autour de la presse.
  for(let i=0;i<10;i++)box(px-1.5+i*.33,.004,pz-1.25,.12,.006,.5,i%2?NOIR:JAUNE,.6);

  // 6. Bureau d'atelier en mezzanine (fond droit) avec escalier.
  const ox=10.5,oz=8.5;
  for(const dx of [-2.5,2.5])for(const dz of [-1.8,1.8])box(ox+dx,1.5,oz+dz,.18,3,.18,ACIER);
  box(ox,3.05,oz,5.3,.18,3.9,0x5d6b70);
  for(const dx of [-2.6,2.6])box(ox+dx,4.35,oz,.08,2.4,3.8,0x5d6b70);
  box(ox,5.6,oz,5.3,.12,3.9,0x5d6b70);
  for(let i=0;i<5;i++)box(ox-2.1+i*1.05,4.35,oz-1.93,.06,2.4,.06,0x5d6b70);
  for(let i=0;i<10;i++)box(ox-2.6-.3-i*.3,.15+i*.3,oz-1.5,.28,.04,.9,0x6c7a7f);
  box(ox-4.25,1.7,oz-1.95,.05,.05,3.2,JAUNE,0);box(ox-4.25,1.5,oz-1.95,3.4,.05,.05,JAUNE,Math.PI/4.3);

  // 7. Réseau de gaines et tuyauteries au plafond.
  cyl(0,6.9,-2,.35,30,0xa9b3b6,'x');cyl(0,6.9,5,.35,30,0xa9b3b6,'x');
  for(const z of [-2,5])for(let x=-14;x<=14;x+=3.5)cyl(x,6.9,z,.38,.08,0x8a9497,'x');
  cyl(-15.6,4.5,0,.08,22,0xd24b3c,'z');cyl(-15.6,4.75,0,.06,22,0x3b7fc4,'z');cyl(-15.6,4.95,0,.06,22,0x5aa06a,'z');
  cyl(15.6,4.5,0,.08,22,0xd24b3c,'z');

  // 8. Allée piétonne (marquage vert) et bacs, armoires.
  for(const z of [5.85,6.35])box(0,.003,z,24,.004,.06,0x3fa35d);
  for(let x=-11;x<=11;x+=2.2)box(x,.003,6.1,.5,.004,.25,0x3fa35d);
  for(const [x,z,c] of [[8.2,-6.8,0x2f6e3a],[8.9,-6.8,0x2b4f8a],[9.6,-6.8,0xc5a138]]){box(x,.5,z,.6,1,.6,c);box(x,1.02,z,.64,.05,.64,0x1d2224);}
  box(-15.84,1.6,-3,.1,1.2,1.6,0x6e7f84);box(-15.78,1.6,-3,.02,1.1,.02,0x2a3133);
  box(15.84,1.7,-6,.08,.4,.5,0x1f8a4c);

  const lots=[];
  const unit=new THREE.BoxGeometry(1,1,1),round=new THREE.CylinderGeometry(1,1,1,24);
  for(const [map,geom] of [[boxes,unit],[cyls,round]])for(const [color,matrices] of map){
    const metal=[ACIER,0xd3d9dc,0x9aa5a8,0x8f999c,0xa9b3b6,BLEU].includes(color);
    const m=new THREE.MeshStandardMaterial({color,roughness:metal?.42:.75,metalness:metal?.55:.08});
    if(map===cyls&&gradeCaps.includes(color))AmbianceAtelier.flasque(m);
    const mesh=new THREE.InstancedMesh(geom,m,matrices.length);matrices.forEach((mt,i)=>mesh.setMatrixAt(i,mt));
    mesh.castShadow=mesh.receiveShadow=true;scene.add(mesh);lots.push(mesh);
  }
  // Vitres du bureau (transparentes) et lumière intérieure.
  const glass=new THREE.MeshStandardMaterial({color:0xa9d4e6,transparent:true,opacity:.28,roughness:.05,metalness:.2,depthWrite:false});
  const pane=new THREE.Mesh(new THREE.BoxGeometry(5.1,2.3,.02),glass);pane.position.set(ox,4.35,oz-1.92);scene.add(pane);
  const office=new THREE.Mesh(new THREE.BoxGeometry(4.9,.04,3.6),new THREE.MeshBasicMaterial({color:0xfff2cf}));office.position.set(ox,5.52,oz);scene.add(office);

  // 9. Panneaux et enseignes (textures dessinées).
  function sign(draw,w,h,x,y,z,ry,res=256){
    const c=document.createElement('canvas');c.width=res*w/h|0;c.height=res;const g=c.getContext('2d');draw(g,c.width,c.height);
    const t=new THREE.CanvasTexture(c);t.encoding=THREE.sRGBEncoding;
    const m=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshStandardMaterial({map:t,roughness:.6}));m.position.set(x,y,z);m.rotation.y=ry;scene.add(m);return m;
  }
  sign((g,w,h)=>{g.fillStyle='#162227';g.fillRect(0,0,w,h);g.fillStyle='#ffc255';g.save();g.translate(h*.15,h*.18);g.transform(1,0,-.1,1,0,0);g.fillRect(0,0,h*1.15,h*.64);g.restore();g.fillStyle='#162227';g.font=`900 ${h*.46}px sans-serif`;g.fillText('ARI',h*.25,h*.66);g.fillStyle='#f3f5ef';g.font=`800 ${h*.3}px sans-serif`;g.fillText('ENROULEURS INDUSTRIELS',h*1.5,h*.5);g.fillStyle='#ffc255';g.font=`600 ${h*.16}px sans-serif`;g.fillText('Bandes transporteuses · Atelier de production n°2',h*1.5,h*.76);},9,1.6,-2,5.6,11.88,Math.PI);
  const mandatory=(txt)=>(g,w,h)=>{g.fillStyle='#fff';g.fillRect(0,0,w,h);g.fillStyle='#1d5fa8';g.beginPath();g.arc(w/2,h*.4,h*.3,0,7);g.fill();g.fillStyle='#fff';g.beginPath();g.arc(w/2,h*.36,h*.13,Math.PI,0);g.fill();g.fillRect(w/2-h*.17,h*.36,h*.34,h*.04);g.fillStyle='#1d2224';g.font=`800 ${h*.1}px sans-serif`;g.textAlign='center';g.fillText(txt,w/2,h*.88);};
  const warning=(txt)=>(g,w,h)=>{g.fillStyle='#fff';g.fillRect(0,0,w,h);g.fillStyle='#f2c230';g.strokeStyle='#1d2224';g.lineWidth=h*.04;g.beginPath();g.moveTo(w/2,h*.08);g.lineTo(w/2+h*.36,h*.7);g.lineTo(w/2-h*.36,h*.7);g.closePath();g.fill();g.stroke();g.fillStyle='#1d2224';g.font=`900 ${h*.3}px sans-serif`;g.textAlign='center';g.fillText('!',w/2,h*.62);g.font=`800 ${h*.1}px sans-serif`;g.fillText(txt,w/2,h*.88);};
  const speed=(g,w,h)=>{g.fillStyle='#fff';g.fillRect(0,0,w,h);g.strokeStyle='#d12d2d';g.lineWidth=h*.1;g.beginPath();g.arc(w/2,h/2,h*.38,0,7);g.stroke();g.fillStyle='#1d2224';g.font=`900 ${h*.34}px sans-serif`;g.textAlign='center';g.fillText('10',w/2,h*.62);};
  sign(mandatory('CASQUE OBLIGATOIRE'),.7,.7,-9.5+.16,2.2,-6,Math.PI/2);
  sign(warning('CHARIOTS EN CIRCULATION'),.7,.7,9.5-.16,2.2,2,-Math.PI/2);
  sign(speed,.55,.55,9.5-.16,2.2,-6,-Math.PI/2);
  sign(mandatory('CHAUSSURES DE SÉCURITÉ'),.7,.7,-9.5+.16,2.2,2,Math.PI/2);
  sign((g,w,h)=>{g.fillStyle='#1d5fa8';g.fillRect(0,0,w,h);g.fillStyle='#fff';g.font=`800 ${h*.45}px sans-serif`;g.fillText('STOCK BOBINES',h*.3,h*.68);},3,.6,-15.88,3.4,-1.8,Math.PI/2);
  sign((g,w,h)=>{g.fillStyle='#1f8a4c';g.fillRect(0,0,w,h);g.fillStyle='#fff';g.fillRect(w*.42,h*.2,w*.16,h*.6);g.fillRect(w*.3,h*.4,w*.4,h*.2);},.5,.4,15.83,1.7,-6,-Math.PI/2);

  // 10. Éléments animés : pont roulant, colonne lumineuse de la machine, gyrophare de la presse, poussière.
  const crane=new THREE.Group();scene.add(crane);
  const yellow=new THREE.MeshStandardMaterial({color:0xf2b62a,roughness:.5,metalness:.3}),dark=new THREE.MeshStandardMaterial({color:0x2a3133,roughness:.6,metalness:.4});
  const cb=(w,h,d,x,y,z,m)=>{const b=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);b.position.set(x,y,z);b.castShadow=true;crane.add(b);return b;};
  cb(31.6,.45,.35,0,7.35,-.3,yellow);cb(31.6,.45,.35,0,7.35,.3,yellow);
  for(const x of [-15.6,15.6])cb(.5,.35,1.2,x,7.6,0,dark);
  const trolley=new THREE.Group();crane.add(trolley);
  const tb=new THREE.Mesh(new THREE.BoxGeometry(.9,.5,.9),dark);tb.position.y=7.0;trolley.add(tb);
  const cable=new THREE.Mesh(new THREE.CylinderGeometry(.012,.012,1,6),dark);trolley.add(cable);
  const hook=new THREE.Mesh(new THREE.TorusGeometry(.09,.025,8,16,Math.PI*1.4),new THREE.MeshStandardMaterial({color:0xd94a2a}));trolley.add(hook);
  for(const z of [-11.7,11.7]){const r=new THREE.Mesh(new THREE.BoxGeometry(32,.2,.25),dark);r.position.set(0,7.0,z);scene.add(r);}
  // Colonne lumineuse près du pupitre : vert = rotation, orange = arrêt, rouge clignotant = bobine pleine, bleu = machine vide.
  const tower=new THREE.Group();tower.position.set(2.25,0,-3.55);scene.add(tower);
  const pole=new THREE.Mesh(new THREE.CylinderGeometry(.025,.025,1.75,10),dark);pole.position.y=.875;tower.add(pole);
  const towerLights=[0xff3b30,0xffa21f,0x3ad46b,0x3a9bff].map((c,i)=>{const m=new THREE.MeshStandardMaterial({color:c,emissive:c,emissiveIntensity:.05,roughness:.3,transparent:true,opacity:.9});const l=new THREE.Mesh(new THREE.CylinderGeometry(.06,.06,.1,16),m);l.position.y=2.12-i*.11;tower.add(l);return m;});
  const cap=new THREE.Mesh(new THREE.CylinderGeometry(.065,.065,.04,16),dark);cap.position.y=2.2;tower.add(cap);
  const base=new THREE.Mesh(new THREE.CylinderGeometry(.06,.06,.25,16),dark);base.position.y=1.85;tower.add(base);
  // Gyrophare de la presse.
  const pressLightMat=new THREE.MeshStandardMaterial({color:0xffa21f,emissive:0xff8a00,emissiveIntensity:1,transparent:true,opacity:.9});
  const pressLight=new THREE.Mesh(new THREE.CylinderGeometry(.09,.09,.16,16),pressLightMat);pressLight.position.set(px+1.1,3.63,pz-.75);scene.add(pressLight);
  // Pièces qui défilent sur le convoyeur du fond.
  const parcels=[];for(let i=0;i<4;i++){const p=new THREE.Mesh(new THREE.BoxGeometry(.5,.32,.5),new THREE.MeshStandardMaterial({color:i%2?0xc49a6c:0x2e3437,roughness:.7}));p.position.set(-5.4+i*1.85,1.03,lineZ);p.castShadow=true;scene.add(p);parcels.push(p);}
  // Poussière en suspension dans la lumière.
  const N=260,pos=new Float32Array(N*3);for(let i=0;i<N;i++){pos[i*3]=(Math.random()-.5)*26;pos[i*3+1]=Math.random()*5.5+.3;pos[i*3+2]=(Math.random()-.5)*20;}
  const dustGeo=new THREE.BufferGeometry();dustGeo.setAttribute('position',new THREE.BufferAttribute(pos,3));
  const dust=new THREE.Points(dustGeo,new THREE.PointsMaterial({color:0xfff6dd,size:.035,transparent:true,opacity:.45,depthWrite:false}));scene.add(dust);

  let t=0,hoist=0;
  return {setDust(on){dust.visible=on;},tick(dt,state={}){
    t+=dt;
    crane.position.z=1.5+7.5*Math.sin(t*.045);
    trolley.position.x=-6+9*Math.sin(t*.07+1);
    hoist=1.6+1.1*Math.sin(t*.11);
    cable.scale.y=hoist;cable.position.y=6.75-hoist/2;hook.position.y=6.75-hoist-.08;
    const blink=Math.sin(t*9)>0;
    const lit=[(state.full&&blink)||state.broken,!state.running&&!state.full&&!state.empty,state.running,state.empty];
    towerLights.forEach((m,i)=>m.emissiveIntensity=lit[i]?1.8:.05);
    pressLightMat.emissiveIntensity=Math.sin(t*6)>0?1.6:.15;
    for(const p of parcels){p.position.x+=dt*.55;if(p.position.x>1.6)p.position.x-=7.4;}
    const a=dustGeo.attributes.position;for(let i=0;i<N;i++){let y=a.getY(i)+Math.sin(t*.3+i)*.0015+dt*.02;if(y>5.8)y=.3;a.setY(i,y);a.setX(i,a.getX(i)+Math.cos(t*.2+i*.7)*.002);}a.needsUpdate=true;
  }};
}

// Personnages humains procéduraux (hommes et femmes) pour le jeu.
// Les noms des pièces reprennent ceux de l'ancien modèle (thigh01, shin01, boot01, torso, neck, head,
// shoulderL/R, uarm*, farm*, handL/R) : le squelette d'animation existant s'y accroche sans changement.
// Repère : le personnage regarde vers -z, les pieds sont à y = 0.
const Humain=(()=>{
  const SKINS=[0xf3cfb3,0xe2b48f,0xc68a62,0x8d5a3b,0x5a3825];
  const HAIRS=[0x1c1612,0x3b2a1e,0x6b4a2e,0xc9a467,0x9a4a24,0x9a9a96];
  // Reflets d'environnement réduits : sinon la lumière de la halle délave les tissus et la peau.
  // Les couleurs sont données en sRGB : conversion en linéaire pour un rendu fidèle (sinon tout paraît délavé).
  const lin=c=>THREE.ColorManagement.legacyMode?new THREE.Color(c).convertSRGBToLinear():new THREE.Color(c);
  const mat=(c,r=.7,m=0,e)=>new THREE.MeshStandardMaterial({color:lin(c),roughness:r,metalness:m,envMapIntensity:m>.3?.6:.35,...(e?{emissive:lin(e),emissiveIntensity:.1}:{})});
  // Membre effilé aux extrémités arrondies (capsule conique) par révolution d'un profil.
  function capsule(r1,r2,len,seg=18){
    const pts=[];
    for(let i=0;i<=6;i++){const a=-Math.PI/2+i/6*Math.PI/2;pts.push(new THREE.Vector2(Math.max(1e-4,Math.cos(a)*r2),-len/2+Math.sin(a)*r2));}
    for(let i=0;i<=6;i++){const a=i/6*Math.PI/2;pts.push(new THREE.Vector2(Math.max(1e-4,Math.cos(a)*r1),len/2+Math.sin(a)*r1));}
    return new THREE.LatheGeometry(pts,seg);
  }
  const lathe=(prof,k=1,seg=28)=>new THREE.LatheGeometry(prof.map(([r,y])=>new THREE.Vector2(Math.max(1e-4,r*k),y)),seg);
  let logoTex=null;
  function logo(){
    if(logoTex)return logoTex;const c=document.createElement('canvas');c.width=256;c.height=128;const g=c.getContext('2d');
    g.fillStyle='#d9e0e2';g.fillRect(0,0,256,128);g.fillStyle='#162227';g.font='900 78px sans-serif';g.textAlign='center';g.fillText('ARI',128,96);
    logoTex=new THREE.CanvasTexture(c);logoTex.encoding=THREE.sRGBEncoding;return logoTex;
  }
  /**
   * o.gender 'm' | 'f', o.skin / o.hair : index ou couleur, o.vest : couleur du gilet,
   * o.helmet : couleur du casque (false = sans casque), o.beard, o.glasses, o.hairStyle 'short' | 'pony' | 'bun' | 'shaved',
   * o.office : tenue de bureau (veste au lieu du gilet haute visibilité).
   */
  function build(o={}){
    const f=o.gender==='f';
    const skinC=typeof o.skin==='number'&&o.skin<10?SKINS[o.skin]:o.skin??SKINS[1];
    const hairC=typeof o.hair==='number'&&o.hair<10?HAIRS[o.hair]:o.hair??HAIRS[1];
    const root=new THREE.Group();root.name='op';
    const skin=mat(skinC,.55),hair=mat(hairC,.8),shirt=mat(o.shirt??(o.office?0xe9eef0:0x2f4a63),.85),pants=mat(o.pants??(o.office?0x2b2f3a:0x2b3440),.9);
    const vestC=o.vest??0xff7a1a,vest=o.office?mat(vestC,.6):mat(vestC,.55,0,vestC),refl=mat(0xdfe6e8,.22,.55);
    const bootM=mat(o.office?0x1a1a1a:0x3a2a1e,.55),sole=mat(0x121212,.9),glove=mat(o.office?skinC:0x55626a,.8);
    const add=(geo,m,x,y,z,parent=root,name='')=>{const me=new THREE.Mesh(geo,m);me.position.set(x,y,z);me.castShadow=me.receiveShadow=true;if(name)me.name=name;parent.add(me);return me;};
    const group=(name,x=0,y=0,z=0,parent=root)=>{const g=new THREE.Group();g.name=name;g.position.set(x,y,z);parent.add(g);return g;};
    const SPH=(r,ws=18,hs=14,...a)=>new THREE.SphereGeometry(r,ws,hs,...a);

    // ---- Jambes ----
    for(const [suf,s] of [['01',1],['-01',-1]]){
      const x=s*(f?.098:.1);
      add(capsule(f?.09:.088,f?.062:.064,.3),pants,x,.71,0,root,'thigh'+suf);
      add(capsule(f?.06:.062,.046,.32),pants,x,.29,0,root,'shin'+suf);
      if(!o.office)add(new THREE.BoxGeometry(.085,.1,.03),mat(0x1d2224,.8),x,.5,-.062,root,'shin'+suf+'_pad');
      const b=group('boot'+suf,x,0,0);
      add(new THREE.CylinderGeometry(.056,.058,.12,16),bootM,0,.1,0,b);
      add(new THREE.BoxGeometry(.105,.075,.24),bootM,0,.045,-.045,b);
      add(SPH(.053),bootM,0,.05,-.16,b).scale.set(1,.72,1.05);
      add(new THREE.BoxGeometry(.115,.022,.29),sole,0,.011,-.05,b);
    }
    // ---- Bassin et ceinture ----
    const hips=group('hips');
    add(capsule(f?.168:.152,f?.16:.148,.06,24),pants,0,.93,0,hips).scale.z=.7;
    add(new THREE.CylinderGeometry(f?.162:.154,f?.162:.154,.04,24),mat(0x1b1b1b,.5),0,1.0,0,hips).scale.z=.72;
    add(new THREE.BoxGeometry(.045,.032,.01),mat(0xb8c2c6,.3,.8),0,1.0,-.113,hips);
    // ---- Buste : chemise, gilet haute visibilité (ou veste), bandes réfléchissantes, logo au dos ----
    const torso=group('torso');
    const prof=f?[[0,.98],[.15,.99],[.128,1.08],[.135,1.17],[.15,1.25],[.148,1.34],[.122,1.42],[.05,1.47],[0,1.475]]
               :[[0,.98],[.152,.99],[.15,1.1],[.168,1.23],[.178,1.32],[.162,1.41],[.07,1.47],[0,1.48]];
    add(lathe(prof),shirt,0,0,0,torso).scale.z=.66;
    const vProf=prof.filter(([,y])=>y>=1.08&&y<=1.42);vProf.unshift([prof[1][0]*.99,1.015]);
    add(lathe(vProf,1.07),vest,0,0,0,torso).scale.z=.7;
    if(f)for(const s of [-1,1])add(SPH(.05),o.office?vest:vest,s*.05,1.245,-.072,torso).scale.set(1.05,.8,.42);
    if(!o.office)for(const y of [1.11,1.26]){const r=vProf.reduce((a,[rr,yy])=>Math.abs(yy-y)<Math.abs(a[1]-y)?[rr,yy]:a,[0,9])[0]*1.08+.002;add(new THREE.CylinderGeometry(r,r,.034,28,1,true),refl,0,y,0,torso,'stripe'+y).scale.z=.72;}
    else{for(const s of [-1,1]){const l=add(new THREE.BoxGeometry(.035,.16,.006),shirt,s*.03,1.36,-.118,torso);l.rotation.z=s*.35;}}
    if(typeof AmbianceAtelier!=='undefined')AmbianceAtelier.vetements(torso,[shirt,pants,vest],vProf,o.office);
    const back=new THREE.Mesh(new THREE.PlaneGeometry(.17,.085),new THREE.MeshStandardMaterial({map:logo(),roughness:.4}));back.position.set(0,1.185,f?.106:.124);torso.add(back);
    add(new THREE.CylinderGeometry(.058,.066,.04,18),shirt,0,1.445,0,torso).scale.z=.85; // col
    add(new THREE.BoxGeometry(.06,.05,.008),refl,f?.07:.075,1.3,-.12,torso);
    // ---- Cou et tête ----
    add(capsule(.046,.05,.05),skin,0,1.5,0,root,'neck');
    const head=group('head');
    add(SPH(.1,26,22),skin,0,1.665,0,head).scale.set(.92,1.1,1);
    add(SPH(f?.074:.082,22,16),skin,0,1.615,-.012,head).scale.set(f?.9:.96,.85,1);
    for(const s of [-1,1]){
      add(SPH(.025,12,10),skin,s*.094,1.665,.005,head).scale.set(.5,1,.8);                         // oreilles
      const eye=group(s>0?'eyeL':'eyeR',s*.035,1.683,-.084,head);
      add(SPH(.015,14,12),mat(0xf2f2ee,.3),0,0,0,eye);                                // yeux
      add(SPH(.0092,12,10),mat(o.eyes??0x3b2a1e,.2),0,0,-.01,eye);
      add(SPH(.0042,8,6),mat(0x050505,.1),0,0,-.0185,eye);
      const br=add(new THREE.BoxGeometry(.042,f?.007:.01,.012),hair,s*.037,1.71,-.095,head);br.rotation.z=s*(f?.18:.08);
      if(f)add(new THREE.BoxGeometry(.034,.004,.008),mat(0x141010,.5),s*.037,1.693,-.097,head);   // cils
    }
    add(SPH(.019,14,12),skin,0,1.655,-.098,head).scale.set(.78,1.25,1.15);                            // nez
    add(new THREE.BoxGeometry(.012,.03,.012),skin,0,1.675,-.094,head);
    add(new THREE.BoxGeometry(f?.036:.04,f?.011:.008,.012),mat(f?0xb0605a:0x9a645a,.45),0,1.62,-.097,head);
    // Cheveux
    const style=o.hairStyle??(f?'pony':'short');
    if(style!=='shaved'){
      add(SPH(.107,26,16,0,Math.PI*2,0,Math.PI*.44),hair,0,1.675,.006,head).scale.set(.96,1.06,1.03);
      add(SPH(.105,24,14,0,Math.PI,Math.PI*.3,Math.PI*(f?.48:.38)),hair,0,1.665,.008,head).scale.set(.96,1.08,1.04);
      if(style==='pony'){add(capsule(.036,.02,.2),hair,0,1.565,.125,head,'ponytail').rotation.x=.45;add(new THREE.TorusGeometry(.03,.008,8,16),mat(0xd04a3a,.5),0,1.645,.105,head).rotation.x=1.2;}
      if(style==='bun')add(SPH(.052),hair,0,1.69,.1,head);
      if(f&&style!=='bun')for(const s of [-1,1])add(capsule(.02,.014,.08),hair,s*.088,1.62,-.015,head);  // mèches
    }
    if(o.beard){add(SPH(.086,22,16,0,Math.PI*2,Math.PI*.56,Math.PI*.44),hair,0,1.63,-.006,head).scale.set(.98,1.05,1.05);add(new THREE.BoxGeometry(.05,.012,.014),hair,0,1.633,-.097,head);}
    if(o.glasses)add(new THREE.BoxGeometry(.13,.026,.006),new THREE.MeshStandardMaterial({color:0x223038,transparent:true,opacity:.55,roughness:.05,metalness:.4}),0,1.685,-.106,head);
    if(o.helmet!==false){
      const hm=mat(o.helmet??0xf2c230,o.helmetMetal?.15:.32,o.helmetMetal?.9:.08);
      add(SPH(.123,28,14,0,Math.PI*2,0,Math.PI/2),hm,0,1.695,.004,head).scale.set(1,.82,1.1);
      add(new THREE.CylinderGeometry(.134,.138,.012,30),hm,0,1.697,-.006,head).scale.z=1.12;
      add(new THREE.BoxGeometry(.13,.01,.06),hm,0,1.7,-.14,head);
      add(new THREE.BoxGeometry(.018,.03,.2),hm,0,1.79,.0,head);
      const st=new THREE.Mesh(new THREE.PlaneGeometry(.06,.03),new THREE.MeshStandardMaterial({map:logo(),roughness:.4}));st.position.set(0,1.75,-.118);st.rotation.x=-.35;head.add(st);
    }
    // ---- Bras : épaule → coude (−0,30 m) → main ----
    for(const [L,s] of [['L',1],['R',-1]]){
      const sh=group('shoulder'+L,s*(f?.192:.212),1.42,0);
      add(SPH(f?.05:.056),o.office?vest:shirt,0,-.03,0,sh).scale.set(1.08,.85,1);
      add(capsule(f?.048:.054,f?.042:.046,.18),o.office?vest:shirt,0,-.15,0,sh,'uarm'+L);
      add(SPH(f?.043:.047),o.office?vest:shirt,0,-.3,0,sh,'farm'+L+'_j');
      const short=o.sleeves==='short';
      add(capsule(f?.04:.046,f?.032:.036,.16),short?skin:(o.office?vest:shirt),0,-.43,0,sh,'farm'+L);
      if(!short)add(new THREE.CylinderGeometry(.04,.04,.03,16),o.office?shirt:mat(0x1d2224,.7),0,-.54,0,sh,'farm'+L+'_cuff');
      add(capsule(.032,.025,.032,16),glove,0,-.563,0,sh,'farm'+L+'_wrist');
      const hd=group('hand'+L,0,-.585,0,sh);
      add(capsule(f?.027:.030,f?.030:.034,.038,18),glove,0,-.028,0,hd).scale.set(1.03,.86,.54);
      const open=group('fingersOpen'+L,0,0,0,hd);
      add(new THREE.BoxGeometry(f?.05:.056,.045,.026),glove,0,-.078,-.006,open).rotation.x=-.3;
      add(capsule(.012,.011,.03),glove,s*.032,-.032,-.014,open).rotation.z=s*.6;
      // Centre du cylindre tenu entre la paume et les quatre doigts repliés.
      const palm=group('palmSocket'+L,0,-.060,-.025,hd);
      const closed=group('fingersClosed'+L,0,0,0,palm);closed.visible=false;
      const stroke=(points,radius)=>{
        const curve=new THREE.CatmullRomCurve3(points.map(([x,y,z])=>new THREE.Vector3(x,y,z)));
        add(new THREE.TubeGeometry(curve,8,radius,6,false),glove,0,0,0,closed);
      };
      for(let i=0;i<4;i++){
        const x=(i-1.5)*(f?.013:.015),r=i===0||i===3?.025:.027;
        stroke([[x,.016,.022],[x,0,r],[x,-r*.76,r*.71],[x,-r,-.002],[x,-r*.57,-r*.82],[x,-.004,-r]],.0078);
      }
      stroke([[-s*.022,.038,.019],[-s*.031,.028,.006],[-s*.034,.022,-.011],[-s*.025,.011,-.025]],.0095);
    }
    if(f)root.scale.setScalar(.95);
    return root;
  }
  return {build,SKINS,HAIRS};
})();

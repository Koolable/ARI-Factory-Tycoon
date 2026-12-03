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
  // Sections transversales continues, du menton à la calotte. Le même maillage
  // forme les pommettes, l'arcade, les orbites et l'arête du nez.
  function profil3D(rows,segments,point){
    const positions=[],colors=[],uv=[],indices=[];
    for(let i=0;i<rows.length;i++)for(let j=0;j<=segments;j++){
      const a=j*2*Math.PI/segments,v=point(rows[i],a);
      positions.push(v[0],v[1],v[2]);colors.push(v[3]??1,v[4]??1,v[5]??1);
      uv.push(j/segments,i/(rows.length-1));
      if(i<rows.length-1&&j<segments){const k=i*(segments+1)+j,n=k+segments+1;indices.push(k,n,k+1,k+1,n,n+1);}
    }
    const geo=new THREE.BufferGeometry();
    geo.setIndex(indices);geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geo.computeVertexNormals();
    const normals=geo.attributes.normal,n=new THREE.Vector3(),m=new THREE.Vector3();
    for(let i=0;i<rows.length;i++){const a=i*(segments+1),b=a+segments;n.fromBufferAttribute(normals,a).add(m.fromBufferAttribute(normals,b)).normalize();normals.setXYZ(a,n.x,n.y,n.z);normals.setXYZ(b,n.x,n.y,n.z);}
    return geo;
  }
  function visage(f){
    const sections=[[1.551,.012,.030,-.030],[1.566,.044,.058,-.026],[1.585,.067,.077,-.012],
      [1.608,f?.073:.082,.087,-.004],[1.636,.083,.092,.001],[1.661,.092,.097,.003],[1.684,.093,.100,.006],
      [1.71,.094,.102,.008],[1.74,.088,.096,.008],[1.764,.067,.079,.010],[1.784,.035,.042,.011],[1.79,.002,.003,.012]];
    const rings=[];for(let i=1;i<sections.length;i++)for(let k=0;k<4;k++){
      rings.push(sections[i-1].map((v,j)=>v+(sections[i][j]-v)*k/4));
    }
    rings.push(sections.at(-1));
    const bump=(x,y,cx,cy,rx,ry)=>Math.exp(-(((x-cx)/rx)**2+((y-cy)/ry)**2));
    return profil3D(rings,64,([y,w,d,c],a)=>{
      const x=Math.sin(a)*w,front=Math.max(0,Math.cos(a)),u=Math.abs(x);
      const cheek=bump(u,y,.050,1.655,.028,.021),eye=bump(u,y,.034,1.682,.023,.0095);
      const ridge=bump(u,y,.036,1.700,.031,.009),nose=bump(x,y,0,1.664,.012,.028),tip=bump(x,y,0,1.649,.016,.010);
      const mouth=bump(x,y,0,1.617,.034,.014),chin=bump(x,y,0,1.579,.033,.016);
      const relief=(.010*cheek-.010*eye+.007*ridge+.020*nose+.015*tip+.006*mouth+.007*chin)*front**3;
      return [x,y,c-d*Math.cos(a)-relief,1-.015*eye,1-.055*cheek-.09*eye,1-.062*cheek-.08*eye];
    });
  }
  function coupe(style){
    // La ligne frontale remonte au-dessus des sourcils et descend à la nuque.
    const rings=Array.from({length:14},(_,i)=>i/13);
    return profil3D(rings,44,(t,a)=>{
      const face=Math.cos(a),end=(style==='short'?1.74:1.88)-.66*face+.09*Math.cos(3*a);
      const angle=Math.max(.012,(1-t)*end),r=Math.sin(angle);
      const grain=.95+.045*Math.cos(36*a+.8*t);
      return [.097*r*Math.sin(a),1.678+.115*Math.cos(angle),.010-.107*r*Math.cos(a),grain,grain,grain];
    });
  }
  function chaussure(rows){
    const flat=v=>Math.sign(v)*Math.pow(Math.abs(v),.66);
    return profil3D(rows,24,([y,w,d,c],a)=>[w*flat(Math.sin(a)),y,c-d*flat(Math.cos(a))]);
  }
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
      const thigh=add(lathe([[.053,-.215],[.065,-.18],[.075,-.11],[.087,.015],[.095,.135],[.079,.209]],1,22),pants,x,.71,0,root,'thigh'+suf);
      thigh.scale.z=1.09;
      const calf=add(lathe([[.043,-.19],[.060,-.16],[.056,-.14],[.061,-.12],[.058,-.09],[.068,.015],[.071,.11],[.061,.193],[.052,.218]],1,22),pants,x,.29,0,root,'shin'+suf);
      calf.scale.z=1.07;
      if(!o.office)add(SPH(.054,14,9),mat(0x293640,.84),x,.49,-.050,root,'shin'+suf+'_pad').scale.set(.93,1.06,.40);
      const b=group('boot'+suf,x,0,0);
      add(chaussure([[.020,.046,.128,-.048],[.042,.057,.127,-.048],[.064,.053,.114,-.044],[.081,.051,.080,-.020],[.105,.050,.058,-.003],[.15,.048,.052,.002]]),bootM,0,0,0,b);
      add(chaussure([[.001,.001,.002,-.048],[.002,.049,.128,-.048],[.009,.058,.136,-.048],[.024,.059,.136,-.048],[.031,.055,.131,-.048]]),sole,0,0,0,b);

    }
    // ---- Bassin et ceinture ----
    const hips=group('hips');
    add(capsule(f?.168:.152,f?.16:.148,.06,24),pants,0,.93,0,hips).scale.z=.7;
    add(new THREE.CylinderGeometry(f?.162:.154,f?.162:.154,.04,24),mat(0x1b1b1b,.5),0,1.0,0,hips).scale.z=.72;
    add(new THREE.BoxGeometry(.045,.032,.01),mat(0xb8c2c6,.3,.8),0,1.0,-.113,hips);
    // ---- Buste : chemise, gilet haute visibilité (ou veste), bandes réfléchissantes, logo au dos ----
    const torso=group('torso');
    const prof=f?[[.002,.98],[.154,.995],[.139,1.08],[.137,1.17],[.159,1.26],[.166,1.34],[.176,1.394],[.174,1.415],[.142,1.447],[.092,1.472],[.057,1.500],[.049,1.51]]
                :[[.002,.98],[.16,.995],[.153,1.08],[.158,1.17],[.176,1.26],[.187,1.34],[.193,1.394],[.187,1.415],[.149,1.447],[.096,1.472],[.061,1.500],[.053,1.51]];
    add(lathe(prof,1,36),shirt,0,0,0,torso).scale.z=.66;
    function width(y){
      let i=1;while(i<prof.length-1&&prof[i][1]<y)i++;
      const [a,lo]=prof[i-1],[b,hi]=prof[i];return a+(b-a)*Math.max(0,Math.min(1,(y-lo)/(hi-lo)));
    }
    const vestTop=a=>1.456-.156*Math.exp(-(Math.sin(a)**2)/.195)*Math.max(0,Math.cos(a))**3-.087*Math.sin(a)**8-.025*Math.max(0,-Math.cos(a))**4;
    function vestPoint(y,a,lift=0){
      const r=width(y)*1.063+lift;
      return [r*Math.sin(a),y,-.705*r*Math.cos(a)];
    }
    const garment=profil3D(Array.from({length:26},(_,i)=>i/25),64,(v,a)=>{
      a=.026+a*(1-.052/(2*Math.PI));return vestPoint(1.015+v*(vestTop(a)-1.015),a);
    });
    const cloth=vest.clone();cloth.side=THREE.DoubleSide;cloth.emissiveIntensity=.025;
    add(garment,cloth,0,0,0,torso);
    const vProf=prof.filter(([,y])=>y>=1.08&&y<=1.447);vProf.unshift([width(1.015),1.015]);
    function binding(points,material,radius){
      const line=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)));
      return add(new THREE.TubeGeometry(line,18,radius,5,false),material,0,0,0,torso);
    }
    const trim=mat(o.office?0x28353c:0x575545,.89);
    for(const side of [-1,1]){
      const a=side*.028,top=vestTop(a);
      binding(Array.from({length:9},(_,i)=>vestPoint(1.018+(top-1.018)*i/8,a,.002)),trim,.0035);
      binding(Array.from({length:13},(_,i)=>{const a=side*(.028+Math.PI*.98*i/12);return vestPoint(vestTop(a),a,.0015);}),trim,.0030);
    }
    if(!o.office)for(const y of [1.105,1.253]){
      const band=profil3D([y-.015,y-.002,y+.015],48,(h,a)=>vestPoint(h,.032+a*(1-.064/(2*Math.PI)),.002));
      add(band,refl,0,0,0,torso);
    }
    if(typeof AmbianceAtelier!=='undefined')AmbianceAtelier.vetements(torso,[shirt,pants,cloth],vProf,o.office);
    const back=new THREE.Mesh(new THREE.PlaneGeometry(.128,.052),new THREE.MeshStandardMaterial({map:logo(),roughness:.65}));back.position.set(0,1.356,width(1.356)*.755);torso.add(back);
    const collar=add(lathe([[.060,-.018],[.062,.003],[.056,.016]],1,24),shirt,0,1.491,.004,torso);collar.scale.z=.88;
    add(lathe([[.038,-.049],[.044,-.029],[.047,.015],[.051,.045]],1,24),skin,0,1.531,0,root,'neck').scale.z=.87;
    const head=group('head');
    const dermis=skin.clone();dermis.vertexColors=true;
    add(visage(f),dermis,0,0,0,head,'visage');
    const lip=skin.clone();lip.color.multiply(new THREE.Color(.79,.51,.51));lip.roughness=.60;
    const crease=skin.clone();crease.color.multiply(new THREE.Color(.46,.29,.26));
    const white=mat(0xdcdad0,.33),iris=mat(o.eyes??0x514539,.32),pupil=mat(0x181a18,.36);
    function curve(points,radius,material,parent=head){
      const shape=new THREE.CatmullRomCurve3(points.map(v=>new THREE.Vector3(...v)));
      return add(new THREE.TubeGeometry(shape,9,radius,6,false),material,0,0,0,parent);
    }
    for(const side of [-1,1]){
      add(SPH(.023,16,12),skin,side*.091,1.658,.014,head).scale.set(.52,1.03,.68);
      add(SPH(.013,12,8),lip,side*.101,1.658,.016,head).scale.set(.18,.83,.66);
      const eye=group(side>0?'eyeL':'eyeR',side*.035,1.682,-.088,head);
      add(SPH(.014,18,10),white,0,0,0,eye).scale.set(1.13,.53,.66);
      const glance=group(side>0?'irisL':'irisR',0,0,-.008,eye);
      add(SPH(.0068,16,10),iris,0,0,0,glance).scale.set(1,1,.48);
      add(SPH(.003,10,8),pupil,0,0,-.003,glance).scale.z=.52;
      curve([[-.015,0,-.001],[-.006,.005,-.006],[.003,.006,-.007],[.014,.001,-.002]],.0019,skin,eye);
      curve([[side*.016,1.699,-.097],[side*.031,1.704,-.096],[side*.043,1.705,-.092],[side*.057,1.698,-.080]],f?.0029:.0038,hair);
      add(SPH(.007,12,9),skin,side*.010,1.648,-.110,head).scale.set(1,.75,.9);
      add(SPH(.0032,8,6),crease,side*.009,1.645,-.114,head).scale.set(1,.52,.65);
    }
    curve([[-.024,1.616,-.093],[-.013,1.618,-.098],[0,1.617,-.101],[.013,1.618,-.098],[.024,1.616,-.093]],.0026,lip);
    curve([[-.022,1.615,-.092],[0,1.613,-.099],[.022,1.615,-.092]],.0033,lip);
    // Cheveux
    const style=o.hairStyle??(f?'pony':'short');
    if(style!=='shaved'){
      const strands=hair.clone();strands.vertexColors=true;add(coupe(style),strands,0,0,0,head);
      if(style==='pony'){add(capsule(.036,.02,.2),hair,0,1.565,.125,head,'ponytail').rotation.x=.45;add(new THREE.TorusGeometry(.03,.008,8,16),mat(0xd04a3a,.5),0,1.645,.105,head).rotation.x=1.2;}
      if(style==='bun')add(SPH(.052),hair,0,1.69,.1,head);
      if(f&&style!=='bun')for(const side of [-1,1]){
        const rows=[[1.608,.001,.001,.024],[1.624,.006,.007,.018],[1.656,.010,.015,.003],[1.680,.012,.021,-.004],[1.701,.012,.023,-.010]];
        add(profil3D(rows,16,([y,w,d,z],a)=>[side*.088+w*Math.sin(a),y,z-d*Math.cos(a)]),hair,0,0,0,head);
      }
    }
    if(o.beard){add(SPH(.086,22,16,0,Math.PI*2,Math.PI*.56,Math.PI*.44),hair,0,1.63,-.006,head).scale.set(.98,1.05,1.05);add(new THREE.BoxGeometry(.05,.012,.014),hair,0,1.633,-.097,head);}
    if(o.glasses){
      const lens=new THREE.MeshStandardMaterial({color:0x9bc3d1,transparent:true,opacity:.22,roughness:.12,metalness:.1,depthWrite:false});
      for(const side of [-1,1]){
        add(SPH(.032,18,10),lens,side*.039,1.683,-.100,head).scale.set(1.14,.55,.13);
        curve([[side*.006,1.690,-.103],[side*.040,1.699,-.101],[side*.072,1.688,-.084],[side*.086,1.682,.016]],.0026,sole);
      }
      curve([[-.009,1.690,-.104],[0,1.695,-.106],[.009,1.690,-.104]],.0023,sole);
    }
    if(o.helmet!==false){
      const hm=mat(o.helmet??0xf2c230,o.helmetMetal?.15:.32,o.helmetMetal?.9:.08);
      add(SPH(.111,36,18,0,Math.PI*2,0,Math.PI/2),hm,0,1.725,.008,head).scale.set(1,.86,1.08);
      const brim=profil3D([0,.18,.84,1],48,(v,a)=>{
        const front=Math.max(0,Math.cos(a)),edge=.115+.009*Math.sin(Math.PI*v)+.002*v;
        return [edge*Math.sin(a),1.720+.009*v-.005*front**4,.006-(edge*1.10+.022*front**4)*Math.cos(a)];
      });
      const brimM=hm.clone();brimM.side=THREE.DoubleSide;add(brim,brimM,0,0,0,head);
      const under=add(new THREE.CircleGeometry(.114,40),hm,0,1.720,.005,head);under.rotation.x=Math.PI/2;under.scale.y=1.14;
      for(const side of [-1,1]){
        const line=new THREE.CatmullRomCurve3([[-.082,1.786],[-.046,1.806],[.008,1.815],[.061,1.800],[.084,1.781]].map(([z,y])=>new THREE.Vector3(side*.022,y,z)));
        add(new THREE.TubeGeometry(line,14,.0045,7,false),hm,0,0,0,head);
      }
      const st=new THREE.Mesh(new THREE.PlaneGeometry(.047,.021),new THREE.MeshStandardMaterial({map:logo(),roughness:.56}));st.position.set(0,1.762,-.104);st.rotation.set(.31,Math.PI,0);head.add(st);
    }
    // ---- Bras : épaule → coude (−0,30 m) → main ----
    for(const [L,s] of [['L',1],['R',-1]]){
      const sh=group('shoulder'+L,s*(f?.192:.212),1.42,0);
      const short=o.sleeves==='short',fabric=o.office?vest:shirt;
      const shape=[[-.552,.034,.034,0],[-.533,.040,.038,.001],[-.512,.039,.037,.002],[-.49,.044,.040,.003],
        [-.461,.045,.042,.005],[-.40,.051,.048,.005],[-.352,.053,.050,.004],[-.320,.047,.046,.006],
        [-.301,.050,.047,.006],[-.280,.052,.050,.004],[-.265,.050,.048,.002],[-.227,.055,.052,.001],
        [-.17,.060,.057,0],[-.096,.065,.060,-.005],[-.053,.066,.062,-.010],[-.02,.068,.064,-.018],
        [.007,.061,.060,-.034],[.023,.047,.051,-.044],[.036,.025,.035,-.054],[.040,.002,.003,-.060]];
      const geometry=profil3D(short?shape.filter(([y])=>y>=-.227):shape,24,([y,w,d,offset],a)=>{
        const size=f?.95:1;return [s*offset+size*w*Math.sin(a),y,-size*d*Math.cos(a)+.002*Math.sin(2*a)];
      });
      const pos=geometry.attributes.position,indices=[],weights=[];
      for(let i=0;i<pos.count;i++){
        const d=Math.min(1,Math.max(0,(-pos.getY(i)-.247)/.111)),w=d*d*(3-2*d);
        indices.push(0,1,0,0);weights.push(1-w,w,0,0);
      }
      geometry.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(indices,4));geometry.setAttribute('skinWeight',new THREE.Float32BufferAttribute(weights,4));
      add(geometry,fabric,0,0,0,sh,'sleeve'+L);
      if(short)add(capsule(f?.040:.046,f?.031:.034,.232),skin,0,-.398,0,sh,'farm'+L).scale.z=.93;
      else add(lathe([[.036,-.018],[.039,-.012],[.038,.018]],1,22),o.office?shirt:mat(0x293740,.85),0,-.545,0,sh,'farm'+L+'_cuff').scale.z=.96;
      add(capsule(.032,.025,.032,16),glove,0,-.563,0,sh,'farm'+L+'_wrist');
      const hd=group('hand'+L,0,-.585,0,sh);
      add(capsule(f?.027:.030,f?.030:.034,.038,18),glove,0,-.028,0,hd).scale.set(1.03,.86,.54);
      const open=group('fingersOpen'+L,0,0,0,hd);
      const digits=new THREE.InstancedMesh(capsule(.007,.0058,.036,10),glove,4),finger=new THREE.Object3D();
      for(let j=0;j<4;j++){
        finger.position.set((j-1.5)*(f?.013:.014),-.076,-.008);
        finger.rotation.set(.19+(j===3?.16:0),0,(j-1.5)*.032);
        finger.scale.set(1,[.92,1.05,1,.78][j],.9);finger.updateMatrix();digits.setMatrixAt(j,finger.matrix);
      }
      digits.castShadow=true;open.add(digits);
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

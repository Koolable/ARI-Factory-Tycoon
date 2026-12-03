// Les couleurs de peinture sont spécifiées en sRGB. Les calculs de lumière se font en linéaire.
THREE.ColorManagement.legacyMode = false;

const AmbianceAtelier = (() => {
  const T = THREE;
  let anisotropy = 4;
  const patterns = new Map();

  function toile(w, h) {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    return canvas.getContext('2d');
  }
  function texture(ctx, color = true) {
    const tex = new T.CanvasTexture(ctx.canvas);
    if (color) tex.encoding = T.sRGBEncoding;
    tex.anisotropy = anisotropy;
    return tex;
  }
  function bruit(seed) {
    return () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }
  // Motifs périodiques communs à tous les avatars et engins, sans nouvelle texture par instance.
  function motif(type) {
    if (patterns.has(type)) return patterns.get(type);
    const g = toile(128, 128), noise = bruit(132);
    g.fillStyle = '#d1d1d1';
    g.fillRect(0, 0, 128, 128);
    if (type === 'pneu') {
      g.lineWidth = 3;
      g.strokeStyle = '#454545';
      for (let y = -14; y < 143; y += 14) {
        g.beginPath(); g.moveTo(0, y); g.lineTo(64, y + 9); g.lineTo(128, y); g.stroke();
      }
    } else if (type === 'siege') {
      for (let x = 0; x < 128; x += 16) {
        g.fillStyle = '#767676'; g.fillRect(x, 0, 2, 128);
        g.fillStyle = '#eeeeee'; g.fillRect(x + 2, 0, 1, 128);
      }
    } else {
      g.fillStyle = '#b7b7b7';
      for (let y = 0; y < 128; y += 4) g.fillRect(0, y, 128, 1);
      g.fillStyle = '#ececec';
      for (let x = 0; x < 128; x += 4) g.fillRect(x, 0, 1, 128);
      for (let j = 0; j < 380; j++) {
        g.fillStyle = noise() > .5 ? '#9a9a9a' : '#f6f6f6';
        g.fillRect(noise()*128, noise()*128, 1, 1);
      }
    }
    const tex = texture(g, false);
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.repeat.set(type === 'tissu' ? 4 : 2, type === 'tissu' ? 3 : 1);
    patterns.set(type, tex);
    return tex;
  }
  function vetements(torso, materials, vestProfile, office) {
    for (const m of materials) {
      m.roughnessMap = motif('tissu');
      m.envMapIntensity = .32;
    }
    if (office) return;
    // Deux bretelles épousent la section du gilet, y compris sur le modèle féminin.
    const vertices = [], uvs = [];
    function point(x,y,face) {
      let i=1;
      while (i<vestProfile.length-1 && vestProfile[i][1]<y) i++;
      const [ra,ya]=vestProfile[i-1],[rb,yb]=vestProfile[i];
      const r=1.07*(ra+(rb-ra)*(y-ya)/Math.max(.001,yb-ya));
      return [x,y,face*(.004+.7*Math.sqrt(Math.max(0,r*r-x*x)))];
    }
    for (const face of [-1,1]) for (const side of [-1,1]) {
      const row = y => [.065,.091].map(x => point(side*(x+(y-1.3)*.06),y,face));
      for (const [low,high] of [[1.285,1.33],[1.33,1.37],[1.37,1.405]]) {
        const a=row(low), b=row(high);
        for (const v of [a[0],a[1],b[1],a[0],b[1],b[0]]) vertices.push(...v);
        uvs.push(0,0,1,0,1,1,0,0,1,1,0,1);
      }
    }
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
    geo.setAttribute('uv',new T.Float32BufferAttribute(uvs,2)); geo.computeVertexNormals();
    const tape=new T.MeshStandardMaterial({color:0xd9e9df,metalness:.28,roughness:.32,side:T.DoubleSide});
    torso.add(new T.Mesh(geo,tape));
  }
  function panneau(title, index, hue) {
    const g=toile(1024,224);
    g.fillStyle='#192e3c';g.fillRect(0,0,1024,224);
    g.fillStyle=hue;g.fillRect(0,0,144,224);g.fillRect(144,0,880,9);
    g.textAlign='center';g.fillStyle='#142333';g.font='900 96px sans-serif';g.fillText(index,72,148);
    g.textAlign='left';g.fillStyle='#c2d5db';g.font='bold 30px sans-serif';g.fillText('ARI   /   ATELIER',178,73);
    g.fillStyle='#f6faf8';g.font='bold 82px sans-serif';g.fillText(title,174,172,820);
    return new T.MeshStandardMaterial({map:texture(g),roughness:.48,metalness:.15,envMapIntensity:.5});
  }
  function marquage(scene) {
    const g=toile(1024,1024), n=bruit(843);
    g.fillStyle='rgba(25,81,86,.39)';g.fillRect(4,4,1016,1016);
    for(const [x,y,rx,ry,alpha] of [[512,573,183,101,.36],[512,412,86,142,.23],[791,167,48,28,.32],[144,781,67,35,.26]]){
      g.save();g.translate(x,y);g.scale(rx,ry);
      const shade=g.createRadialGradient(0,0,0,0,0,1);shade.addColorStop(0,'rgba(9,24,28,'+alpha+')');shade.addColorStop(1,'rgba(9,24,28,0)');
      g.fillStyle=shade;g.fillRect(-1,-1,2,2);g.restore();
    }
    g.strokeStyle='rgba(220,221,179,.75)';g.lineWidth=3;g.strokeRect(21,21,982,982);
    for(const [x,y,angle] of [[19,19,0],[1005,19,Math.PI/2],[1005,1005,Math.PI],[19,1005,-Math.PI/2]]){
      g.save();g.translate(x,y);g.rotate(angle);g.beginPath();g.rect(0,0,115,17);g.clip();
      g.fillStyle='#e6bb55';g.fillRect(0,0,115,17);g.fillStyle='#384340';
      for(let i=-1;i<10;i++){g.beginPath();g.moveTo(i*22,0);g.lineTo(i*22+10,0);g.lineTo(i*22,17);g.lineTo(i*22-10,17);g.fill();}
      g.restore();
    }
    function stencil(x,y,angle,text,sub) {
      g.save();g.translate(x,y);g.rotate(angle);
      g.fillStyle='rgba(228,225,199,.88)';g.font='bold 30px sans-serif';g.fillText(text,0,0);
      g.fillStyle='rgba(226,224,202,.72)';g.font='bold 12px sans-serif';g.fillText(sub,1,19);
      g.restore();
    }
    stencil(932,278,Math.PI/2,'ENROULEMENT','ARI   /   LIGNE 01');
    stencil(102,735,-Math.PI/2,'LIGNE 01','ZONE DE PRODUCTION');
    g.globalCompositeOperation='destination-out';
    for(let i=0;i<8700;i++){g.fillStyle='rgba(0,0,0,'+(.10+n()*.6)+')';g.fillRect(n()*1024,n()*1024,1+n()*4,1+n()*1.5);}
    const material=new T.MeshStandardMaterial({map:texture(g),transparent:true,roughness:.96,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
    const paint=new T.Mesh(new T.PlaneGeometry(7.21,8.36),material);
    paint.name='Peinture de la zone de production';paint.rotation.x=-Math.PI/2;paint.position.set(0,-.0056,-.6);
    paint.receiveShadow=true;scene.add(paint);
  }
  function verriere() {
    const g=toile(384,192), sky=g.createLinearGradient(0,0,0,192);
    sky.addColorStop(0,'#83adc7');sky.addColorStop(.68,'#e1eef0');sky.addColorStop(1,'#bcd4d8');
    g.fillStyle=sky;g.fillRect(0,0,384,192);
    g.fillStyle='#96afb6';g.beginPath();g.moveTo(0,192);g.lineTo(0,167);
    for(let x=0;x<=400;x+=60){g.lineTo(x,164);g.lineTo(x+45,150);g.lineTo(x+45,164);}
    g.lineTo(384,192);g.fill();
    g.fillStyle='rgba(237,246,246,.27)';
    for(let x=-60;x<440;x+=112){g.beginPath();g.moveTo(x,0);g.lineTo(x+31,0);g.lineTo(x-25,192);g.lineTo(x-58,192);g.fill();}
    g.fillStyle='#556f79';g.fillRect(189,0,5,192);g.fillRect(0,93,384,4);
    return new T.MeshBasicMaterial({map:texture(g),color:0xffffff});
  }
  function halle(scene,renderer) {
    anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
    const windowMat=verriere();windowMat.userData.verriere=true;
    const discarded=new Set();
    scene.traverse(o=>{
      const m=o.material;
      if(!o.isMesh||!m?.color) return;
      if(m.isMeshBasicMaterial && m.color.getHex()===0xe1e8e5){
        discarded.add(m);o.material=windowMat;
      } else if (m.isMeshStandardMaterial) {
        const hex=m.color.getHex();
        if(hex===0xb9c2c1){m.color.setHex(0xa6b8bf);m.roughness=.86;}
        if(hex===0x697b7d){m.color.setHex(0x374f61);m.roughness=.71;}
        if(hex===0x536569){m.color.setHex(0x405e6d);m.roughness=.47;}
      }
    });
    discarded.forEach(m=>m.dispose());
    const box=new T.BoxGeometry(1,1,1),pose=new T.Object3D(),lots=new Map();
    function member(color,x,y,z,w,h,d){
      if(!lots.has(color))lots.set(color,[]);
      pose.position.set(x,y,z);pose.scale.set(w,h,d);pose.updateMatrix();lots.get(color).push(pose.matrix.clone());
    }
    for(const side of [-1,1]){
      const z=side*11.70;
      for(let x=-15.75;x<16;x+=.52)member(0x889da7,x,3.8,z,.024,4.7,.04);
      member(0xe3aa49,0,1.49,z,31.8,.07,.07);
      for(const y of [2.91,3.06])member(y<3?0x658893:0x9caab0,0,y,side*11.57,31.55,.064,.071);
      for(let x=-15;x<=15;x+=2.5)member(0x435969,x,2.99,side*11.55,.042,.25,.14);
      for(let z2=-11;z2<12;z2+=1.2)member(0x587383,side*15.77,3.7,z2,.045,4.55,.04);
      member(0xdfad56,side*15.77,1.49,0,.07,.07,23.7);
    }
    for(const [c,matrices] of lots){
      const steel=new T.MeshStandardMaterial({color:c,roughness:.59,metalness:.32});
      const mesh=new T.InstancedMesh(box,steel,matrices.length);
      matrices.forEach((m,i)=>mesh.setMatrixAt(i,m));mesh.receiveShadow=true;scene.add(mesh);
    }
    function sign(title,index,hue,x,y,z,width,yaw) {
      const m=new T.Mesh(new T.PlaneGeometry(width,width*224/1024),panneau(title,index,hue));
      m.rotation.y=yaw;m.position.set(x,y,z);m.receiveShadow=true;scene.add(m);
    }
    sign('ENROULEMENT','01','#f1c565',-2,.7,5.30,2.25,Math.PI);
    sign('PRODUCTION','A','#f1c565',-3.1,2.4,11.46,4.9,Math.PI);
    sign('LOGISTIQUE','B','#83cfc6',-6.2,2.4,-11.46,4.9,0);
    marquage(scene);soleilAuSol(scene);
  }
  function machine(mesh) {
    const m=mesh.material;
    const finishes={frame:[0x266a70,.44,.32],steel_d:[0x475e69,.75,.35],chrome:[0xd6e0e5,.91,.20],flasque:[0x9cabb2,.78,.28],orange:[0xdc7a37,.31,.38]};
    const f=finishes[m.name];
    if(f){m.color.setHex(f[0]);m.metalness=f[1];m.roughness=f[2];}
  }
  function afficheur(model) {
    const g=toile(320,144),tex=texture(g);
    const screen=new T.MeshBasicMaterial({map:tex,toneMapped:false});
    function mount(name,w,h,top) {
      const anchor=model.getObjectByName(name);if(!anchor)return;
      const p=new T.Mesh(new T.PlaneGeometry(w,h),screen);
      if(top){p.rotation.x=-Math.PI/2;p.position.y=.0018;}else p.position.z=.0109;
      anchor.add(p);
    }
    mount('arm_screen',.402,.184,false);mount('pup_label',.117,.048,true);
    let last='',next=0;
    return (reel,mounted,cut,now)=>{
      if(now<next)return; next=now+180;
      const value=mounted?reel.percent:0,rpm=Math.abs(reel.rpm).toFixed(1),key=[value,rpm,mounted,cut].join('/');
      if(key===last)return;last=key;
      g.fillStyle=cut?'#10191c':'#102b36';g.fillRect(0,0,320,144);
      if(!cut){
        g.textAlign='left';g.fillStyle='#8fd5d7';g.font='bold 19px sans-serif';g.fillText('ARI  /  ENROULEUR',12,25);
        g.fillStyle='#f1d88c';g.font='bold 57px monospace';g.fillText(mounted?value+' %':'—',10,89);
        g.fillStyle='#b8e4de';g.font='bold 18px monospace';g.fillText(rpm.replace('.',',')+' tr/min',174,83,135);
        g.fillStyle='#35545d';g.fillRect(12,111,294,12);g.fillStyle='#7edcc1';g.fillRect(12,111,294*value/100,12);
      }
      tex.needsUpdate=true;
    };
  }
  let flangeMap;
  function flasque(material) {
    if(!flangeMap){
      const g=toile(512,512),random=bruit(415);
      g.translate(256,256);g.fillStyle='#a1acb1';g.fillRect(-256,-256,512,512);
      for(let r=25;r<255;r+=1.8){
        g.strokeStyle=random()>.5?'rgba(246,249,250,.16)':'rgba(36,48,53,.13)';
        g.lineWidth=.8;g.beginPath();g.arc(0,0,r,0,Math.PI*2);g.stroke();
      }
      function circle(x,y,r,fill){g.fillStyle=fill;g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill();}
      for(let i=0;i<6;i++){
        const a=i*Math.PI/3,x=Math.cos(a)*150,y=Math.sin(a)*150;
        circle(x,y+1,19,'#75838b');circle(x,y,16,'#3a4850');circle(x,y,12,'#27353e');
      }
      for(const [r,c] of [[85,'#697c85'],[78,'#b3c1c6'],[64,'#82959e'],[53,'#34424b'],[43,'#18262d']])circle(0,0,r,c);
      g.fillStyle='#ced6d6';g.fillRect(-47,-221,94,23);g.fillStyle='#243743';g.textAlign='center';g.font='bold 17px sans-serif';g.fillText('ARI',0,-204);
      flangeMap=texture(g);
    }
    material.map=flangeMap;material.metalness=.56;material.roughness=.42;material.envMapIntensity=.78;
    // Le liseré indique la gamme. L’acier nu garde sa teinte quand le joueur change de bobine.
    material.customProgramCacheKey=()=>'flasque-bord-peint-1';
    material.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',T.ShaderChunk.map_fragment.replace(
        'diffuseColor *= sampledDiffuseColor;',
        'float bord = smoothstep(0.407, 0.422, length(vUv - 0.5)); diffuseColor.rgb = sampledDiffuseColor.rgb * mix(vec3(1.0), diffuseColor.rgb, bord);'));
    };
    return material;
  }
  function quai(text,hue,radius) {
    const g=toile(512,512), c=256;
    g.translate(c,c);g.rotate(Math.PI);
    g.strokeStyle=hue;g.lineWidth=7;g.setLineDash([95,13]);g.beginPath();g.arc(0,0,227,0,Math.PI*2);g.stroke();g.setLineDash([]);
    for(let i=0;i<4;i++){g.save();g.rotate(i*Math.PI/2);g.fillStyle=hue;g.beginPath();g.moveTo(-13,-224);g.lineTo(13,-224);g.lineTo(0,-201);g.fill();g.restore();}
    g.fillStyle='rgba(20,45,54,.92)';g.fillRect(-177,-31,354,62);
    g.fillStyle=hue;g.fillRect(-177,-31,7,62);g.fillRect(170,-31,7,62);
    g.fillStyle='#f6f7e9';g.textAlign='center';g.textBaseline='middle';g.font='bold 42px sans-serif';g.fillText(text,0,2,315);
    const mat=new T.MeshStandardMaterial({map:texture(g),transparent:true,roughness:.9,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2});
    const size=radius*512/227,mesh=new T.Mesh(new T.PlaneGeometry(size,size),mat);mesh.rotation.x=-Math.PI/2;mesh.position.y=.014;mesh.receiveShadow=true;
    return mesh;
  }
  let lightPatch,glazingDay;
  function soleilAuSol(scene) {
    const g=toile(512,256);
    for(let i=0;i<3;i++)for(let j=0;j<2;j++){
      const left=14+i*165,top=18+j*112;
      g.fillStyle='rgba(253,219,158,.68)';g.shadowColor='rgba(253,225,172,.60)';g.shadowBlur=10;
      g.fillRect(left,top,148,94);
    }
    const mat=new T.MeshBasicMaterial({map:texture(g),transparent:true,opacity:.08,blending:T.AdditiveBlending,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
    lightPatch=new T.InstancedMesh(new T.PlaneGeometry(1,1),mat,3);
    const p=new T.Object3D();
    for(const [i,[x,z,w,d]] of [[-4.1,-3.3,4.7,1.9],[1.3,2.1,5,1.9],[5.3,-4.8,4.4,1.9]].entries()){
      p.position.set(x,.001,z);p.rotation.set(-Math.PI/2,0,-.35);p.scale.set(w,d,1);p.updateMatrix();
      lightPatch.setMatrixAt(i,p.matrix);
    }
    lightPatch.renderOrder=1;scene.add(lightPatch);
  }
  function eclairage(scene,f,night,cut,detailed) {
    if(lightPatch){
      lightPatch.visible=detailed&&night<.65;
      lightPatch.position.x=(f-.5)*1.75;
      lightPatch.material.opacity=.075*(1-night)*(.64+.36*Math.sin(Math.PI*f));
    }
    // L’environnement de réflexion neutre doit suivre la lumière ambiante de la halle.
    const level=Math.round((1-.68*night)*(cut?.42:1)*40)/40;
    if(level===glazingDay)return;
    glazingDay=level;
    scene.traverse(o=>{
      const ms=Array.isArray(o.material)?o.material:o.material?[o.material]:[];
      for(const m of ms)if(m.isMeshStandardMaterial){
        m.userData.ambianceInitiale??=m.envMapIntensity;m.envMapIntensity=m.userData.ambianceInitiale*level;
      }
    });
  }
  function protectionCamera(scene){
    // Volumes immobiles qui peuvent masquer le conducteur : murs, machines hautes, rayonnages.
    const obstacles=[],world=new T.Matrix4(),instance=new T.Matrix4(),size=new T.Vector3();
    function record(box){
      box.getSize(size);
      if(box.max.y<1.6||size.y<.14||Math.max(size.x,size.z)<1.05||
          (size.y<.48&&Math.min(size.x,size.z)<.55))return;
      obstacles.push(box.expandByScalar(.20));
    }
    scene.updateMatrixWorld(true);
    scene.traverse(o=>{
      if(!o.isMesh||o.material?.transparent||!o.visible)return;
      const geo=o.geometry;if(!geo.boundingBox)geo.computeBoundingBox();
      if(o.isInstancedMesh){
        for(let i=0;i<o.count;i++){
          o.getMatrixAt(i,instance);world.multiplyMatrices(o.matrixWorld,instance);
          record(geo.boundingBox.clone().applyMatrix4(world));
        }
      } else record(geo.boundingBox.clone().applyMatrix4(o.matrixWorld));
    });
    const ray=new T.Ray(),hit=new T.Vector3(),cabin=new T.Box3();
    return (aim,eye,truck)=>{
      ray.origin.copy(aim);ray.direction.subVectors(eye,aim);
      const full=ray.direction.length();if(full<1)return;
      ray.direction.multiplyScalar(1/full);
      let nearest=full;
      function test(box){
        if(box.containsPoint(aim)||!ray.intersectBox(box,hit))return;
        const d=hit.distanceTo(aim);
        if(d>1.1&&d<nearest)nearest=d;
      }
      for(const b of obstacles)test(b);
      if(truck?.group.visible){
        const p=truck.group.position;
        cabin.min.set(p.x-1.42,p.y+1.12,p.z+4.45);cabin.max.set(p.x+1.42,p.y+4.32,p.z+6.70);
        test(cabin);
      }
      // La caméra et son plan proche restent du côté intérieur des grandes baies.
      for(const [a,limit] of [['x',15.0],['z',10.94],['y',6.03]]){
        const v=ray.direction[a];if(Math.abs(v)<.0001)continue;
        if(Math.abs(eye[a])>limit){const d=(Math.sign(eye[a])*limit-aim[a])/v;if(d>0)nearest=Math.min(nearest,d);}
      }
      if(nearest<full)eye.copy(aim).addScaledVector(ray.direction,Math.max(1.0,nearest-.12));
    };
  }
  function plaqueEngin() {
    const g=toile(512,224);
    const paint=g.createLinearGradient(0,0,0,224);
    paint.addColorStop(0,'#2e414a');paint.addColorStop(.8,'#202e35');paint.addColorStop(1,'#41535c');
    g.fillStyle=paint;g.fillRect(18,23,476,177);
    for(let i=0;i<5;i++){
      const y=49+i*24;
      g.fillStyle='#111f28';g.fillRect(48,y,214,11);g.fillStyle='#65767a';g.fillRect(48,y+11,214,2);
    }
    g.fillStyle='#d3d9d3';g.fillRect(293,50,154,70);g.fillStyle='#334956';g.font='900 italic 53px sans-serif';g.fillText('ARI',320,105);
    g.fillStyle='#dfb959';g.fillRect(300,152,152,14);g.fillStyle='#323c3e';
    for(let x=312;x<444;x+=24){g.beginPath();g.moveTo(x,152);g.lineTo(x+10,152);g.lineTo(x,166);g.lineTo(x-10,166);g.fill();}
    for(const x of [30,481])for(const y of [34,189]){g.fillStyle='#a1aba9';g.beginPath();g.arc(x,y,4.4,0,Math.PI*2);g.fill();}
    return new T.MeshStandardMaterial({map:texture(g),transparent:true,alphaTest:.3,metalness:.27,roughness:.55});
  }
  return {halle,machine,afficheur,vetements,motif,flasque,quai,eclairage,protectionCamera,plaqueEngin};
})();

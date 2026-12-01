// Surfaces en coordonnées locales : le grain suit les pièces lors du démontage.
function finishPart(mesh) {
  const material = mesh.material;
  const name = material.name;
  material.envMapIntensity = 0.82;
  const finishes = {
    steel: [0xa6afb2,.84,.30], chrome: [0xd4dce0,.94,.18],
    steel_d: [0x545e62,.78,.39], flasque: [0x89969a,.78,.32],
    frame: [0x275456,.42,.37], bob: [0x313336,.02,.84],
    belt: [0x292d2e,.02,.86], orange: [0xde752e,.28,.42]
  };
  if (!finishes[name]) return;
  const [color,metalness,roughness] = finishes[name];
  material.color.setHex(color);
  Object.assign(material,{metalness,roughness});
  material.customProgramCacheKey = () => 'surface-' + name;
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec3 surfacePoint;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nsurfacePoint = position;');
    const pattern = name === 'bob'
      ? 'length(surfacePoint.yz) * 280.0'
      : name === 'belt' ? 'surfacePoint.x * 540.0' : 'surfacePoint.x * 390.0 + surfacePoint.y * 52.0';
    shader.fragmentShader = 'varying vec3 surfacePoint;\n' + shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      float phase = ${pattern};
      float grooves = sin(phase) * (1.0 - smoothstep(0.35, 3.0, fwidth(phase)));
      roughnessFactor = clamp(roughnessFactor + grooves * 0.075, 0.08, 1.0);
      diffuseColor.rgb *= 1.0 + grooves * ${name === 'bob' ? '0.19' : '0.035'};`);
  };
}

function buildWorkshop(scene) {
  const surface = (color, roughness=.8, metalness=0) =>
    new THREE.MeshStandardMaterial({color, roughness, metalness});
  function block(x,y,z,w,h,d,m) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);
    mesh.position.set(x,y,z);
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  }
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const data = ctx.createImageData(512,512);
  let seed = 43;
  for(let i=0;i<data.data.length;i+=4){
    seed = (Math.imul(seed,1664525)+1013904223)>>>0;
    const value = 170 + (seed >>> 27);
    data.data.set([value,value-1,value-4,255],i);
  }
  ctx.putImageData(data,0,0);
  ctx.strokeStyle = '#82837e'; ctx.lineWidth = 2;
  ctx.strokeRect(0,0,512,512);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(16,16); texture.encoding = THREE.sRGBEncoding;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(64,64),
    new THREE.MeshStandardMaterial({map:texture,color:0xbbbfbe,roughness:.89}));
  floor.rotation.x=-Math.PI/2; floor.position.y=-.008; floor.receiveShadow=true; scene.add(floor);
  const stripe = surface(0xc5a044), wall = surface(0xb9c2c1), skirt = surface(0x697b7d);
  const steel = surface(0x536569,.53,.44), shutter = surface(0x879697,.6,.35);
  for(const x of [-3.6,3.6]) block(x,-.004,-.6,.045,.003,8.4,stripe);
  for(const z of [-4.8,3.6]) block(0,-.004,z,7.24,.003,.045,stripe);
  for(const side of [-1,1]){
    const z=side*12;
    if(side<0){
      // Low passage for the continuous supply of conveyor belt into the hall.
      for(const x of [-8.28,8.28]){
        block(x,4,z,15.44,8,.2,wall);
        block(x,.68,z+.12,15.44,1.36,.1,skirt);
      }
      block(0,4.14,z,1.12,7.72,.2,wall);
      block(0,.82,z+.12,1.12,1.08,.1,skirt);
    }else{
      block(0,4,z,32,8,.2,wall);
      block(0,.68,z-side*.12,32,1.36,.1,skirt);
    }
    for(let x=-15;x<=15;x+=5){
      const clearance=side<0&&x===0 ? .28 : 0;
      block(x,3.9+clearance/2,z-side*.2,.2,7.8-clearance,.22,steel);
      block(x+2.5,4.6,z-side*.12,4.65,1.45,.12,steel);
      for(const dx of [.97,2.5,4.03]){
        block(x+dx,4.6,z-side*.22,1.44,1.29,.025,new THREE.MeshBasicMaterial({color:0xe1e8e5}));
      }
    }
  }
  block(16,4,0,.2,8,24,wall);block(-16,4,0,.2,8,24,wall);
  block(5,1.96,-11.72,3.9,3.92,.17,shutter);
  for(let i=1;i<21;i++)block(5,i*.18,-11.61,3.86,.018,.036,steel);
}

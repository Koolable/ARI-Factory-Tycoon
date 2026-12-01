// The inspection view uses the shaft and hub from the assembled GLB, at their original scale.
function makeTransmissionDetail(model, environment) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xc9d2d0);
  scene.fog = new THREE.Fog(0xc9d2d0, 5, 14);
  scene.environment = environment;
  const shaft = model.getObjectByName("shaft").clone(false);
  const rotor = model.getObjectByName("rot");
  const hub = new THREE.Group();
  hub.position.copy(rotor.position);
  for (const part of rotor.children) {
    if (part.name === "moyeu" || /^(flasque_hub|hb)/.test(part.name)) hub.add(part.clone(false));
  }
  shaft.position.copy(hub.position);
  scene.add(shaft, hub);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(30, 30),
    new THREE.MeshStandardMaterial({color:0xb8c3c0, roughness:0.83})
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = hub.position.y - .262;
  floor.receiveShadow = true;
  scene.add(floor);
  const key = new THREE.DirectionalLight(0xfff1de, 1.5);
  key.position.set(-2.2, 5, 3.6);
  key.target.position.set(-1, 1.25, 0);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, {left:-2.3,right:2.3,top:2,bottom:-2,far:12});
  key.shadow.normalBias = .001;
  scene.add(key, key.target, new THREE.HemisphereLight(0xf1f6ff, 0x929898, .85));
  const edge = new THREE.DirectionalLight(0xe4f6ff, .75);
  edge.position.set(1, 3, -4);
  scene.add(edge);

  return {scene, shaft, hub, fit:0, goal:null, angle:.36, turning:false};
}

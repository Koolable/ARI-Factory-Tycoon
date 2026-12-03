// Empreintes horizontales des objets, en mètres. L'axe longitudinal suit le +Z local.
const Contacts=(()=>{
  function box(x,z,w,d,yaw=0){
    return {x,z,hw:w/2,hd:d/2,s:Math.sin(yaw),c:Math.cos(yaw)};
  }
  function fromEdges([l,r,t,b]){return box((l+r)/2,(t+b)/2,r-l,b-t);}
  function circle(x,z,r,b){
    const dx=x-b.x,dz=z-b.z;
    const ax=Math.abs(dx*b.c-dz*b.s)-b.hw,az=Math.abs(dx*b.s+dz*b.c)-b.hd;
    return Math.max(0,r-Math.hypot(Math.max(0,ax),Math.max(0,az))-Math.min(0,Math.max(ax,az)));
  }
  // Test des quatre axes séparateurs de deux rectangles orientés.
  function penetration(a,b){
    const x=b.x-a.x,z=b.z-a.z;
    const co=Math.abs(a.c*b.c+a.s*b.s),si=Math.abs(a.s*b.c-a.c*b.s);
    return Math.max(0,Math.min(
      a.hw+b.hw*co+b.hd*si-Math.abs(x*a.c-z*a.s),
      a.hd+b.hw*si+b.hd*co-Math.abs(x*a.s+z*a.c),
      b.hw+a.hw*co+a.hd*si-Math.abs(x*b.c-z*b.s),
      b.hd+a.hw*si+a.hd*co-Math.abs(x*b.s+z*b.c)));
  }
  function wallDepth(b){
    const rx=b.hw*Math.abs(b.c)+b.hd*Math.abs(b.s),rz=b.hd*Math.abs(b.c)+b.hw*Math.abs(b.s);
    return Math.max(0,-6-b.x+rx,b.x+rx-6,-7.6-b.z+rz,b.z+rz-5.2);
  }
  function vehicle(x,z,yaw,tier,load){
    const sn=Math.sin(yaw),cs=Math.cos(yaw);
    const part=(side,along,w,d)=>box(x+side*cs+along*sn,z-side*sn+along*cs,w,d,yaw);
    const forks=[part(-.26,-.09,.16,1.34),part(.26,-.09,.16,1.34)];
    const body=[part(0,.60,tier>=2?1.08:.74,.32)];
    if(tier>=3)body.push(part(0,1.19,.96,1.20));
    else body.push(part(0,1.04,tier===2?.62:.44,.54));
    if(load>0)forks.push(part(0,0,1.02,1.03));
    return {forks,body};
  }
  return {box,fromEdges,circle,penetration,wallDepth,vehicle};
})();

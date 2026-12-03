// Les longueurs sont en mètres, les masses en kg et les angles en radians.
const PhysiqueAtelier=(()=>{
  const tau=Math.PI*2;
  const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
  const specs={
    cone:{r:.17,m:2,height:.51,drag:4.7,restitution:.15},
    box:{r:.245,m:6,height:.39,drag:4.15,restitution:.12},
    barrel:{r:.30,m:30,height:.88,drag:5.2,restitution:.20},
    roll:{r:.285,m:18,height:.57,drag:1.0,restitution:.24}
  };
  function body(kind,x,z,course=false){
    return {kind,x,z,...specs[kind],vx:0,vz:0,a:0,va:0,roll:0,tip:0,tipDir:0,tipped:false,course,home:{x,z}};
  }
  function momentum(p,nx,nz,vx,vz,sourceMass,restitution){
    const rel=(vx-p.vx)*nx+(vz-p.vz)*nz;if(rel<=0)return 0;
    const change=(1+restitution)*rel*(sourceMass/(sourceMass+p.m));
    const tangent=(vx-p.vx)*-nz+(vz-p.vz)*nx;
    p.vx+=change*nx;p.vz+=change*nz;
    p.va+=clamp(tangent,-3,3)*Math.min(.55,change*.22)*(p.kind==='roll'?.35:1);
    return rel;
  }
  function tip(p,hit){
    if(p.tipped||!((p.kind==='cone'&&hit>1)||(p.kind==='barrel'&&hit>1.85)))return false;
    p.tipped=true;p.tipDir=Math.atan2(p.vx,p.vz);return true;
  }
  function advance(p,dt){
    const spinDrag=Math.exp(-4*dt);p.a+=p.va*(1-spinDrag)/4;p.va*=spinDrag;
    if(p.tipped)p.tip=Math.min(1,p.tip+dt*(p.kind==='barrel'?2.35:4.7));
    if(p.kind==='roll'||p.kind==='barrel'&&p.tip>.97){
      // L’axe d’un mandrin est X. Un tonneau tombé a son axe dans le sens de sa chute.
      const a=p.kind==='roll'?p.a:p.tipDir+Math.PI/2,s=Math.sin(a),c=Math.cos(a);
      const forward=p.vx*s+p.vz*c,across=p.vx*c-p.vz*s;
      const drag=p.kind==='roll'?1.0:1.4,friction=Math.exp(-drag*dt),skid=Math.exp(-7*dt);
      const ds=forward*(1-friction)/drag,side=across*(1-skid)/7;
      p.x+=s*ds+c*side;p.z+=c*ds-s*side;p.roll+=ds/p.r;
      p.vx=s*forward*friction+c*across*skid;p.vz=c*forward*friction-s*across*skid;
    }else{
      const k=p.tipped?6:p.drag,decay=Math.exp(-k*dt);
      p.x+=p.vx*(1-decay)/k;p.z+=p.vz*(1-decay)/k;p.vx*=decay;p.vz*=decay;
    }
    if(Math.hypot(p.vx,p.vz)<.012)p.vx=p.vz=0;
    if(Math.abs(p.va)<.015)p.va=0;
  }
  function pack(p){
    const round=n=>Math.round(n*1000)/1000;
    return {kind:p.kind,x:round(p.x),z:round(p.z),a:round(p.a),vx:round(p.vx),vz:round(p.vz),va:round(p.va),
      tipped:p.tipped,tip:round(p.tip),tipDir:round(p.tipDir),roll:round(p.roll)};
  }
  function restore(p,o){
    if(!o||o.kind&&o.kind!==p.kind||![o.x,o.z,o.a,o.vx,o.vz,o.va].every(Number.isFinite))return;
    if(o.x< -6||o.x>6||o.z< -7.6||o.z>5.2)return;
    for(const n of ['x','z','a','vx','vz','va'])p[n]=o[n];
    p.tipped=!!o.tipped;p.tip=clamp(Number(o.tip)||0,0,1);p.tipDir=Number.isFinite(o.tipDir)?o.tipDir:0;p.roll=Number.isFinite(o.roll)?o.roll:0;
  }
  // Abscisse matérielle de la bande aux deux galets de guidage, dans l’ordre frein puis entrée.
  class Galets {
    constructor(){this.items=[{row:1,r:.13},{row:10,r:.09}].map(s=>({...s,angle:0,omega:0,mark:null}));}
    prime(route){for(const g of this.items)g.mark=route?.[g.row]?.material??null;}
    advance(route,dt,moving){
      if(!(dt>0))return;
      for(const g of this.items){
        const mark=route?.[g.row]?.material??null;
        if(mark!==null){
          const ds=g.mark===null?0:mark-g.mark;
          g.angle+=ds/g.r;g.omega=moving?ds/(dt*g.r):0;
        }else{
          const speed=Math.abs(g.omega),decel=2.8+.43*speed,duration=Math.min(dt,speed/decel);
          g.angle+=Math.sign(g.omega)*(speed*duration-.5*decel*duration*duration);
          g.omega=Math.sign(g.omega)*Math.max(0,speed-decel*dt);
        }
        g.angle%=tau;g.mark=mark;
      }
    }
    snapshot(){return this.items.map(g=>[g.angle,g.omega]);}
    restore(data,route){
      if(Array.isArray(data))this.items.forEach((g,i)=>{const a=data[i];if(Array.isArray(a)&&a.length===2&&a.every(Number.isFinite)){g.angle=a[0]%tau;g.omega=clamp(a[1],-200,200);}});
      this.prime(route);
    }
  }
  return {body,momentum,tip,advance,pack,restore,Galets};
})();

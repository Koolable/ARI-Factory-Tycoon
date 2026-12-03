// Squelette commun au joueur, au personnel et aux coéquipiers.
const AnimationAtelier=(()=>{
  const tau=Math.PI*2;
  const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
  const mix=(a,b,t)=>a+(b-a)*t;
  const smooth=t=>t*t*(3-2*t);
  const cycle=run=>1.18+.48*run;
  function rig(root){
    function joint(parent,x,y,z){
      const g=new THREE.Group();g.position.set(x,y,z);parent.add(g);return g;
    }
    const legs=[],arms=[];
    root.updateWorldMatrix(true,true);
    for(const [suffix,side] of [['01',1],['-01',-1]]){
      const hip=joint(root,.10*side,.92,0),knee=joint(hip,0,-.42,0),ankle=joint(knee,0,-.415,0);
      for(const n of [...root.children]){
        if(n.name==='thigh'+suffix)hip.attach(n);
        else if(n.name.startsWith('shin'+suffix))knee.attach(n);
        else if(n.name==='boot'+suffix)ankle.attach(n);
      }
      legs.push({hip,knee,ankle,side});
    }
    const spine=joint(root,0,.92,0),head=joint(spine,0,.63,0);
    for(const n of [...root.children]){
      if(n.name==='head')head.attach(n);
      else if(n.name==='torso'||n.name==='neck'||n.name.startsWith('shoulder'))spine.attach(n);
    }
    for(const [suffix,side] of [['L',1],['R',-1]]){
      const arm=spine.getObjectByName('shoulder'+suffix),elbow=joint(arm,0,-.30,0);
      for(const n of [...arm.children]){
        if(n.name.startsWith('farm'+suffix)||n.name==='hand'+suffix)elbow.attach(n);
      }
      // Le pli du coude répartit sa rotation sur plusieurs rangées du même tissu.
      const sleeve=arm.getObjectByName('sleeve'+suffix);
      if(sleeve){
        const shirt=new THREE.SkinnedMesh(sleeve.geometry,sleeve.material);
        shirt.name=sleeve.name;shirt.castShadow=shirt.receiveShadow=true;shirt.frustumCulled=false;
        arm.remove(sleeve);arm.add(shirt);arm.updateWorldMatrix(true,true);
        shirt.bind(new THREE.Skeleton([arm,elbow]));
      }
      const hand=elbow.getObjectByName('hand'+suffix);
      arms.push({arm,elbow,side,hand,socket:hand.getObjectByName('palmSocket'+suffix),
        open:hand.getObjectByName('fingersOpen'+suffix),closed:hand.getObjectByName('fingersClosed'+suffix),
        upper:elbow.position.length(),lower:hand.position.length(),
        startArm:new THREE.Quaternion(),startElbow:new THREE.Quaternion(),startHand:new THREE.Quaternion()});
    }
    return {root,legs,arms,spine,head,gaze:0,turn:0,lastYaw:null,tools:{},tool:'',grips:null,contactTime:0,
      balance:{x:null,z:0,vx:0,vz:0,front:0,side:0},iris:[root.getObjectByName('irisL'),root.getObjectByName('irisR')],
      delay:((root.id*37)%109)/41,eyes:[root.getObjectByName('eyeL'),root.getObjectByName('eyeR')],pony:root.getObjectByName('ponytail')};
  }
  // La cible est le centre du tube dans la main fermée. Résolution dans le repère du buste
  // pour tenir compte de la taille du personnage, du roulis et de l'inclinaison des épaules.
  const down=new THREE.Vector3(0,-1,0),inverseSpine=new THREE.Matrix4(),spineRotation=new THREE.Quaternion();
  const axis=new THREE.Vector3(),pole=new THREE.Vector3(),upper=new THREE.Vector3(),lower=new THREE.Vector3();
  const wrist=new THREE.Vector3(),offset=new THREE.Vector3(),scale=new THREE.Vector3();
  const aimUpper=new THREE.Quaternion(),aimElbow=new THREE.Quaternion(),aimHand=new THREE.Quaternion();
  const gripRotation=new THREE.Quaternion(),normalRotation=new THREE.Quaternion(),angles=new THREE.Euler();
  function gripArms(r,grips,dt){
    const changed=r.grips!==grips;
    if(changed){r.contactTime=0;r.grips=grips;}
    r.contactTime=Math.min(.18,r.contactTime+dt);
    const blend=smooth(r.contactTime/.18);
    r.spine.updateWorldMatrix(true,false);
    inverseSpine.copy(r.spine.matrixWorld).invert();
    r.spine.matrixWorld.decompose(wrist,spineRotation,scale);spineRotation.invert();
    for(let i=0;i<r.arms.length;i++){
      const limb=r.arms[i],{arm,elbow,hand,socket,side}=limb,grip=grips[i];
      if(changed){limb.startArm.copy(arm.quaternion);limb.startElbow.copy(elbow.quaternion);limb.startHand.copy(hand.quaternion);}
      grip.updateWorldMatrix(true,false);
      grip.matrixWorld.decompose(wrist,gripRotation,scale);
      gripRotation.premultiply(spineRotation);
      wrist.applyMatrix4(inverseSpine).sub(offset.copy(socket.position).applyQuaternion(gripRotation));
      axis.subVectors(wrist,arm.position);
      const distance=clamp(axis.length(),Math.abs(limb.upper-limb.lower)+.0001,limb.upper+limb.lower-.0001);
      axis.normalize();
      // Le coude reste sous la main et à l'extérieur du torse, y compris au braquage maximal.
      pole.set(side*.51,-.89,.38);pole.addScaledVector(axis,-pole.dot(axis));
      if(pole.lengthSq()<.00001)pole.set(1,0,0).addScaledVector(axis,-axis.x);
      pole.normalize();
      const along=(limb.upper**2-limb.lower**2+distance**2)/(2*distance);
      upper.copy(axis).multiplyScalar(along).addScaledVector(pole,Math.sqrt(Math.max(0,limb.upper**2-along**2)));
      lower.copy(axis).multiplyScalar(distance).sub(upper).normalize();
      aimUpper.setFromUnitVectors(down,upper.normalize());
      lower.applyQuaternion(aimElbow.copy(aimUpper).invert());
      aimElbow.setFromUnitVectors(down,lower);
      aimHand.copy(aimUpper).multiply(aimElbow).invert().multiply(gripRotation);
      arm.quaternion.slerpQuaternions(limb.startArm,aimUpper,blend);
      elbow.quaternion.slerpQuaternions(limb.startElbow,aimElbow,blend);
      hand.quaternion.slerpQuaternions(limb.startHand,aimHand,blend);
      limb.open.visible=blend<.66;limb.closed.visible=!limb.open.visible;
    }
  }
  function accessory(r,kind){
    const mount=kind==='sample'?r.spine:r.arms[1].hand;
    const g=new THREE.Group();mount.add(g);
    const mat=(color,metalness=0,roughness=.55)=>new THREE.MeshStandardMaterial({color,metalness,roughness});
    const add=(geom,m,x,y,z)=>{
      const mesh=new THREE.Mesh(geom,m);mesh.position.set(x,y,z);mesh.castShadow=true;g.add(mesh);return mesh;
    };
    const B=(w,h,d)=>new THREE.BoxGeometry(w,h,d);
    if(kind==='sample'){
      g.position.set(0,.23,-.27);
      const rubber=mat(0x293535),metal=mat(0x92a2a3,.65,.32),strap=mat(0xf5b956);
      add(new THREE.CylinderGeometry(.104,.104,.32,20),rubber,0,0,0).rotation.z=Math.PI/2;
      for(const x of [-.163,.163])add(new THREE.CylinderGeometry(.11,.11,.015,20),metal,x,0,0).rotation.z=Math.PI/2;
      add(new THREE.CylinderGeometry(.107,.107,.04,20),strap,0,0,0).rotation.z=Math.PI/2;
      g.userData.grips=[1,-1].map(side=>{
        add(new THREE.CylinderGeometry(.024,.024,.059,14),metal,side*.191,0,0).rotation.z=Math.PI/2;
        const h=new THREE.Object3D();h.position.set(side*.195,0,0);h.rotation.set(.72,side*.17,side*.05);g.add(h);return h;
      });
    }else if(kind==='scanner'){
      g.position.set(0,-.065,0);const dark=mat(0x20363d),trim=mat(0xf4ac35);
      add(B(.042,.09,.04),dark,0,-.008,0);
      add(B(.074,.10,.045),trim,0,-.086,-.005);
      add(B(.058,.051,.003),new THREE.MeshBasicMaterial({color:0x9aeaca}),0,-.073,-.03);
      const beam=add(new THREE.ConeGeometry(.045,.40,8,1,true),new THREE.MeshBasicMaterial({color:0x6fffca,transparent:true,opacity:.27,depthWrite:false}),0,-.335,0);
      beam.castShadow=false;g.userData.beam=beam;
    }else if(kind==='wrench'){
      g.position.set(0,-.055,0);const metal=mat(0xd0dadd,.8,.28);
      add(B(.023,.22,.02),metal,0,-.044,0);add(B(.034,.10,.031),mat(0x287a78),0,.015,0);
      add(new THREE.TorusGeometry(.027,.009,6,14),metal,0,-.177,0);
    }else if(kind==='phone'){
      g.position.set(0,-.07,0);
      add(B(.052,.109,.015),mat(0x172327),0,0,0);
      add(B(.043,.085,.003),new THREE.MeshBasicMaterial({color:0x7ab5a8}),0,0,-.01);
    }
    return g;
  }
  function showTool(r,kind,time,scanning){
    if(kind!==r.tool){
      if(r.tools[r.tool])r.tools[r.tool].visible=false;
      r.tool=kind;
      if(kind){if(!r.tools[kind])r.tools[kind]=accessory(r,kind);r.tools[kind].visible=true;}
    }
    if(kind==='scanner'){
      const beam=r.tools.scanner.userData.beam;
      beam.material.opacity=(scanning?.35:.10)+.12*(.5+.5*Math.sin(time*8));
    }
  }

  // Pendant l'appui, la semelle recule de la distance parcourue par le bassin.
  // Deux segments de longueur fixe placent le genou sans étirer la jambe.
  function legsPose(r,s,move,run,rootLift,k){
    const stance=mix(.58,.46,run),length=cycle(run),back=s.backward?-1:1;
    for(const {hip,knee,ankle,side} of r.legs){
      const phase=((s.phase/tau+(side>0?0:.5))%1+1)%1;
      let h,a,boot;
      if(s.seated){
        h=1.38+side*.06*(s.steer||0);a=-1.52;boot=-.13;
      }else if(s.air){
        const rise=clamp((s.vy||0)/4,-1,1);
        h=.61+.22*rise+side*.22;a=-1.04-.27*rise;boot=-.16;
      }else{
        const down=phase<stance,t=down?phase/stance:(phase-stance)/(1-stance);
        const swing=down?0:Math.sin(Math.PI*t);
        const z=length*stance*(down?t-.5:.5-smooth(t))*move*back;
        boot=move*(down?mix(.17,-.28,smooth(t)):.22*Math.sin(t*Math.PI)-.18*(1-t))*back;
        const lift=swing*swing*(.14+.11*run)*move;
        const ankleY=.085+lift+Math.max(0,-boot*.17,boot*.075);
        const dy=.92+rootLift-ankleY,dist2=z*z+dy*dy;
        a=-Math.acos(clamp((dist2-.42**2-.415**2)/(2*.42*.415),-.97,.99995));
        h=Math.atan2(-z,dy)-Math.atan2(.415*Math.sin(a),.42+.415*Math.cos(a));
      }
      hip.rotation.x=mix(hip.rotation.x,h,k);knee.rotation.x=mix(knee.rotation.x,a,k);
      ankle.rotation.x=boot-hip.rotation.x-knee.rotation.x;
      hip.rotation.z=move*.025*Math.cos(s.phase)*side;
    }
  }
  function balance(r,s,dt){
    const b=r.balance,dx=b.x===null?0:s.x-b.x,dz=b.x===null?0:s.z-b.z;
    b.x=s.x;b.z=s.z;
    if(dt<=0)return b;
    if(dt>.24||Math.hypot(dx,dz)>Math.max(.85,dt*6)){b.vx=b.vz=b.front=b.side=0;return b;}
    const vx=dx/dt,vz=dz/dt,k=1-Math.exp(-7*dt);
    const ax=(vx-b.vx)*7,az=(vz-b.vz)*7,sy=Math.sin(s.yaw),cy=Math.cos(s.yaw);
    b.vx+=k*(vx-b.vx);b.vz+=k*(vz-b.vz);
    b.front+=k*(clamp((-ax*sy-az*cy)*.019,-.13,.13)-b.front);
    b.side+=k*(clamp((ax*cy-az*sy)*.014,-.10,.10)-b.side);return b;
  }
  function pose(r,s,dt){
    const time=s.time,drive=!!s.drive,air=!!s.air,run=clamp(s.run||0,0,1);
    const move=s.seated||s.platform||air?0:clamp(s.move||0,0,1);
    const phase=s.phase,sn=Math.sin(phase),breath=Math.sin(time*1.9);
    const k=1-Math.exp(-22*dt),kFast=1-Math.exp(-36*dt);
    const gesture=s.gesture||'',t=clamp(s.gestureT||0,0,1),reach=Math.sin(Math.PI*t);
    const picking=gesture==='take'||gesture==='give',crouch=Math.max(s.land||0,picking?reach*.82:0);
    const lift=s.seated?.685-.92*r.root.scale.y:s.platform?.14:air?0:-.008-move*(.062+.027*run)+
      (.018+.013*run)*move*Math.cos(phase*2)-.17*crouch;
    r.root.position.set(s.x,s.y+lift,s.z);r.root.rotation.set(0,s.yaw,0);
    legsPose(r,s,move,run,s.platform?0:lift,kFast);
    const yawDelta=r.lastYaw===null?0:Math.atan2(Math.sin(s.yaw-r.lastYaw),Math.cos(s.yaw-r.lastYaw));
    r.lastYaw=s.yaw;r.turn=mix(r.turn,clamp(-yawDelta/Math.max(.016,dt)*.055,-.15,.15),1-Math.exp(-9*dt));
    const effort=s.effort||0,steer=clamp(s.steer||0,-1.4,1.4);
    let lean=-move*(.065+.17*run)-.47*crouch+(s.seated?.06:drive?-.08-.20*effort:0);
    const weight=balance(r,s,dt),push=clamp(s.push||0,0,1);
    if(!drive&&!air)lean-=weight.front+.16*push;
    let twist=sn*(.12+.05*run)*move,bank=r.turn*move+(drive||air?0:weight.side),look=s.look||0;
    let tool=['scanner','wrench','sample','phone'].includes(s.tool)?s.tool:'';
    if(s.carry){tool='sample';lean-=.10;twist*=.35;}
    if(gesture==='scan')tool='scanner';
    if(gesture==='adjust')tool='wrench';
    if(drive){tool='';twist=steer*(s.seated?.14:.06);look=s.backward?(steer>0?.90:-.90):-.24*steer;bank-=.07*steer;}
    if((gesture==='scan'||gesture==='adjust')&&!drive){lean-=.11;twist+=.17;}
    r.spine.rotation.x=mix(r.spine.rotation.x,lean+.013*breath,k);
    r.spine.rotation.y=twist;r.spine.rotation.z=bank+move*.038*Math.cos(phase);
    r.gaze=mix(r.gaze,clamp(look,-1.05,1.05),1-Math.exp(-5*dt));
    r.head.rotation.set(-r.spine.rotation.x*.52+(s.panel?.18:0)+(picking?.22*reach:0),r.gaze,-r.spine.rotation.z*.58);
    showTool(r,tool,time,gesture==='scan');
    const carryGrips=s.carry&&tool==='sample'&&(!picking||gesture==='take'&&t>.54)?r.tools.sample.userData.grips:null;
    if(drive&&s.grips||carryGrips){
      gripArms(r,drive?s.grips:carryGrips,dt);
    }else{
      r.grips=null;
      for(const {arm,elbow,hand,side,open,closed} of r.arms){
        open.visible=true;closed.visible=false;
        let ax=-Math.cos(phase-.22)*side*(.42+.31*run)*move,el=.13+run*.85+move*.22;
        let az=side*.09,ay=0,wrist=0;
        if(!drive&&!air&&push>.03){ax=mix(ax,.84,push);el=mix(el,.67,push);}
        if(s.armL||s.armR){
          const hold=side===1?s.armL:s.armR;if(hold){ax=hold[0];el=hold[1];}
        }
        if(air){ax=.8+clamp((s.vy||0)/4,-1,1)*.52+side*.32;az=side*.26;el=.65;}
        if(s.panel){ax=.55+(side<0?.12*Math.sin(time*2.7):0);el=1.06;}
        if(s.carry||picking){
          const gathering=picking?reach:0;
          ax=.49+gathering*.53;el=1.18-gathering*.46;az=-side*.13;ay=side*.18;
        }
        if(tool==='phone'&&side<0){ax=.8;el=1.85;ay=.23;wrist=-.27;}
        if(tool==='scanner'&&side<0){
          ax=.93+.13*Math.sin(time*3.4);el=.56;ay=.23*Math.sin(time*4);wrist=.13*Math.sin(time*6);
        }
        if(tool==='wrench'){
          const pull=gesture==='adjust'?(1-Math.cos(time*7))*.5:.08;
          ax=side<0?1.13+.28*pull:.74;el=side<0?.64-.32*pull:.86;ay=side<0?-.2:.1;wrist=side<0?.58*pull:0;
        }
        if(gesture==='receive'){ax=.66+.54*reach;el=1.02-.57*reach;az=-side*.11;ay=side*.16;}
        if(gesture==='lever'&&side<0){ax=mix(ax,1.49,reach);el=mix(el,.2,reach);}
        if(gesture==='celebrate'&&!drive){ax=mix(ax,2.85,reach);el=.45;az=side*.30;}
        arm.quaternion.slerp(normalRotation.setFromEuler(angles.set(ax,ay,az)),k);
        elbow.quaternion.slerp(normalRotation.setFromEuler(angles.set(el,0,0)),k);
        hand.quaternion.slerp(normalRotation.setFromEuler(angles.set(0,0,wrist)),k);
      }
    }
    const clock=time+r.delay,blink=Math.abs((clock%(4.1+.23*r.delay))-.55);
    for(const iris of r.iris)if(iris){iris.position.x=clamp(r.gaze*.0026+.00055*Math.sin(clock*1.1),-.003,.003);iris.position.y=-.0006*(picking||s.panel?1:0);}
    for(const eye of r.eyes)if(eye)eye.scale.y=blink<.095?.1+.9*blink/.095:1;
    if(r.pony)r.pony.rotation.x=.45+.21*move*Math.sin(phase-.65)+.035*breath;
  }
  return {rig,pose,cycle};
})();

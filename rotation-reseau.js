/* Position estimée à l'écran uniquement : l'hôte reste maître de la simulation. */
((root)=>{
  const TAU=Math.PI*2, LIMITE_MS=900, LISSAGE_MS=140;
  const ecart=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
  class RotationReseau {
    constructor(){this.reset();}
    reset(){this.packet=null;}
    age(now){return this.packet?Math.max(0,now-this.packet.at):Infinity;}
    stale(now){return this.age(now)>=LIMITE_MS;}
    angle(now){
      const p=this.packet;
      if(!p)return null;
      const t=Math.min(this.age(now),LIMITE_MS);
      return p.angle+p.speed*t/1000+p.offset*Math.exp(-t/LISSAGE_MS);
    }
    accept(angle,rpm,clock,now,installed){
      if(![angle,rpm,clock,now].every(Number.isFinite))return;
      const p=this.packet,speed=installed?rpm*TAU/60*clock:0;
      const old=this.angle(now);
      // Arrêt, changement de bobine et retour après coupure : priorité à l'angle réel.
      const offset=p&&p.installed&&installed&&speed&&Math.sign(speed)===Math.sign(p.speed)
        &&!this.stale(now)?ecart(old,angle):0;
      this.packet={angle,speed,at:now,offset,installed};
    }
  }
  if(typeof module==='object'&&module.exports)module.exports=RotationReseau;
  else root.RotationReseau=RotationReseau;
})(globalThis);

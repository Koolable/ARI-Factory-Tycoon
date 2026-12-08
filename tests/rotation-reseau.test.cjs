const test=require('node:test');
const assert=require('node:assert/strict');
const Rotation=require('../rotation-reseau.js');
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} vs ${b}`);
test('avance dans les deux sens et tient compte de la cadence',()=>{
  const r=new Rotation();r.accept(0,30,2,100,true);
  near(r.angle(600),Math.PI);
  r.accept(3,-30,1,700,true);near(r.angle(800),3-Math.PI/10);
});
test('les messages irréguliers ne font pas sauter le repère sur une image',()=>{
  const r=new Rotation();r.accept(10,8,2,100,true);
  const old=r.angle(360);r.accept(old+.4,9,2,360,true);
  near(r.angle(360),old);
  assert.ok(Math.abs(r.angle(760)-(old+.4+9*2*Math.PI/60*2*.4))<.03);
});
test('le rendu se fige sans signal et repart sur une nouvelle mesure',()=>{
  const r=new Rotation();r.accept(.3,10,1,0,true);
  assert.equal(r.stale(899),false);assert.equal(r.stale(900),true);
  near(r.angle(901),r.angle(3000));
  r.accept(5,10,1,3100,true);near(r.angle(3100),5);
});
test('arrêt, changement de bobine et départ de salle effacent la prédiction',()=>{
  const r=new Rotation();r.accept(2,30,1,100,true);
  r.accept(3,0,1,300,true);near(r.angle(400),3);
  r.accept(0,10,1,500,false);near(r.angle(600),0);
  r.reset();assert.equal(r.angle(600),null);
});

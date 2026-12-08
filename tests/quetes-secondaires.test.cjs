const test=require('node:test');
const assert=require('node:assert/strict');
const{readFileSync}=require('node:fs');
const{resolve}=require('node:path');
const vm=require('node:vm');
const source=readFileSync(resolve(__dirname,'../tournees.js'),'utf8');
const T=vm.runInNewContext(source+'\nTournees');
test('les douze nouvelles quêtes ont des parcours jouables et une prime',()=>{
 assert.equal(T.cards.length,18);
 for(let kind=6;kind<18;kind++){
  const f=T.fresh();
  assert.equal(T.start(f,kind,0,0,true),true);
  const route=Array.from(T.steps(kind,f.run.variant));
  let owner='a';
  for(let i=0;i<route.length;i++){
   const {action}=route[i],who=f.run.pair?(i%2?'b':'a'):action==='pass'?'b':owner;
   if(action==='pass')owner=who;
   const val=action==='decision'?'approve':['scan','adjust'].includes(action)?T.band(f).center:0;
   const result=T.finishStep(f,i+1,1,i,who,val);
   assert.ok(result&&!result.miss,T.cards[kind].name+' étape '+i);
   if(i<route.length-1)assert.equal(result.next,true);
   else assert.ok(result.reward>=T.cards[kind].pay);
  }
  assert.equal(f.run,null);
  assert.equal(f.stamps,0);
 }
});
test('Bobine douteuse : les 4 variantes ont des indices cohérents et le mauvais verdict réduit la prime',()=>{
 for(let serial=0;serial<4;serial++){
  const f=T.fresh();f.serial=serial;
  T.start(f,6,0,serial);
  assert.match(T.clue(f.run),serial%2?/effiloché/:/propre/);
  T.finishStep(f,1,serial+1,0,'a',0);
  assert.match(T.clue(f.run),serial>=2?/différent/:/conforme/);
  T.finishStep(f,2,serial+1,1,'a',0);
  assert.equal(T.finishStep(f,3,serial+1,2,'a',serial?'approve':'reject').diagnostic,true);
  const resumed=T.restore(JSON.parse(JSON.stringify(f)));
  const win=T.finishStep(resumed,4,serial+1,2,'a',serial?'reject':'approve');
  assert.equal(win.reward,Math.floor(T.cards[6].pay*.65));
 }
});
test('les anciennes sauvegardes restent lisibles et le quatrième poste reste actif après reprise',()=>{
 const old=T.restore({best:[5,9,10,20,19,21],serial:10,next:2});
 assert.equal(old.best[5],21);assert.equal(old.best.length,18);assert.equal(old.next,2);
 const f=T.fresh();T.start(f,15,0,0,true);
 for(let i=0;i<3;i++)T.finishStep(f,i+1,1,i,i%2?'b':'a',T.band(f).center);
 assert.equal(f.run.leg,3);
 const resumed=T.restore(JSON.parse(JSON.stringify(f)));
 assert.equal(resumed.run.leg,3);
 assert.equal(T.finishStep(resumed,5,1,3,'a',0),null);
 assert.ok(T.finishStep(resumed,5,1,3,'b',0).reward>=185);
});

const test=require('node:test');
const assert=require('node:assert/strict');
const{readFileSync}=require('node:fs');
const{resolve}=require('node:path');
const vm=require('node:vm');
const context=vm.createContext({URL,window:{},setTimeout,clearTimeout});
for(const f of ['tournees.js','escouade.js','tycoon.js']){
 vm.runInContext(readFileSync(resolve(__dirname,'..',f),'utf8'),context);
}
const {Tournees,Escouade,Tycoon}=vm.runInContext('({Tournees,Escouade,Tycoon})',context);
test('une invitation ne transmet que le nom du salon et encode les accents',()=>{
 const url=Escouade.lien('https://atelier.test/jeu-operateur.html?debug=rotation#menu',' Équipe 7! ');
 assert.equal(url,'https://atelier.test/jeu-operateur.html?salle=%C3%89quipe+7');
 assert.equal(Escouade.lire(url),'Équipe 7');
 assert.equal(Escouade.lire(url+'&salle=autre'),'');
 assert.equal(Escouade.lien('file:///jeu.html','Équipe'),'');
 assert.equal(Escouade.lire('https://atelier.test/?salle=!!!'),'');
});
test('le relais ne crédite que le bon joueur et paie la prime chrono',()=>{
 const f=Tournees.fresh();assert.equal(Tournees.start(f,3,0,0),true);
 Tournees.finishStep(f,9,1,0,'hote');Tournees.finishStep(f,14,1,1,'invite');
 assert.equal(Tournees.finishStep(f,25,1,2,'hote'),null);
 const r=Tournees.finishStep(f,35,1,2,'invite');
 assert.equal(r.reward,200);assert.equal(r.speedBonus,40);assert.equal(f.relays,1);
});
test('les objectifs créditent la caisse une seule fois après restauration',()=>{
 const e=new Tycoon.Economy();e.tour.relays=1;e.tour.best[4]=31;
 assert.equal(e.checkAchievements().filter(a=>a.id.startsWith('dispatch-')).length,2);
 assert.equal(e.cash,240);assert.equal(e.checkAchievements().length,0);
 const fresh=new Tycoon.Economy();fresh.restore(JSON.parse(JSON.stringify(e)));
 assert.equal(fresh.cash,240);assert.equal(fresh.checkAchievements().length,0);
});
test('Alerte atelier alterne les joueurs, conserve le poste et paie le chrono',()=>{
 const f=Tournees.fresh();assert.equal(Tournees.start(f,5,0,0,true),true);
 assert.equal(Tournees.finishStep(f,5,1,0,'hote').restarted,true);
 assert.equal(Tournees.finishStep(f,8,1,1,'hote'),null);
 const r=Tournees.restore(JSON.parse(JSON.stringify(f)));
 assert.equal(r.run.lastActor,'hote');
 assert.equal(Tournees.finishStep(r,12,1,1,'invite').restarted,true);
 const fin=Tournees.finishStep(r,25,1,2,'hote');
 assert.equal(fin.reward,250);
 assert.equal(r.stamps,0);assert.equal(r.best[5],25);
});
test('Alerte atelier est aussi jouable en solo, et expire à 50 s',()=>{
 const f=Tournees.fresh();Tournees.start(f,5,0,0);
 assert.equal(Tournees.finishStep(f,10,1,0,'solo').restarted,true);
 assert.equal(Tournees.finishStep(f,15,1,1,'solo').restarted,true);
 assert.equal(Tournees.expire(f,50),true);
 assert.equal(Tournees.finishStep(f,50,1,2,'solo'),null);
});

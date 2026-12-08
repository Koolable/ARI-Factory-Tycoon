(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();
  else root.RolesAtelier=factory();
})(typeof globalThis!=='undefined'?globalThis:this,()=>{
  const roles=Object.freeze({
    production:Object.freeze({nom:'Pupitre',places:1,detail:'Pilote le moteur et surveille l’enroulement.'}),
    manutention:Object.freeze({nom:'Manutention',places:2,detail:'Prépare les bobines et déplace les palettes.'}),
    livraison:Object.freeze({nom:'Livraison',places:1,detail:'Gère les commandes et charge le camion.'}),
    libre:Object.freeze({nom:'Renfort',places:Infinity,detail:'Aide où il y a du travail, sans prendre de place spécialisée.'})
  });
  const valide=id=>typeof id==='string'&&Object.hasOwn(roles,id);
  const lire=id=>valide(id)?id:'libre';
  function compte(players,id){let n=0;for(const p of players.values())if(lire(p.role)===id)n++;return n;}
  function affecter(players,participant,id){
    if(!valide(id)||!players.has(participant))return 'invalide';
    const p=players.get(participant);
    if(lire(p.role)===id)return 'identique';
    if(compte(players,id)>=roles[id].places)return 'complet';
    p.role=id;return 'ok';
  }
  // Affectations d’appoint calculées sans modifier les places réservées.
  function couverture(players){
    const plan=new Map(Array.from(players,([id,p])=>[id,lire(p.role)==='libre'?[]:[lire(p.role)]]));
    const listes=[...plan.values()],postes=['production','manutention','livraison'];
    if(!listes.length)return plan;
    for(const poste of postes){
      if(listes.some(attributions=>attributions.includes(poste)))continue;
      const minimum=Math.min(...listes.map(attributions=>attributions.length));
      const candidats=listes.filter(attributions=>attributions.length===minimum);
      const cible=(poste==='livraison'&&candidats.find(attributions=>attributions.includes('manutention')))||candidats[0];
      cible.push(poste);
    }
    const libre=listes.find(attributions=>!attributions.length);
    if(libre&&listes.filter(attributions=>attributions.includes('manutention')).length<roles.manutention.places)libre.push('manutention');
    return plan;
  }
  return {roles,valide,lire,compte,affecter,couverture};
});

// Invitations et objectifs : aucun accès au stockage ou au réseau depuis ce module.
const Escouade=(()=>{
  const salle=code=>typeof code==='string'?code.replace(/[^\p{L}\p{N} _\-'.]/gu,'').trim().slice(0,24).trim():'';
  const lire=adresse=>{
    const url=new URL(adresse);
    const valeurs=url.searchParams.getAll('salle');
    return valeurs.length===1?salle(valeurs[0]):'';
  };
  function lien(adresse,code){
    const url=new URL(adresse);
    const nom=salle(code);
    if(!nom||!['http:','https:'].includes(url.protocol))return '';
    url.search='';url.hash='';url.searchParams.set('salle',nom);return url.href;
  }
  const niveau=(e)=>[
    {id:'dispatch-relais',titre:'Passage de témoin',cible:1,actuel:e.tour.relays,prime:60,unite:'relais à deux'},
    {id:'dispatch-balises',titre:'Équipe éclair',cible:1,actuel:+(e.tour.best[4]>0&&e.tour.best[4]<=35),prime:80,unite:'chasse aux balises en 35 s max'},
    {id:'dispatch-livraisons',titre:'Atelier en cadence',cible:5,actuel:e.shipped,prime:120,unite:'bobines vendues'},
    {id:'dispatch-commandes',titre:'Quai prioritaire',cible:3,actuel:e.contractsDone,prime:180,unite:'commandes livrées'}
  ];
  return {salle,lire,lien,niveau};
})();

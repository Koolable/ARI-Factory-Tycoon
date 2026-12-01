ARI FACTORY TYCOON — MISE A JOUR COOPERATIVE SYNCHRONISEE
==========================================================

Ce ZIP contient le jeu complet, avec index.html et jeu-operateur.html a la racine,
plus le serveur Node dans multijoueur/serveur.js.

CE QUI EST PARTAGE PAR SALLE
- Les joueurs, leurs positions, leurs apparences et le chat.
- L'economie cooperative (caisse, achats, productions, commandes, ventes,
  ameliorations, stock, salaires et compteurs).
- L'etat de la bobine (longueur, vitesse, sens), et les commandes de machine.
- La position du transpalette, les chargements/dechargements et les palettes.
- Les objets mobiles de l'usine, les incidents et les evenements de machine.
- Le camion, les lignes automatiques, les employes et leur progression economique.

L'hote de la salle effectue la simulation physique ; les autres voient son etat.
Si l'hote quitte, le serveur choisit un nouvel hote parmi les joueurs restants.
Lorsque le dernier joueur quitte une salle, elle est supprimee : la prochaine
session repart de zero. Les parties solo restent stockees dans le navigateur
et sont restaurees lorsque l'on quitte le multijoueur.

IMPORTANT
- Les tests syntaxiques JS et des echanges reseau avec deux clients sont passes.
- Test reel de gameplay a deux navigateurs encore necessaire : collisions fines,
  prises de commandes simultanees et interaction avec un transpalette en mouvement
  peuvent demander des ajustements. Evitez de conduire le meme transpalette a deux.
- Les salles sont en memoire : le redemarrage/veille de Render reinitialise l'etat.
  Une base de donnees sera necessaire pour une sauvegarde permanente du cooperatif.
- Les commandes partagees sont prevues pour une partie amicale, non pour un serveur
  public resistant a la triche ou aux commandes malveillantes.

SUR GITHUB / RENDER
- Gardez Root Directory : ARI_Factory_Tycoon_itchio si tous les fichiers
  sont dans ce dossier GitHub.
- Start Command : node multijoueur/serveur.js
- Build Command : echo ready
- Si le jeu original est deja sur GitHub : seuls jeu-operateur.js et
  multijoueur/serveur.js ont ete modifies. Vous pouvez ne remplacer que ces deux
  fichiers dans le dossier ARI_Factory_Tycoon_itchio.
- Le ZIP complet est une archive de sauvegarde. Dans GitHub, n'envoyez pas le ZIP
  lui-meme : envoyez les fichiers a l'interieur. GitHub web peut limiter les
  fichiers de plus de 25 Mo ; la video presente dans le projet peut depasser
  cette limite. Si elle est deja sur GitHub, ne la renvoyez pas.

TEST CONSEILLE
1. Ouvrir https://ari-factory-tycoon.onrender.com/jeu-operateur.html
2. PC + telephone : rejoindre exactement la meme salle.
3. Verifier que la rotation et le remplissage de la bobine sont identiques.
4. Commander, prendre, charger, decharger et vendre une bobine.
5. Verifier sur les deux appareils caisse, stocks, progres et livraison.
6. Quitter la salle : la partie solo doit reapparaitre intacte.

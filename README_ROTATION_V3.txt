ARI Factory Tycoon — correction rotation visible V3

Source : archive complète CORRECTIF V2 fournie dans la conversation.

FICHIERS MODIFIES :
- jeu-operateur.js : angle 3D directement issu du serveur, animation de la vue 2D sur mobile
- enroulement.js : repères jaunes fixés sur les flasques tournants
- jeu-operateur.html : actualisation version JS (anti-cache)

GITHUB : remplacer ces TROIS fichiers à l'endroit où se trouve index.html. Ne pas déplacer les dossiers.
Render : Root Directory doit pointer vers le dossier contenant index.html et multijoueur/serveur.js.
Tester après Live : PC + téléphone dans même salle ; utiliser Ctrl+F5 sur PC et rouvrir l'onglet sur téléphone.
L'angle 3D suit l'état transmis par l'hôte. En cas d'image 2D sur téléphone, un repère mobile apparaît sur la bobine.
Ne peut pas garantir le rendu 3D sur tous les appareils sans test navigateur réel.

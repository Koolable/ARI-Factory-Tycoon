ARI FACTORY TYCOON — VERSION COMPLETE SOLO / COOP

Ce ZIP contient TOUS les fichiers du jeu et les correctifs coopératifs.

CHEF D’ATELIER
- En jeu, P ouvre le planning, la fidélité des clients et l’aménagement.
- Les lignes 2 et 3 déposent leurs bobines sur les trois cases de sortie. Une ligne attend si la sortie est pleine.
- Avec l’engin arrêté, R prend une palette préparée. V dépose une bobine pleine sur une case ou l’expédie au quai.
- Au pupitre, le bouton de diagnostic ouvre l’intervention correspondant à la panne.
- Les modifications du planning et du plan de l’atelier sont communes en coopération.

POUR GITHUB ET RENDER
- Extraire le contenu du ZIP au même niveau que le fichier index.html du dépôt. Garder le sous-dossier multijoueur.
- Si index.html est à la racine du dépôt, laisser Root Directory vide. Sinon, indiquer son dossier.
- Build Command : echo ready
- Start Command : node multijoueur/serveur.js

MULTIJOUEUR :
- Les joueurs rejoignent la même salle par le bouton Multijoueur.
- Une nouvelle salle commence avec une économie neuve.
- Tant qu'un joueur reste connecté, la salle continue.
- Une salle vide est supprimée et redémarre à zéro au prochain lancement.
- La partie solo est stockée séparément dans le navigateur, et restaurée à la sortie du multi.

IMPORTANT :
- Cette version coopérative est expérimentale. Certains objets physiques et achats simultanés peuvent encore être désynchronisés.
- Les sessions coop ne sont pas sauvegardées durablement et seront perdues si Render redémarre ou se met en veille.
- Le jeu solo est sauvegardé localement : une suppression des données du navigateur peut effacer cette sauvegarde.

ARI FACTORY TYCOON — VERSION COMPLETE SOLO / COOP

Ce ZIP contient TOUS les fichiers du jeu et les correctifs coopératifs.

POUR GITHUB :
- Dans le dépôt actuel, ouvre ARI_Factory_Tycoon_itchio.
- Remplace les fichiers existants par ceux de ce ZIP, sans ajouter un dossier supplémentaire.
- Laisse index.html, jeu-operateur.html et tycoon.js au même niveau.
- Conserve le sous-dossier multijoueur et son serveur.js.
- Valide les modifications avec Commit changes.

POUR RENDER (service existant) :
- Root Directory : ARI_Factory_Tycoon_itchio
- Language : Node
- Build Command : echo ready
- Start Command : node multijoueur/serveur.js
- Instance : Free
- Si Auto-Deploy est actif, Render redéploie après le commit.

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

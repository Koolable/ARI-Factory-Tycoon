ARI FACTORY TYCOON — OPTIMISATION (sans changement de gameplay)
================================================================

CHARGEMENT ET RÉSEAU (multijoueur/serveur.js)
- Compression gzip des fichiers texte (gardée en mémoire) : premier chargement du jeu 6,8 Mo → 1,9 Mo.
- Revalidation (ETag) : un fichier inchangé n'est plus retéléchargé (réponse 304, 0 octet).
  Les mises à jour sont toujours prises en compte immédiatement.
- Vidéo lue par morceaux (Range / 206) : nécessaire sur iPhone/iPad, et permet d'avancer dans la vidéo.
- /favicon.ico ne provoque plus d'erreur 404.

JEU (jeu-operateur.js, tycoon.js)
- Formatage de l'argent : formateur réutilisé (56 × plus rapide, affichage identique).
- Décodage du modèle 3D au chargement : 427 ms → 20 ms (même résultat octet par octet).
- Éléments de l'interface mémorisés au lieu d'être recherchés des centaines de fois par image.
- Styles de l'interface écrits seulement quand ils changent.
- Éclairage de la journée : plus de création d'objets à chaque image.
- Boutique ouverte rafraîchie ~7 fois/s au lieu de 60 (les achats restent instantanés).
- Multijoueur : l'état n'est plus converti en texte 2 à 3 fois avant chaque envoi.
- Fuites de mémoire corrigées : bulles de chat, joueurs qui partent, changement d'apparence.

BUGS CORRIGÉS
- Flotte de camions : l'animation du camion utilisait toujours un trajet de 20 s ; avec 12 s ou 6 s,
  le camion disparaissait sans partir. Il part et revient maintenant normalement.
- Le balancement de la bobine sur la palette était calculé deux fois par image chez l'hôte.

SITE (index.html)
- Même décodage rapide du modèle 3D.
- L'image de l'arbre est chargée directement (Arbre_carre.webp) au lieu d'un essai .png en échec.

NON MODIFIÉ VOLONTAIREMENT
- Bibliothèques three.js (three.min.js, GLTFLoader.js, OrbitControls.js, RoomEnvironment.js).
- Avertissements « sigmaRadians » au chargement : émis une seule fois par la bibliothèque 3D,
  sans effet sur la fluidité ; les supprimer changerait légèrement l'éclairage.
- video.mp4 (28 Mo) : la réduire demanderait de la ré-encoder, ce qui modifierait l'image.

FICHIERS À REMPLACER SUR GITHUB : jeu-operateur.js, jeu-operateur.html, tycoon.js, index.html,
multijoueur/serveur.js

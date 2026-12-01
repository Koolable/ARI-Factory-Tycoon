ARI Factory Tycoon — Diagnostic rotation V4

Modifications :
- Deux témoins jaunes asymétriques solidaires de l’arbre du modèle 3D.
- Indicateur jaune « Rotation HÔTE / REÇUE » avec les tr/min transmis et l’âge du dernier état réseau.
- Le navigateur hôte ne coupe plus explicitement la simulation s’il passe en arrière-plan (les navigateurs peuvent toutefois ralentir les animations en arrière-plan).
- Nouvelles versions des scripts dans jeu-operateur.html pour forcer le renouvellement du cache.

À remplacer sur GitHub : enroulement.js, jeu-operateur.js, jeu-operateur.html.
Un indicateur REÇUE · 0 tr/min indique un souci de démarrage ou de transmission, pas d’animation.
Si HÔTE affiche des tr/min non nuls mais que les repères jaunes restent immobiles, une vidéo montrant le pupitre et la bobine permettra de vérifier le modèle 3D.

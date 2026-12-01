CORRECTIF SYNCHRONISATION DE LA ROTATION V2

Fichiers à remplacer sur GitHub (dossier ARI_Factory_Tycoon_itchio) :
- jeu-operateur.js
- jeu-operateur.html

Le navigateur invité reçoit désormais l’angle absolu de la bobine envoyé par l’hôte, et l’extrapole visuellement à partir des tours/minute. Il ne fait plus tourner sa propre simulation de bande, qui pouvait être recalée à chaque synchronisation.

Après le déploiement Render, sur les deux appareils actualisez la page; sur PC faites Ctrl+F5. Rejoignez EXACTEMENT la même salle. Laissez l'onglet du premier joueur ouvert au premier plan pendant le test, car c'est actuellement lui qui simule l'usine.

Si la machine ne tourne toujours pas, vérifier la vitesse RPM et l'état marche/arrêt sur chaque écran, puis transmettre les deux valeurs.

Ce correctif améliore la synchronisation visuelle, mais n'a pas été validé dans une partie navigateur en ligne à deux joueurs.

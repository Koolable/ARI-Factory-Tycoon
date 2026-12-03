ARI FACTORY TYCOON — MULTIJOUEUR SYNCHRONISÉ (V2, « hôte autoritaire »)
=======================================================================

CE QUI A ÉTÉ CORRIGÉ
L'ancienne version faisait calculer l'économie par CHAQUE navigateur, puis envoyait des « différences »
d'argent au serveur. Résultat : argent débité plusieurs fois (salaires, électricité…), achats rejetés
(« Action simultanée »), commandes et bobines différentes d'un écran à l'autre.

Désormais :
- UN seul navigateur, l'HÔTE de la salle, fait tourner l'usine ET l'économie.
- Les autres joueurs n'appliquent jamais leurs actions eux-mêmes : ils les envoient à l'hôte,
  qui les exécute avec exactement le même code que dans la partie solo.
- L'hôte diffuse l'état complet à tous : machine et bobine (8 fois/s), transpalette, palettes,
  objets, incidents, puis toute l'économie (2 fois/s) : caisse, achats, améliorations, stock,
  commandes, camion, lignes, personnel, missions, réputation, journées.
- Les annonces (ventes, pannes, livraisons…) et le bilan de journée s'affichent chez tout le monde.

ACTIONS SYNCHRONISÉES (faites par n'importe quel joueur)
Pupitre (enrouler / arrêter / dérouler, vitesse, profil auto, guidage de bande, contrôles),
réparation et entretien, kit de réparation, conduite du transpalette (un seul conducteur à la fois),
prise / dépose / chargement / déchargement / réception / stock / expédition au camion,
tous les achats de la boutique, téléphone (accepter / refuser / commander), gamme des lignes,
missions (parcours, outils trouvés), dégâts de collision.

ROBUSTESSE
- Si l'hôte quitte la salle ou ne répond plus pendant 4 s (onglet fermé, PC en veille),
  le serveur confie l'usine à un autre joueur actif, qui reprend à partir du dernier état.
- Ouvrir le menu, la boutique ou le bilan de journée ne met plus l'usine en pause pour les autres.
- La partie SOLO n'est jamais écrasée : elle est mise de côté à l'entrée et restaurée à la sortie.
- Une nouvelle salle démarre avec une usine neuve. Une salle déjà jouée recharge la dernière sauvegarde du serveur.

LIMITES
- Le serveur sauvegarde les salles toutes les dix secondes et au dernier départ. Sur un hébergement à disque éphémère, utilisez un volume persistant et la variable ARI_SAVE_DIR.
- Pour une fluidité maximale, l'hôte doit garder la fenêtre du jeu visible (un onglet en arrière-plan
  est ralenti par le navigateur ; au-delà de 4 s sans nouvelles, un autre joueur devient hôte).
- Partie entre amis : pas de protection contre la triche.

FICHIERS MODIFIÉS (à remplacer sur GitHub, dans ARI_Factory_Tycoon_itchio)
- jeu-operateur.js
- jeu-operateur.html   (nouvelles versions des scripts pour vider le cache)
- multijoueur/serveur.js

RENDER : aucun réglage à changer (Start Command : node multijoueur/serveur.js).
Après le déploiement : Ctrl+F5 sur PC, rouvrir l'onglet sur téléphone, puis rejoindre la même salle.

TEST EFFECTUÉ : deux navigateurs dans la même salle ; un achat fait par l'invité est exécuté par l'hôte
et la caisse et la commande sont identiques sur les deux écrans ; le changement automatique d'hôte a été
vérifié. Le pupitre, la conduite et le chargement passent par le même mécanisme mais n'ont pas été testés
manuellement à deux.

CORRECTIF « TRANSPALETTE OCCUPÉ »
Un conducteur fantôme pouvait bloquer l'engin (« un autre joueur conduit déjà ») après qu'un joueur
était parti ou avait rechargé la page en conduisant, surtout s'il était l'hôte. Désormais l'hôte libère
automatiquement l'engin si le conducteur n'est plus connecté ou n'envoie plus rien pendant 3 s.
Fichiers à remplacer : jeu-operateur.js et jeu-operateur.html.

CORRECTIF « UN AUTRE JOUEUR A PRIS L'ENGIN »
Quand un invité prenait le timon, l'état envoyé par l'hôte juste avant sa confirmation indiquait encore
un engin libre, et le jeu retirait le timon à l'invité. Désormais la demande part immédiatement et
l'invité garde le timon pendant la confirmation (2,5 s maximum). Si quelqu'un conduit vraiment,
le message indique son nom. Testé à deux navigateurs.
Fichiers à remplacer : jeu-operateur.js et jeu-operateur.html.

NOUVEAU : TAPIS GLISSANT, COUPS, KO, PORTER ET JETER
- Le tapis d'alimentation au sol est praticable. Il glisse (on a du mal à s'arrêter) et, quand la machine
  enroule, il emporte le joueur vers la machine à la vitesse réelle de la bande. Bruit de glissade.
- Touche X (bouton 👊 sur téléphone), en multijoueur :
  · près d'un ami debout et face à lui : coup de poing, il est projeté et tombe KO 5 s (allongé, étoiles 💫) ;
  · près d'un ami KO : tu le prends sur tes épaules ;
  · en le portant : X le jette devant toi. Il retombe et reste KO encore au moins 2 s.
- Un joueur KO ne peut plus bouger, sauter, conduire ni utiliser le pupitre ; il lâche l'engin s'il conduisait.
FICHIERS À REMPLACER : jeu-operateur.js, jeu-operateur.html, tycoon.js, multijoueur/serveur.js

SYNCHRONISATION DES COUPS
Chaque geste est maintenant visible par toute la salle : coup de poing (bras tendu, même dans le vide),
prise sur les épaules et lancer, avec le bruit (si on est à moins de 12 m), la poussière et le recul du
joueur frappé, et une annonce dans le chat (« 👊 Bob a mis Léa KO ! »).
FICHIERS À REMPLACER : jeu-operateur.js, jeu-operateur.html, multijoueur/serveur.js

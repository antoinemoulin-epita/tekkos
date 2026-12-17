# 05a : M4, le dépôt (palier 2)

| | |
|---|---|
| Branche | `a/p2-depot` |
| Modèle et effort | Opus 5.5, `xhigh` |
| Durée | 6 à 8 h |
| Prérequis | 04 fusionné ; R-B-01 (`list_chunk_refs`) et R-B-02 (`handle_upload`) livrées par Anna, sinon replis |

## Prompt

```text
Session palier 2, moment M4 (dépôt). Rôle A. Crée la branche a/p2-depot depuis main à jour.
Vérifie d'abord dans docs/BACKLOG.md que le socle du jalon en cours est fait ; sinon, dis-le et attends.

Objectif : quand Alice dépose un fichier, une feuille de lumière se remplit au rythme réel de l'envoi, puis se dissout en exactement N particules (N = passages réellement créés) qui rejoignent leur constellation ; la liste HTML se met à jour sans rechargement ; tout marche sans 3D.

Lis d'abord : docs/THE_PLAN.md §6 M4 (fiche complète) et §7 (P2-M4-01 à 04) ; docs/CONTRACTS.md §4 (upload.php), §6 (tekkos:upload-*, tekkos:ingested), §7 (messages) ; R-B-01, R-B-02 et leur statut réel dans le code d'Anna.

Utilise le skill /moment m04 pour l'ossature, puis répartis :
- php-integrator : public/upload.php (POST multipart, CSRF par en-tête, handle_upload, ingest_document, list_chunk_refs($userId, $docId) ; réponse 201 de CONTRACTS §4 ; erreurs 422 avec code et message humain ; journal document_upload) et la mise à jour de la liste dans documents.php (fragment HTML rechargé par htmx, ou insertion côté client sans innerHTML) ;
- three-engineer : objects/PaperSheet.js (PlaneGeometry 20 × 28, teinte par type, lignes de lumière liées à la progression, balayage pendant le traitement, shader de dissolution en particules qui suivent des courbes vers des positions données ; API publique : setProgress(0..1), setProcessing(bool), dissolveTo(positions, durée), crumple()) et l'ajout des nouvelles étoiles dans Galaxy (positions de layout.js) ;
- motion-director : front/src/ui/upload.js (XHR pour la progression réelle ; glisser-déposer sur toute la fenêtre avec une surcouche accessible ; bouton et champ fichier utilisables au clavier ; un fichier à la fois) et la séquence m04 (étiquettes : apparition, envoi, traitement, dissolution, arrivée, compteur ; erreur : froissement et rougeur ; compteur « N passages ajoutés »).

Règles :
- N particules = chunk_count du serveur. En basse : 800 au plus, et le compteur indique « chaque particule représente k passages ».
- Sans list_chunk_refs : pas de particules ; message « Document ajouté » ; la liste HTML reste juste.
- Sans monde (repli) : barre de progression HTML, puis mise à jour de la liste.
- Mouvement réduit : les étoiles apparaissent en place, sans trajectoire.
- Erreurs : message de CONTRACTS §7, jamais de code brut.

Tests :
- Vitest : machine d'états de upload.js (inactif, envoi, traitement, succès, erreur, annulation) ;
- Playwright : dépôt TXT de bout en bout en local (étiquette @ia si Cohere est appelé), vérification que le compteur affiché égale chunk_count de la réponse ; erreur de format ; dépôt au clavier ; Bruno ne voit pas le document ;
- fx-lab : préréglage m04 avec une progression simulée et une réponse fixe (fixtures), captures aux étiquettes.

Critères d'acceptation : ceux de M4 dans THE_PLAN §6.
Fin : rapport (fichiers, captures, mesures pendant la dissolution au niveau haute, écarts), BACKLOG à jour, message de commit proposé.
```

## Vérifications d'Antoine

- [ ] Dépose un vrai PDF de plusieurs pages : le nombre affiché correspond au nombre de passages (vérifiable dans l'administration ou par une requête d'Anna).
- [ ] Coupe le réseau pendant un envoi : message humain, état propre.
- [ ] Même dépôt en `?quality=repli` et en mouvement réduit.

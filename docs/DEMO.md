# DÉMO de soutenance

Exigences du cahier des charges :
- §20 : corpus réaliste d'au moins 20 documents variés, plusieurs dizaines de pages au total ; la démonstration inclut **une question simple**, **une question qui demande plusieurs documents** et **une question dont la réponse n'existe pas dans le corpus** ;
- §22 : démonstration fonctionnelle, présentation de l'architecture, présentation de la partie IA et RAG ;
- règle du prof : chaque membre explique en soutenance le code qu'il a relu.

Le corpus est préparé par B (jalon H12 → H15). A vérifie que l'interface et le monde le supportent (une vingtaine de constellations lisibles, performances tenues).

## 1. Scénario proposé (12 minutes, à caler sur la durée réelle)

| Temps | Qui parle | À l'écran | Ce qu'on dit |
|---|---|---|---|
| 0:00 | A | page d'accueil, ouverture (M1) | Tekkos en une phrase : interroger les documents de sa PME, réponses sourcées |
| 0:30 | C ou A | défilement de l'accueil (M2) | le RAG en 5 étapes, chaque image est une étape réelle |
| 2:00 | A | connexion d'Alice, plongée (M3) | comptes, sessions, sécurité de la connexion |
| 2:45 | B | dépôt d'un DOCX (M4) | extraction, découpage, vecteurs ; « N passages » = vrai nombre |
| 3:45 | C | question simple (M5), puis clic sur une source (M6) | top-K, distances réelles, citations reliées aux passages |
| 5:15 | C | question multi-documents | des étoiles s'allument dans plusieurs constellations |
| 6:30 | C | question hors corpus (M7) | seuil, meilleure distance affichée, aucune invention |
| 7:30 | A | connexion de Bruno, accès direct à un document d'Alice | droits sur chaque action : 404 |
| 8:15 | C | crédits, achat simulé, factures PDF et XML | |
| 9:15 | A et C | administration : utilisateurs, coûts IA, journaux ; panne simulée (M9) si faite | |
| 10:30 | B | API REST avec un jeton Bearer (`curl`) | |
| 11:15 | A | carte et finale (M10) si faites | |
| 12:00 | tous | questions | |

Questions de démonstration : à écrire avec B une fois le corpus choisi. Modèles :
- simple : « Quelle est la procédure de remboursement des notes de frais ? »
- multi-documents : « Quels contrats prévoient un préavis de plus de deux mois, et quelles pénalités ? »
- hors corpus : « Quel est le chiffre d'affaires 2025 de l'entreprise ? »

Tester chaque question la veille sur la prod et noter les distances obtenues : la question hors corpus doit rester au-dessus du seuil.

## 2. Ce que A doit savoir expliquer

- pourquoi PHP sans framework, et comment une page A est construite (contrôleur mince, fonctions de B et C) ;
- hachage des mots de passe, jetons d'e-mail hachés et à usage unique, régénération de session ;
- CSRF : jeton par session, champ caché et en-tête, `hash_equals` ;
- XSS : échappement à l'affichage, texte des documents et du modèle jamais inséré en HTML, CSP stricte ;
- droits : chaque ressource chargée via une fonction filtrée par l'utilisateur, 404 sinon ; démonstration Alice contre Bruno ;
- SSE : pourquoi un POST avec CSRF, pourquoi `session_write_close()` ;
- la 3D : niveaux de qualité, repli sans WebGL, mouvement réduit, et surtout que chaque effet affiche une donnée réelle (nombre de passages, distances, K, seuil) ;
- ce que l'IA a généré et ce qu'on a vérifié (relecture croisée).

## 3. Préparation

### J-7
- [ ] Corpus chargé en prod (B) ; questions écrites et testées
- [ ] Machine de démo choisie ; site testé dessus en niveau haute, en plein écran, sur le projecteur si possible
- [ ] Comptes : Alice, Bruno, un admin ; mots de passe connus de l'équipe seulement
- [ ] Crédits d'Alice suffisants pour toutes les questions de la répétition et de la soutenance
- [ ] Quotas vérifiés : Cohere (essai : 1 000 appels par mois), LLM principal, LLM de secours

### J-1 (gel du code)
- [ ] Plus aucune fusion sur `main` sauf correctif critique validé par les trois
- [ ] Répétition complète chronométrée (`docs/prompts/09-repetition-demo.md`)
- [ ] **Vidéo de secours** : parcours complet enregistré la veille sur la prod (OBS, 1080p, 60 i/s), copiée sur l'ordinateur, une clé USB et le Drive
- [ ] `infra/checks/smoke.sh` vert sur la prod
- [ ] Certificat valide pour au moins 20 jours

### Jour J
- [ ] Ordinateur branché sur secteur, notifications coupées, zoom du navigateur à 100 %, profil de navigateur sans extensions
- [ ] Réseau : Wi-Fi testé ; partage de connexion du téléphone prêt
- [ ] Ouvrir le site 10 min avant : la première visite compile les shaders et met les assets en cache
- [ ] Niveau de qualité forcé si besoin (menu « Effets » ou `?quality=haute`)
- [ ] Son : décider avant (coupé par défaut)
- [ ] Onglets prêts : accueil, admin connecté dans une fenêtre privée, terminal avec la commande `curl` de B

### Plans de secours
1. Une animation rame : baisser le niveau de qualité, continuer.
2. Le LLM ne répond pas : montrer la bascule (M9) si elle existe ; sinon dire ce qui se passe et passer à la suite (les erreurs propres font partie de la notation).
3. Le site ou le réseau tombe : passer sur la vidéo de secours et commenter en direct.

# Les 10 risques principaux de la partie A

Version du 17/12/2026. Point de départ : `docs/THE_PLAN.md` §11, complété par ce que le cadrage a découvert (`ECARTS-CODE.md`, `API-VERIFIEES.md`).

Échelle : **probabilité** et **impact** en faible, moyenne, forte. Le classement va du plus dangereux au moins dangereux (probabilité fois impact, puis proximité dans le temps).

| # | Risque | Probabilité | Impact | Parade | Signal d'alerte | Responsable |
|---|---|---|---|---|---|---|
| 1 | **Le temps manque** : 95 à 125 h de travail de A pour environ 15 h de cours, et l'estimation du palier 0 a déjà monté de 15 à 20 h vers 21 h | forte | forte | socle d'abord ; paliers ; ordre de coupe (palier 4, puis M2, M3, M1, puis son ; le palier 2 jamais) ; un seul fil de branche `front` ; Claude signale la sur-ingénierie avant de commencer une tâche de spectacle | un P0 du jalon en cours pas fait à mi-parcours | Antoine |
| 2 | **B ou C en retard ou en désaccord** : aucune branche de C, aucune des fonctions demandées à B (R-B-01, R-B-02, R-B-06 à R-B-08…) n'est codée, et les quatre fonctions de C qui bloquent A (C-01 à C-04) n'existent pas | forte | forte | contrats écrits (`CONTRACTS.md`), demandes datées et suivies dans `docs/requests/INDEX.md` (tâche AJ-10), un repli annoncé dans chaque page concernée, point à trois à chaque jalon, jamais de code à la place d'une coéquipière | une demande « ouverte » sans réponse après une semaine | Antoine |
| 3 | **GPU faible ou projecteur inadapté le jour de la soutenance** | moyenne | forte | niveaux de qualité (ultra, haute, basse, repli) avec gouverneur de fréquence ; test sur la vraie machine à J-7 ; vidéo de secours enregistrée à J-1 (`docs/DEMO.md`) ; l'interface HTML seule suffit à la démonstration | moins de 45 i/s en continu sur la machine de démo | Antoine |
| 4 | **Les pages marchent sur ma machine mais pas sur le Debian 13 neuf** : notice jamais testée à froid, extensions PHP manquantes (pdo_mysql, mbstring, curl, zip, fileinfo), `vendor/` absent (toute page qui charge `documents.php` plante), `.env` illisible (`!`, `(` ou `;` dans un mot de passe, `env()` de B en mode normal) | moyenne | forte | Docker local identique à la prod ; `infra/checks/smoke.sh` ; notice relue puis testée par quelqu'un d'extérieur sur une machine neuve (P0-18) ; mot de passe de base alphanumérique tant que R-B-05.5 manque ; `composer install` dans la notice | `smoke.sh` rouge, ou une étape de la notice qui exige un savoir implicite | Antoine |
| 5 | **Une faille de sécurité passe à la relecture** : fichier stocké avec son extension d'origine (S1), `.env` servi si `DocumentRoot` est mal placé (S2), message technique affiché (S6), ressource d'un autre utilisateur lisible (IDOR), jeton API sans révocation (S5) | moyenne | forte | `DocumentRoot` sur `public/` et `storage/` refusé, contrôlés par `smoke.sh` ; dépôt web provisoire avec nom aléatoire et extension tirée du MIME ; tests Alice contre Bruno (P0-12) ; `security-reviewer` à chaque fin de palier ; `APP_DEBUG=false` en production ; relecture croisée | un test de droits qui renvoie 200 au lieu de 404 | Antoine, avec Anna pour S1, S4 et S5 |
| 6 | **La CSP stricte casse une bibliothèque** : Basecoat (attributs en ligne, popovers), troika (worker), PDF.js (WebAssembly), décodeur de GLB (WebAssembly), `onclick` des exemples | moyenne | moyenne | CSP active dès le premier build local ; tests du site construit sans `VITE_DEV_SERVER` avant chaque fusion (tâche AJ-06) ; décisions déjà prises : troika sans worker, PDF.js sans WebAssembly, GLB quantifiés sans meshopt, écouteurs délégués | une violation CSP dans la console du build | Antoine |
| 7 | **Quota d'embeddings épuisé** : l'essai Cohere est limité à 1 000 appels par mois ; un gros TXT de 10 Mo fait environ 125 appels payants | moyenne | forte | service `fake-embed` en local et dans les tests e2e ; fixtures pour fx-lab ; pas de dépôts en boucle ; limite de 10 Mo ; plafond de longueur demandé à B (R-B-05.8) ; compteur d'appels noté avant la répétition | un `embed_failed_429` ou un message d'erreur de quota | Anna et Antoine |
| 8 | **Clé du LLM épuisée ou fournisseur en panne le jour J** | moyenne | forte | fournisseur de secours et bascule côté C (C-05) ; crédits d'Alice vérifiés à J-7 ; vidéo de secours ; question hors corpus testée la veille sur la prod (la distance doit rester au-dessus du seuil) | un `fournisseur_indisponible` pendant la répétition | Isa |
| 9 | **Le jury voit la 3D comme un gadget, ou le spectacle masque un manque du socle** | moyenne | moyenne | principe « tout est vrai » : chaque effet porte une donnée réelle du RAG (nombre de passages, distances, K, seuil) et on le dit ; repli HTML complet ; aucune donnée inventée présentée comme réelle (les exemples de l'accueil sont annoncés) ; la soutenance montre d'abord le socle (comptes, droits, administration) | une séquence qu'on ne sait pas relier à une donnée réelle | Antoine |
| 10 | **Conflits Git et dérive des contrats** : A travaille seul sur `front` avec `anna-documents` fusionnée ; les fichiers partagés (`docs/`, `composer.json`, `.env.example`) changent à trois ; un contrat peut diverger du code ; relecture croisée à caler avant la règle du prof | moyenne | moyenne | propriété des fichiers et hook `guard-ownership` ; fichiers partagés modifiés avec un message de commit qui le signale ; fusion à chaque jalon ; contrat mis à jour d'abord, avec une ligne d'historique ; écarts relevés par comparaison au code (`ECARTS-CODE.md`) à refaire quand B et C livrent ; relecteur qui explique le code en soutenance | `git diff` d'un fichier de B ou de C dans une PR de A | Antoine |

## Risques suivis mais hors du top 10

| Risque | Parade |
|---|---|
| Safari et iOS : transmission coûteuse | niveau « basse » automatique sur mobile tactile |
| Page PDF introuvable par PDF.js | carte du passage et mention « page non localisée » |
| Corpus de démonstration insuffisant (cahier §20 : 20 documents et plus) | à préparer par B ; A vérifie une vingtaine de constellations lisibles |
| Suppression d'un compte : factures et fichiers orphelins (S7) | désactivation proposée d'abord ; demande C-09 et R-B-07 |
| Licence GSAP non relue en entier | à lire avant la soutenance ; mention dans `assets/LICENCES.md` |
| E-mails de production : aucun serveur d'envoi connu | question ouverte n° 8 de `ARCHITECTURE.md` ; repli : comptes créés par `bin/create-user.php` |
| Howler : avertissement de contexte audio avant interaction | son désactivé par défaut, activé par un clic |
| Dépendances en version bêta ou en rupture (`htmx` 4, `gsap` 4 bêta, `three` au-delà de 0.187 avec postprocessing 6) | versions épinglées, `npm outdated` à chaque jalon |

## Revue

À relire à chaque jalon (H5, H9, H12, H15) : mettre à jour la probabilité, noter ce qui s'est réalisé, retirer ce qui est écarté.

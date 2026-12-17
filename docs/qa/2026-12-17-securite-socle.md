# Relecture sécurité du socle A (17/12/2026)

Relecture faite par l'agent `security-reviewer` sur la branche `front` (jusqu'au commit `ab27f0d`) : `src/web/`, `public/` (hors `api.php`), `templates/`, `bin/create-user.php`, `front/src/bridge/`, `front/src/ui/`, vhost et `.env.example`. Confirmations par curl sur le site local.

Aucun constat critique.

| Id | Gravité | Constat | Traitement |
|---|---|---|---|
| S1 | élevée | Une nouvelle inscription sur une adresse non validée remplaçait le mot de passe, et la confirmation était un simple bouton : la victime pouvait valider un compte dont l'attaquant connaissait le mot de passe. | A : mot de passe exigé à la confirmation. |
| S2 | moyenne | Limitation des tentatives de connexion stockée en session seulement (colonnes R-B-08 absentes) : contournable en changeant de cookie. | A : limiteur par adresse et par IP stocké hors session (`src/web/rate_limit.php`). B : R-B-08. |
| S3 | moyenne | Sans `password_changed_at`, les autres sessions survivaient à un changement de mot de passe. | A : empreinte du haché gardée en session et comparée à chaque requête. B : R-B-12. |
| S4 | moyenne | Jeton API créé sans révocation possible (R-B-06 absente). | A : mot de passe actuel exigé et avertissement. B : R-B-06, révocation des jetons à la réinitialisation (R-B-15). |
| S5 | moyenne | Envoi d'e-mails limité par session seulement, prénom libre repris dans l'e-mail (hameçonnage depuis notre domaine). | A : limites par adresse cible et par IP, « Bonjour, » sans prénom pour une adresse non validée. |
| S6 | moyenne | Chat et dépôt sans limite : un compte peut épuiser le quota Cohere (1 000 appels par mois). | A : limite par utilisateur sur les questions et les dépôts. B : plafond du texte extrait (R-B-05 point 8). C : quota avant tout appel (C-01). |
| S7 | faible | DOCX « bombe zip » : `word/document.xml` lu sans contrôle de taille, erreur fatale et fichier orphelin. | B : R-B-15. |
| S8 | faible | Énumération des comptes par le temps de réponse (envoi SMTP synchrone). | A : durée de réponse minimale constante. |
| S9 | faible | Cache d'historique htmx (10 pages dans sessionStorage) : le bouton Retour réaffichait des pages privées après la déconnexion. | A : `historyCacheSize: 0`. |
| S10 | info | Après R-B-08, le blocage d'un compte révèlerait son existence (429 contre 422) et permettrait de bloquer un compte. | A : même réponse pour une adresse inconnue ; limite par IP en premier. |
| S11 | info | Sans `verify_expires`, les liens de validation n'expirent pas (usage unique conservé). | B : R-B-08. |

Vérifié sans problème : requêtes préparées partout, échappement de tout affichage, `json_script` avec les drapeaux HEX, CSRF sur tous les POST (419), droits filtrés par l'utilisateur de la session, sessions (strict_mode, HttpOnly, SameSite, régénération), jetons d'e-mail (aléa, sha256, usage unique, expiration en SQL), redirections locales seulement, en-têtes et CSP identiques au plan, aucune erreur technique affichée, `fx-lab.php` en 404 hors local, aucun secret dans l'historique.

Non vérifié à cette date : la production (APP_ENV réel, HSTS en ligne), le flux SSE, `file.php` et `invoice.php` (pas encore écrits).

## Deuxième relecture (17/12/2026, commits c4c807c à 527b264)

Code relu : points d'entrée du palier 2 et 4 (`upload.php`, `chat_stream.php`, `source.php`, `file.php`, `galaxy.php`, `galaxy_data.php`, `fx-lab.php`, `admin/status.php`), leurs fonctions de `src/web/`, tout le JS de `front/src/ui/` et `front/src/bridge/`, PDF.js, le build. Aucun constat critique, élevé ou moyen.

| Id | Gravité | Constat | Traitement |
|---|---|---|---|
| S12 | faible | Le worker de PDF.js, fichier statique, était servi sans CSP (un worker n'hérite pas de celle de la page). | A : CSP minimale sur `/build/assets/*.js` dans les deux vhosts ; PDF.js vérifié sans erreur. |
| S13 | faible | Aucune borne sur les requêtes longues simultanées d'un utilisateur (questions, dépôts). | A : deux places par utilisateur et par action (`concurrency_slot()`), 429 au-delà. |
| S14 | faible | La voix du prisme pouvait choisir une voix en ligne et envoyer le texte à un service tiers. | A : voix du système seulement, sinon pas de bouton. |
| S15 | info | `file_url` commençant par `//` accepté comme lien local. | A : chemin local strict. |
| S16 | info | Champs de C relayés tels quels dans le flux SSE. | A : liste blanche des champs du contrat. |
| S17 | info | Fichier original gardé dans le cache du navigateur. | A : `Cache-Control: private, no-store`. |

En plus : `ServerTokens Prod` (version d'Apache masquée). Trouvé pendant le test d'installation : un TXT de 10 Mo épuise la mémoire PHP dans `src/embed.php` (B), demande R-B-15 point 3.

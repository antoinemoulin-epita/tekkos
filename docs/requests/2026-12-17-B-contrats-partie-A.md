# Demande : fonctions et corrections nécessaires à la partie A

- Date : 2026-12-17
- Pour : B (Anna)
- De : A (Antoine)
- Référence : CONTRACTS R-B-01 à R-B-10
- Priorité : de bloquante (R-B-02, R-B-05 points 1 à 6) à optionnelle (R-B-09, R-B-10)
- Statut : ouverte

## Besoin
Tout est détaillé dans `docs/CONTRACTS.md` §2.2, avec signatures et formats de retour. Par priorité :

| Priorité | Référence | Contenu | Jalon |
|---|---|---|---|
| bloquante | R-B-02 | `handle_upload(array $file): array` (nom aléatoire, extension tirée du MIME, `move_uploaded_file` vérifié) | H5 |
| bloquante | R-B-05 (1 à 6) | repli `getallheaders()` pour `Authorization`, `MYSQL_ATTR_FOUND_ROWS`, `INI_SCANNER_RAW`, `RAG_TOP_K` par défaut à 5 | H5 |
| haute | R-B-08 | colonnes de `users` pour les comptes (SQL fourni) | H9 |
| haute | R-B-01 | `list_chunk_refs(int $userId, ?int $docId = null): array` | H9 |
| haute | R-B-06, R-B-07 | fonctions admin sur les documents, liste et révocation des jetons, `delete_user_files()` | H12 |
| moyenne | R-B-03, R-B-04 | `get_chunk()`, `get_document_file()` | palier 2 |
| moyenne | R-B-05 (7 à 11) | `EMBED_PROVIDER`, plafond de longueur, validation des longueurs, saut de page DOCX, docblocks et `composer.json` | H15 |
| optionnelle | R-B-09 | carte du sens (coordonnées 3D des passages) | palier 4 |
| optionnelle | R-B-10 | `EMBED_PROVIDER=fake` pour les tests | |

De mon côté (A, dans `infra/`) : `SetEnvIf Authorization` dans le vhost, DocumentRoot sur `public/`, refus des fichiers cachés, limites d'upload à 12 Mo.

## Pourquoi
Brancher les pages de A (dépôt, liste, galaxie, sources, administration, jetons) sur les fonctions de B sans toucher à son code, et corriger les points relevés à l'audit du 17/12.

## Repli côté A en attendant
- sans `handle_upload()` : le dépôt web reste désactivé en prod (seulement en local) ;
- sans `list_chunk_refs()` : constellations vides, annoncées comme telles ; M4 sans compteur de passages ;
- sans `get_chunk()` / `get_document_file()` : la source s'affiche à partir de l'extrait reçu dans la réponse, sans page PDF ;
- sans fonctions admin : pages admin des documents en lecture seule ;
- sans les colonnes `failed_logins` et `locked_until` de R-B-08 : limitation des tentatives de connexion par un compteur en session seulement (contournable en jetant le cookie). Le code de A détecte les colonnes dans `INFORMATION_SCHEMA` et les utilise dès qu'elles existent, sans autre modification.

## Critères d'acceptation
- signatures et retours conformes au contrat (ou contrat mis à jour d'un commun accord) ;
- Bruno n'obtient jamais une ressource d'Alice par ces fonctions ;
- tests manuels : dépôt d'un fichier renommé en `.php` stocké avec une extension tirée du MIME, mot de passe de base contenant `!(;` accepté.

## Message court à envoyer
> Salut Anna, j'ai relu ta branche en détail, c'est propre. Pour brancher mes pages dessus sans toucher à ton code, j'ai tout écrit dans `docs/CONTRACTS.md` (section 2). Le plus urgent pour H5 : `handle_upload()` et les petites corrections de l'audit (Authorization, FOUND_ROWS, INI_SCANNER_RAW, RAG_TOP_K à 5 par défaut) ; je fais le vhost de mon côté. Pour H9 : les colonnes de `users` (SQL déjà écrit) et `list_chunk_refs()`. Dis-moi ce qui te va ou ce que tu préfères autrement, je mets le contrat à jour. Et Alice et Bruno ont bien été créés avec `password_hash()` ?

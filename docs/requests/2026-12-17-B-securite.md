# Demande : deux corrections de sécurité côté documents et jetons

- Date : 2026-12-17
- Pour : B (Anna)
- De : A (Antoine)
- Référence : CONTRACTS R-B-15
- Priorité : moyenne (jalon visé : H12)
- Statut : ouverte

## Besoin
1. `extract_docx()` (`src/extract.php`) : avant `getFromName('word/document.xml')`, lire `$zip->statName('word/document.xml')['size']` et refuser au-delà d'environ 20 Mo avec `RuntimeException('docx_illisible')`.
2. Jetons API : une fonction `revoke_all_api_tokens(int $userId): int` (nombre de jetons supprimés), que A appellera après une réinitialisation ou un changement de mot de passe. Elle peut faire partie de R-B-06.
3. Mémoire : un TXT de 10 Mo de texte brut épuise `memory_limit` (256 Mo) dans `embed()` (`src/embed.php`) après environ 42 s ; erreur 500 et fichier orphelin dans `storage/`. Un TXT de 4 Mo passe. Pistes : traiter et insérer les passages par lots (par exemple 96 à la fois, embeddings puis INSERT, sans garder tous les vecteurs en mémoire), et le plafond de texte de R-B-05 point 8 (`document_trop_long`).

## Pourquoi
- Relecture sécurité du 17/12 (`docs/qa/2026-12-17-securite-socle.md`, constats S7 et S4).
- S7 : un DOCX « bombe zip » de 10 Mo se décompresse au-delà de `memory_limit` : erreur fatale 500 et fichier orphelin dans `storage/`.
- S4 : un jeton API survit aujourd'hui à la réinitialisation du mot de passe ; quelqu'un qui a eu accès à la session garde l'accès aux documents par l'API.

## Repli côté A en attendant
- S7 : rien de possible côté A (l'extraction est chez B).
- S4 : A exige le mot de passe actuel pour créer un jeton et prévient que la révocation n'existe pas encore.

## Critères d'acceptation
- Un DOCX dont `word/document.xml` décompressé dépasse 20 Mo est refusé avec `docx_illisible`, sans erreur fatale.
- Après `revoke_all_api_tokens($id)`, l'API répond 401 avec les anciens jetons de cet utilisateur.

## Message court à envoyer
Anna, la relecture sécurité et le test d'installation ont trouvé trois points chez toi : un DOCX « bombe zip » fait tomber PHP (vérifier la taille de word/document.xml avec statName avant de le lire, sinon docx_illisible), et il faudrait `revoke_all_api_tokens($userId)` pour que j'invalide les jetons API après une réinitialisation de mot de passe, et un TXT de 10 Mo fait tomber PHP par manque de mémoire dans embed() (traiter les passages par lots). Détail : docs/requests/2026-12-17-B-securite.md (R-B-15).

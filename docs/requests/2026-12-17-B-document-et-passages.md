# Demande : un document et son nombre de passages

- Date : 2026-12-17
- Pour : B (Anna)
- De : A (Antoine)
- Référence : CONTRACTS R-B-14
- Priorité : moyenne (jalon visé : H9)
- Statut : ouverte

## Besoin
```php
/** Un document de l'utilisateur, ou null s'il n'existe pas ou n'est pas à lui. */
function get_document(int $userId, int $docId): ?array
// ['id' => int, 'title' => string, 'description' => ?string, 'filename' => string,
//  'mime_type' => string, 'created_at' => string, 'chunk_count' => int]
```
Et une colonne `chunk_count` (int) dans chaque ligne de `list_documents()`, calculée dans la même requête (`LEFT JOIN chunks` et `COUNT`, filtré sur `user_id`).

## Pourquoi
- P0-06 : la liste des documents doit afficher le nombre de passages de chaque document (critère d'acceptation du plan).
- Pages de modification et de suppression : A retrouve aujourd'hui un document en parcourant toute la liste de l'utilisateur (`doc_find_for_user()` dans `src/web/documents_view.php`). Une fonction filtrée par B est plus simple et plus sûre.

## Repli côté A en attendant
Recherche du document dans `list_documents()` (même contrôle de propriété). Le nombre de passages n'est pas affiché : aucune valeur n'est inventée.

## Critères d'acceptation
- `get_document($bruno, $idDocumentAlice)` renvoie `null`.
- `chunk_count` de `list_documents()` égale le nombre de lignes de `chunks` du document.
- Requêtes préparées, filtrées sur `user_id`.

## Message court à envoyer
Anna, pour la page Documents il me manque deux petites choses : `get_document($userId, $docId)` (null si le document n'est pas à lui) et une colonne `chunk_count` dans `list_documents()` (LEFT JOIN + COUNT). Le détail est dans `docs/requests/2026-12-17-B-document-et-passages.md` et CONTRACTS R-B-14. En attendant je parcours la liste et je n'affiche pas le nombre de passages.

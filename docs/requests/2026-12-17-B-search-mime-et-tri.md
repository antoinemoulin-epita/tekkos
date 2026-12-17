# Demande : `mime_type` dans la recherche, tri stable, `embed()` au contrat

- Date : 2026-12-17
- Pour : B (Anna)
- De : A (Antoine)
- Référence : CONTRACTS R-B-11
- Priorité : moyenne (palier 2, jalon visé : H9)
- Statut : ouverte

## Besoin
1. `search()` et `search_question()` ajoutent la clé `mime_type` à chaque ligne (jointure sur `documents`).
2. `list_documents()` : tri secondaire `id DESC`.
3. Confirmer la signature de `embed(array $texts, string $inputType = 'search_document'): array` (ajoutée au contrat §2.1 car C en a besoin).

## Pourquoi
Le panneau des sources (M5, M6) montre le type du document (PDF, DOCX, TXT) et C doit remplir `top[].mime_type` (C-01). `search()` ne le renvoie pas aujourd'hui (`src/search.php:4-20`). Le tri instable de `list_documents()` change l'ordre de la liste entre deux affichages (`src/documents.php:54-58`).

## Repli côté A en attendant
A déduit le type à partir de `list_documents()` et de `document_id`. L'ordre de la liste reste celui de la base.

## Critères d'acceptation
- les lignes de `search()` contiennent `mime_type` ;
- deux dépôts dans la même seconde s'affichent toujours dans le même ordre.

## Message court à envoyer
> Anna, trois petits ajouts côté recherche, détaillés dans `docs/CONTRACTS.md` (R-B-11) : `mime_type` dans les lignes de `search()`, tri secondaire par `id` dans `list_documents()`, et `embed()` que j'ai ajoutée au contrat parce qu'Isa en aura besoin. Ça te va ?

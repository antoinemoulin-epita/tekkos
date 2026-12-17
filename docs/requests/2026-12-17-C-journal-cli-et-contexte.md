# Demande : journal en ligne de commande et colonne de contexte

- Date : 2026-12-17
- Pour : C (Isa)
- De : A (Antoine)
- Référence : CONTRACTS C-08 (complète C-03)
- Priorité : haute (jalon visé : H1 pour la CLI, H5 pour le contexte)
- Statut : ouverte

## Besoin
1. `log_action()` ne doit jamais lever d'exception : un échec du journal ne casse pas l'action.
2. En ligne de commande, `$_SERVER['REMOTE_ADDR']` n'existe pas et `logs.ip` est `NOT NULL` (`sql/schema.sql`) : écrire la valeur `cli`, ou rendre la colonne nullable (à convenir avec B qui possède le schéma).
3. `$context` (tableau) demande une colonne `logs.context JSON NULL`, à ajouter au schéma avec B.

## Pourquoi
`bin/create-user.php` (P0-05, jalon H1) doit pouvoir journaliser la création d'un compte. Les actions de A portent un contexte (identifiant du document, du jeton, de l'utilisateur ciblé par l'administrateur).

## Repli côté A en attendant
Appels protégés par `function_exists('log_action')` et `try/catch` dans un enveloppeur `audit()` de A. En CLI, A journalise seulement dans `error_log`. Le contexte est ignoré tant que la colonne n'existe pas.

## Critères d'acceptation
- `php bin/create-user.php` journalise sans erreur ;
- une ligne de journal contient son contexte JSON.

## Message court à envoyer
> Isa, deux points pour `log_action()` (C-08 dans `docs/CONTRACTS.md`) : ne jamais lever d'exception, et gérer l'absence d'IP en ligne de commande (`logs.ip` est NOT NULL). Il faudra aussi une colonne `logs.context` : à voir avec Anna pour le schéma.

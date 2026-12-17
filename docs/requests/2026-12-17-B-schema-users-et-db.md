# Demande : colonnes de comptes supplémentaires et réglages de `db()`

- Date : 2026-12-17
- Pour : B (Anna)
- De : A (Antoine)
- Référence : CONTRACTS R-B-12 (complète R-B-08)
- Priorité : haute (jalon visé : H9)
- Statut : ouverte

## Besoin
1. Ajouter à R-B-08 : `users.password_changed_at DATETIME NULL`, index uniques sur `users.verify_token` et `users.reset_token` (SQL dans `docs/CONTRACTS.md`).
2. `db()` : lire `DB_PORT` (3306 par défaut) ; fixer le fuseau horaire de la session MariaDB à celui de PHP (`Europe/Paris`).
3. `db()` : `DB_NAME` par défaut `projetweb`, le nom créé par `sql/schema.sql`.

## Pourquoi
Invalider toutes les sessions d'un utilisateur après une réinitialisation de mot de passe (P0-09) demande de comparer l'heure de connexion gardée en session à `password_changed_at`. Les index évitent un parcours complet de `users` à chaque clic sur un lien d'e-mail. `created_at` est écrit à l'heure du serveur MariaDB alors que A règle PHP sur `Europe/Paris` : les expirations calculées par A seraient décalées (`src/db.php:8-17`).

## Repli côté A en attendant
A garde en session un compteur et régénère seulement la session courante après une réinitialisation. A compare les expirations en SQL (`NOW()`) plutôt qu'en PHP.

## Critères d'acceptation
- `SHOW INDEX FROM users` liste les deux index uniques ;
- une connexion sur un port non standard fonctionne ;
- `SELECT @@session.time_zone` donne le fuseau attendu.

## Message court à envoyer
> Anna, deux ajouts à ta liste R-B-08 : `password_changed_at` (pour couper les sessions après une réinitialisation) et des index uniques sur `verify_token` et `reset_token`. Et dans `db()` : `DB_PORT` et le fuseau horaire de session. Tout est dans `docs/CONTRACTS.md` (R-B-12).

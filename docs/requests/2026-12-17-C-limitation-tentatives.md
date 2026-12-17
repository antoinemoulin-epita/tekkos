# Demande : compteur d'événements récents du journal

- Date : 2026-12-17
- Pour : C (Isa)
- De : A (Antoine)
- Référence : CONTRACTS C-10
- Priorité : basse (jalon visé : H5)
- Statut : ouverte

## Besoin
```php
function count_recent_logs(string $action, string $ip, int $seconds): int
```
Nombre d'entrées du journal pour cette action et cette adresse IP depuis `$seconds` secondes.

## Pourquoi
Limiter les tentatives de connexion par adresse IP (P0-04, attente croissante), pas seulement par compte : sinon un attaquant peut essayer un mot de passe sur beaucoup de comptes.

## Repli côté A en attendant
Limite par compte (colonnes R-B-08) ou, à défaut, compteur en session. Contournable : signalé dans le rapport.

## Critères d'acceptation
- 20 `login_failed` depuis la même adresse en 10 minutes : la fonction renvoie 20.

## Message court à envoyer
> Isa, petite fonction facultative pour la sécurité de la connexion : `count_recent_logs($action, $ip, $secondes)` (C-10 dans `docs/CONTRACTS.md`). Si ça te complique la vie, je m'en passe.

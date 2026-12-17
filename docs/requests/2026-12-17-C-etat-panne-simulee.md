# Demande : lire l'état de la panne simulée

- Date : 2026-12-17
- Pour : C (Isa)
- De : A (Antoine)
- Référence : CONTRACTS C-05 (complément `chaos_status()`)
- Priorité : basse (palier 4, M9 ; optionnel)
- Statut : ouverte

## Besoin
```php
/** État de la panne simulée du fournisseur principal. */
function chaos_status(): array   // ['on' => bool, 'until' => ?string]  until : fin prévue 'Y-m-d H:i:s' (heure de Paris), null si on = false
```
Aucune exception attendue ; en cas de doute, `['on' => false, 'until' => null]`.
Rappel C-05 : `ai_status(): array` (`[['provider', 'model', 'ok' => bool, 'latency_ms'], ...]`) et `chaos_set(bool $on): void` (expire seule après 10 min), toujours attendues.

## Pourquoi
Page `/admin/status.php` (M9) : afficher « Panne simulée en cours, elle se coupe seule à 14:25 » et ne proposer que le bon bouton (lancer ou rétablir). Le front lit aussi cet état en JSON (`{providers, chaos: {on, until}}`) pour la séquence de panne.

## Repli côté A en attendant
- sans `ai_status()` : bloc « Bientôt disponible » à la place du tableau des fournisseurs ; JSON `providers: null` ;
- sans `chaos_set()` : interrupteur désactivé avec l'explication « bientôt disponible » ; un POST répond 501 (JSON) ou un message d'erreur (page) ;
- sans `chaos_status()` : état affiché « inconnu », les deux boutons (lancer, rétablir) sont proposés ; JSON `chaos.on: null`, `chaos.until: null`.
Fichiers : `src/web/ai_status_view.php`, `public/admin/status.php`. Fichiers de C cherchés : `src/ai/*.php`, `src/status*.php`, `src/chaos*.php`.

## Critères d'acceptation
- après `chaos_set(true)`, `chaos_status()` renvoie `on: true` et `until` environ 10 minutes plus tard ;
- après `chaos_set(false)` ou après l'expiration, `on: false`, `until: null` ;
- la page affiche l'heure de fin et un seul bouton.

## Message court à envoyer
> Isa, pour la panne simulée de la démo (C-05, palier 4, optionnel) : en plus de `ai_status()` et `chaos_set()`, est-ce que tu pourrais exposer `chaos_status()` qui renvoie `['on' => bool, 'until' => ?string]` ? Ça me permet d'afficher « se coupe seule à 14:25 » côté admin. La page tourne déjà sans (état « bientôt disponible »), rien ne presse.

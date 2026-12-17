# 05b : M5, la question (palier 2, le cœur)

| | |
|---|---|
| Branche | `a/p2-question` |
| Modèle et effort | Opus 5.5, `xhigh` ; Fable 5.2 possible pour le shader de distance si un blocage dure |
| Durée | 10 à 12 h, en plusieurs sessions |
| Prérequis | 05a fusionné ; C-01 `chat_answer()` livrée par Isa (le streaming et `field` sont des plus, pas des prérequis) |

## Prompt

```text
Session palier 2, moment M5 (question). Rôle A. Crée la branche a/p2-question depuis main à jour.
Vérifie d'abord dans docs/BACKLOG.md que le socle du jalon en cours est fait ; sinon, dis-le et attends.

Objectif : le cœur de la démo. La question devient une sonde ; une onde colore chaque étoile selon sa distance réelle ; les K passages du top s'allument avec leur distance et tombent sur le cadran des distances ; des fils les portent vers le prisme ; la réponse s'écrit, chaque citation reliée à son étoile. Chaque nombre affiché est une vraie valeur du serveur.

Lis d'abord : docs/THE_PLAN.md §6 M5 (fiche complète), §3.4 (règle des 800 ms), §4.4 (SSE), §4.6, §4.7 ; §7 (P2-01, P2-02, P2-M5-01 à 07) ; docs/CONTRACTS.md C-01 (et le code réel d'Isa), §5 (flux SSE), §6, §7.

Étape 1, le flux (sans 3D) :
- php-integrator : src/web/sse.php (en-têtes, tampons, ping toutes les 15 s, 90 s au plus) et public/chat_stream.php : POST, CSRF, validation de la question, session_write_close(), puis chat_answer() avec les hooks qui écrivent les événements retrieval, token, incident ; puis done ou notfound ; exceptions traduites en événement error (CONTRACTS §7). Ajout de type (pdf, docx, txt) dans top. Si chat_answer() ne streame pas : un seul done, sans token.
- motion-director : front/src/bridge/sse.js : lecture du flux avec fetch (POST, X-CSRF-Token), parseur SSE robuste (événements coupés entre deux morceaux, plusieurs événements par morceau, commentaires ignorés), AbortController (nouvelle question ou navigation annulent la précédente), émission des événements tekkos:* ; tests Vitest du parseur avec des découpages difficiles.
- motion-director : front/src/ui/chat.js et citations.js : interception du formulaire si JS (le POST classique de chat.php reste le repli) ; affichage par morceaux avec textContent ; zone aria-live mise à jour par phrase terminée ; parseur des marqueurs [n] même coupés entre deux morceaux, transformés en boutons construits en DOM ; affichage progressif de la réponse finale (1,5 s au plus) quand il n'y a pas de streaming ; coût et crédits à la fin.
- motion-director : front/src/ui/dial.js : cadran des distances en SVG (anneaux de distance de 0,2 à 0,8, anneau du seuil en pointillé, un point par passage du top avec titre et distance au survol et au focus) ; alternative accessible : tableau visuellement masqué (passage, document, distance).
Vérifie l'étape 1 de bout en bout (Playwright, @ia si le LLM réel est appelé) avant de passer à la 3D.

Étape 2, le monde (three-engineer) :
- objects/Probe.js (particules qui se condensent, voyagent, pulsent en attente, virent au froid) ;
- Shockwave dans le shader de Galaxy : uShockOrigin, uShockRadius, uShockWidth ; couleur selon aDist (chaud et brillant sous le seuil, froid et terne au-delà, terne si absent de field) ; aHit pour les K du top ;
- étiquettes de distance des K étoiles (troika-three-text, format « 0,43 ») ;
- objects/Threads.js (fils de la sonde aux étoiles, progression de tracé animable) et objects/Capsule.js (capsule qui rejoint le prisme) ; Prism.setState('thinking'|'answer') ;
- liens de survol : une méthode Galaxy.highlight(chunk_id) et un événement de survol d'étoile (raycasting léger sur les seules K étoiles du top).
Si le shader de distance bloque plus d'une heure : le signaler à Antoine (passage à /model fable possible pour cette sous-tâche).

Étape 3, la séquence (motion-director, skill /moment m05) : étiquettes condense, travel, shock, ignite, threads, capsule, answer ; attentes avec délai (15 s pour retrieval) ; règle des 800 ms ; annulation propre ; variante mouvement réduit ; variante mobile ; préréglage fx-lab avec fixtures (top de 5 passages, field de 500, rythme de tokens réaliste).

Tests et critères :
- critères de M5 dans THE_PLAN §6 ;
- les K étoiles allumées sont exactement les sources listées en HTML (test Playwright qui compare les chunk_id) ;
- une question multi-documents allume des étoiles de plusieurs constellations ;
- relancer une question au milieu : aucune animation fantôme, aucun flux resté ouvert (onglet réseau) ;
- budgets au niveau haute pendant l'onde (mesure /perf m05).

Fin : rapport (fichiers, captures par étiquette, mesures, écarts), BACKLOG à jour, message de commit proposé.
```

## Vérifications d'Antoine

- [ ] Pose les trois questions de démonstration : temps jusqu'au premier mot, distances, sources cohérentes.
- [ ] Survole une citation : le bon fil s'allume ; survole une étoile du top : la bonne phrase se surligne.
- [ ] En `?quality=repli` : la réponse, les sources et le cadran sont là.
- [ ] Tu sais expliquer pourquoi le chat passe par un POST et pas par EventSource.

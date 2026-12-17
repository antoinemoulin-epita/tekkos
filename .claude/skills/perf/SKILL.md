---
name: perf
description: "Mesure les performances du front de Tekkos (page ou moment fx-lab) à un niveau de qualité donné avec Chrome DevTools et l'API de debug, puis compare aux budgets de THE_PLAN §4.8 et écrit un rapport."
argument-hint: "[page ou moment, ex. /chat.php ou m05] [ultra|haute|basse]"
disable-model-invocation: true
context: fork
agent: visual-qa
background: false
---

# Mesure de performance

Cible : $0 (par défaut : `m05`). Niveau : $1 (par défaut : `haute`).

1. Vérifier que le site local répond (`curl -sI http://localhost:8080`) et, pour un moment, que fx-lab existe. Sinon s'arrêter et le dire.
2. URL : pour un moment, `http://localhost:8080/fx-lab.php?play=<moment>&seed=1&quality=<niveau>&data=demo` ; pour une page, `http://localhost:8080<page>?quality=<niveau>`.
3. Avec le MCP Chrome DevTools :
   - trace de performance pendant toute la séquence (ou 10 s d'interaction sur une page) ;
   - même trace avec ralentissement CPU ×4 ;
   - relever images par seconde (médiane et 5e centile), tâches longues (> 50 ms), temps de script et de rendu.
4. Avec `window.__tekkos.info()` et `stats()` : appels de dessin, triangles, géométries, textures, mémoire JS.
5. Poids : taille gzip des fichiers JS chargés (onglet réseau), taille des modèles et textures.
6. Comparer chaque mesure aux budgets de `docs/THE_PLAN.md` §4.8 : OK ou dépassement chiffré.
7. Rapport `docs/qa/AAAA-MM-JJ-perf-<cible>-<niveau>.md` : conditions (machine, navigateur, commit), tableau mesures et budgets, trois pistes d'amélioration au plus, classées par gain attendu, avec le fichier concerné.

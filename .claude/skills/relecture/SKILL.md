---
name: relecture
description: "Relecture croisée d'une branche avant fusion (règle du prof) : sécurité, respect des contrats, qualité, et fiche de ce que le relecteur devra savoir expliquer en soutenance. Lecture seule."
argument-hint: "<branche à relire> [branche de base, main par défaut]"
disable-model-invocation: true
context: fork
agent: security-reviewer
background: false
---

# Relecture de la branche $0

Base de comparaison : $1 (par défaut `main`).

1. `git fetch`, puis `git log --oneline <base>..$0` et `git diff --stat <base>...$0` pour le périmètre. Lire chaque fichier modifié en entier dans sa version de la branche (`git show $0:<fichier>`).
2. **Sécurité** : appliquer ta checklist complète au diff et au code qu'il appelle.
3. **Contrats** : chaque fonction exposée ou appelée correspond-elle à `docs/CONTRACTS.md` (noms, paramètres, retours, codes d'erreur) ? Un écart est soit une erreur, soit un contrat à mettre à jour : dire lequel.
4. **Qualité** : lisibilité, nommage, duplication, gestion des erreurs, commentaires utiles, code mort, fichiers qui ne devraient pas être là (secrets, gros fichiers, `vendor/`, `node_modules/`).
5. **Tests** : ce qui est testé, ce qui manque ; si possible, la commande pour lancer les tests de la branche.
6. Rendu, dans cet ordre :
   - verdict : « prête à fusionner », « à corriger avant fusion » ou « à revoir » ;
   - tableau des constats (gravité, fichier:ligne, constat, correction proposée, propriétaire) ;
   - commentaires de PR prêts à coller (un par constat important, ton factuel et courtois) ;
   - **ce que le relecteur doit savoir expliquer en soutenance** : 5 points clés de cette branche, avec fichier:ligne.
Ne modifier aucun fichier.

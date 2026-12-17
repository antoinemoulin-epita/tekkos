---
name: expliquer
description: "Écrit une fiche de soutenance qui explique un fichier, un module ou un sujet du code (ce qu'il fait, pourquoi, sécurité, questions probables du jury), pour la règle du prof où chacun explique le code qu'il a relu."
argument-hint: "<fichier, dossier ou sujet>"
context: fork
agent: docs-writer
background: false
---

# Fiche de soutenance : $ARGUMENTS

1. Lire le ou les fichiers concernés en entier, puis ce qu'ils appellent et ce qui les appelle (jusqu'à un niveau), et les sections liées de `docs/THE_PLAN.md` et `docs/CONTRACTS.md`.
2. Écrire `docs/soutenance/<sujet-court>.md`, en français simple, avec :
   - **En une phrase** : à quoi sert ce code dans Tekkos ;
   - **Le parcours** : ce qui se passe, étape par étape, quand un utilisateur déclenche cette fonctionnalité (avec les fichiers et fonctions, et les lignes clés `fichier:ligne`) ;
   - **Les choix** : pourquoi c'est fait ainsi, et l'alternative écartée ;
   - **La sécurité** : les protections présentes (CSRF, échappement, droits, jetons…) et où elles sont ;
   - **Les limites connues** et ce qu'on ferait avec plus de temps ;
   - **Questions probables du jury** (5 à 8) avec une réponse courte et juste pour chacune ;
   - **À savoir refaire au tableau** : le schéma ou le raisonnement à pouvoir dessiner sans notes.
3. Ne rien inventer : si un comportement n'est pas certain à la lecture du code, l'écrire comme une question à vérifier.
4. Rendre le chemin de la fiche et les 3 points les plus susceptibles de piéger en soutenance.

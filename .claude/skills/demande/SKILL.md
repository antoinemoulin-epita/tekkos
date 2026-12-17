---
name: demande
description: "Écrit une demande à une coéquipière (B Anna ou C Isa) quand le rôle courant a besoin d'une fonction qui n'existe pas ou d'une correction dans un fichier qui n'est pas à lui. À utiliser au lieu de modifier le code d'un autre rôle, notamment après un blocage du hook guard-ownership."
argument-hint: "<B|C> <sujet>"
---

# Demande à $0 : $ARGUMENTS

1. Vérifier dans `docs/requests/INDEX.md` qu'une demande sur ce sujet n'existe pas déjà. Si elle existe : la compléter au lieu d'en créer une autre.
2. Vérifier dans `docs/CONTRACTS.md` si une référence existe (R-B-xx pour B, C-xx pour C). Sinon, ajouter d'abord une proposition dans la bonne section du contrat, avec le statut [PROPOSÉ] et une ligne d'historique.
3. Créer `docs/requests/AAAA-MM-JJ-$0-<sujet-court>.md` à partir de `docs/requests/TEMPLATE.md` :
   - signature PHP exacte, format du retour (clés, types), codes d'erreur ;
   - pourquoi (tâche du plan, page ou moment, jalon) ;
   - repli prévu côté A en attendant, et comment il est annoncé à l'utilisateur ;
   - critères d'acceptation ;
   - **message court** (3 à 6 lignes, ton amical et direct) prêt à envoyer.
4. Ajouter une ligne dans `docs/requests/INDEX.md` (statut : ouverte).
5. Coder le repli dans les fichiers du rôle courant (par exemple `function_exists()` et un état « bientôt disponible »), sans réimplémenter la logique demandée.
6. Rendre : le chemin de la demande et le message court, pour qu'Antoine l'envoie. Ne contacter personne soi-même.

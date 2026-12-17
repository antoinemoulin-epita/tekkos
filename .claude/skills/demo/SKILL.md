---
name: demo
description: "Répétition automatisée du scénario de soutenance de docs/DEMO.md avec Playwright, en local ou en production (lecture seule en production), avec captures, chronométrage et rapport."
argument-hint: "[local|prod]"
disable-model-invocation: true
context: fork
agent: visual-qa
background: false
---

# Répétition du scénario de démonstration

Cible : $0 (par défaut : `local`, soit http://localhost:8080 ; `prod` : https://antoine.moulin.13h37.io).

Règles :
- en **prod** : aucun dépôt, aucune suppression, aucun achat, aucune action d'administration qui modifie. Au plus les trois questions de démonstration (elles consomment des crédits et du quota). Demander confirmation avant la première question ;
- en **local** : parcours complet autorisé.
Les identifiants des comptes de démonstration sont demandés à Antoine ou lus dans les variables d'environnement de test ; ils ne sont jamais écrits dans un fichier.

Étapes, en suivant `docs/DEMO.md` §1 :
1. Accueil : ouverture (M1) et défilement (M2) ; capture à chaque chapitre.
2. Connexion d'Alice ; tableau de bord (M3).
3. (local) Dépôt d'un DOCX de test ; vérifier que le nombre de passages affiché correspond à la réponse du serveur.
4. Question simple, question multi-documents, question hors corpus (questions de `docs/DEMO.md`) : relever le temps jusqu'au premier mot, le temps total, les distances, le nombre de sources ; vérifier que la question hors corpus déclenche « introuvable ».
5. Ouverture d'une source (M6).
6. Bruno : tentative d'accès direct à un document d'Alice (404 attendu).
7. Crédits et factures (lecture en prod, achat simulé en local).
8. Administration (lecture en prod).
9. Carte et finale (M10) si présentes.

À chaque étape : capture, erreurs console, durée. Rapport `docs/qa/AAAA-MM-JJ-demo-<cible>.md` : tableau des étapes (OK, KO, durée), anomalies classées, durée totale comparée aux 12 minutes prévues, liste des captures.

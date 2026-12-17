# 03d : crédits, achats, factures, administration (P0-13, P0-14)

| | |
|---|---|
| Jalon | H9 → H12 « relier quota, achat simulé et factures à l'interface ; terminer l'espace administrateur » |
| Branche | `a/p0-admin` |
| Modèle et effort | Opus 5.5, `high` |
| Durée | 3 h |
| Prérequis | 03c fusionné ; fonctions C-02, C-04 d'Isa et R-B-06, R-B-07 d'Anna (sinon : replis) |

## Prompt

```text
Session palier 0, partie d. Rôle A. Crée la branche a/p0-admin depuis main à jour.
Objectif : jalon H12. Toutes les pages crédits, achats, factures et administration, branchées sur les fonctions de C et B. Aucune logique de crédit, de paiement, de facture ou de statistique écrite par A.

Lis d'abord : docs/THE_PLAN.md P0-13 et P0-14 (§5) ; docs/CONTRACTS.md C-02, C-03, C-04, R-B-06, R-B-07, §4 (invoice.php) ; le code réel d'Isa et d'Anna pour ces fonctions (lecture seule) ; .claude/rules/php-web.md.

Délègue à php-integrator ; security-reviewer relit ; visual-qa vérifie.

Tâches :
1. Pour chaque fonction de C et B listée ci-dessus : existe-t-elle, avec quelle signature réelle ? Mets à jour le statut dans docs/CONTRACTS.md (avec une ligne d'historique) si elle diffère ; /demande pour ce qui manque. Chaque page affiche « bientôt disponible » pour une fonction absente, sans erreur fatale.
2. public/credits.php : solde, requêtes gratuites restantes, abonnement en cours (get_credit_status) ; offres (list_offers) ; formulaire d'achat simulé (POST, CSRF, confirmation, adresse de facturation si C la demande) appelant purchase_offer ; messages d'erreur traduits ; journal purchase si C ne le fait pas déjà (à vérifier dans son code pour éviter le double journal).
3. public/purchases.php : historique (list_purchases), liens de téléchargement PDF et XML.
4. public/invoice.php?purchase=ID&format=pdf|xml : get_invoice_file ; contrôle du propriétaire (404 sinon) ; en-têtes de fichier (php-web.md).
5. Lien « Plus de crédits » quand le chat renvoie quota_epuise ou credits_insuffisants.
6. public/admin/ (require_admin partout, CSRF sur toute action, confirmations, journal de chaque action admin) :
   - index.php : statistiques globales (admin_stats) ;
   - users.php : liste paginée avec recherche par e-mail (SQL de A sur users, requêtes préparées) ; désactiver et réactiver (is_active) ; supprimer : delete_user_files() de B puis suppression de la ligne users (cascade) ; un admin ne peut ni se désactiver ni se supprimer lui-même ;
   - documents.php : tous les documents (admin_list_documents), suppression (admin_delete_document) ;
   - costs.php : coûts IA par utilisateur, par modèle, par période (admin_costs) ;
   - logs.php : journaux filtrables par utilisateur, action, période (admin_logs).
   Tableaux lisibles sur mobile (listes sous 640 px).
7. Tests e2e : achat simulé et téléchargement des deux factures (Alice) ; Bruno ne télécharge pas la facture d'Alice (404) ; parcours admin (désactiver Bruno, vérifier qu'il est déconnecté, le réactiver) ; un utilisateur reçoit 403 sur chaque page admin.
8. Relecture security-reviewer sur les fichiers créés ; corrections A ; le reste en /demande.

Fin : fichiers, statut réel de chaque fonction de B et C, résultats, preuve du jalon H12, demandes ouvertes, message de commit proposé.
```

## Vérifications d'Antoine

- [ ] Achat simulé de bout en bout et factures téléchargées (PDF lisible, XML présent).
- [ ] Coûts IA visibles dans l'administration après quelques questions.
- [ ] Bruno désactivé ne peut plus rien faire ; réactivé, il retrouve l'accès.
- [ ] Preuve du jalon H12 prête.

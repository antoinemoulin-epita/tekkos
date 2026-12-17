# Demande : colonnes de quota gratuit, d'abonnement, de coûts IA et de factures

- Date : 2026-12-17
- Pour : C (Isa), avec B pour le schéma
- De : A (Antoine)
- Référence : CONTRACTS C-09
- Priorité : haute (jalon visé : H9 pour décider, H12 pour livrer)
- Statut : ouverte

## Besoin
À convenir entre B et C avant d'écrire les pages :
- quota gratuit restant (`free_left`) et abonnement (`plan`, `until`) ;
- `ai_requests` : `provider`, `status`, `latency_ms`, `best_distance` ;
- `purchases` : offre, statut, adresse de facturation, montants HT et TTC, devise, numéro de facture ;
- conservation légale des factures : `purchases` part aujourd'hui en `ON DELETE CASCADE` avec le compte (`sql/schema.sql:73`). Conserver les achats (clé `SET NULL` et copie de l'e-mail) ou interdire la suppression d'un compte qui a des achats.

## Pourquoi
Pages crédits, achats, factures et administration des coûts (P0-13, P0-14). Sans ces colonnes, A n'a rien à afficher. Le choix sur la conservation des factures décide du comportement de la suppression de compte dans l'administration.

## Repli côté A en attendant
Pages en mode « bientôt disponible ». Dans l'administration, la suppression d'un compte est remplacée par la désactivation.

## Critères d'acceptation
- les colonnes sont dans `sql/schema.sql` ;
- `get_credit_status()` et `list_purchases()` renvoient les champs du contrat C-02.

## Message court à envoyer
> Isa, avant de coder crédits et factures, il faut qu'on décide avec Anna des colonnes manquantes (quota gratuit, abonnement, coûts par requête, numéro de facture) et de ce qu'on fait des factures quand un compte est supprimé. Liste dans `docs/CONTRACTS.md` (C-09). On en parle à 3 ?

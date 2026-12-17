# Demande : erreurs d'extraction en codes courts et API des comptes non validés

- Date : 2026-12-17
- Pour : B (Anna)
- De : A (Antoine)
- Référence : CONTRACTS R-B-13
- Priorité : moyenne (jalon visé : H9)
- Statut : ouverte

## Besoin
1. Une `Exception` de smalot/pdfparser devient `RuntimeException('pdf_illisible')` (nouveau code, traduit par A, voir CONTRACTS §7).
2. Documenter dans le docblock de `ingest_document()` que l'appelant supprime le fichier stocké en cas d'échec.
3. `api_user()` refuse les comptes non validés (`is_verified = 1`), comme le web.

## Pourquoi
Un PDF chiffré lève aujourd'hui une exception au message technique en anglais (`src/extract.php:34`) : A ne peut pas l'afficher et tombe sur le message générique. Un compte non validé ne peut pas se connecter sur le web mais peut utiliser l'API (`src/api_auth.php:20`).

## Repli côté A en attendant
A attrape `Throwable` autour de l'appel et affiche le message générique « Une erreur est survenue ». A supprime le fichier stocké lui-même.

## Critères d'acceptation
- un PDF chiffré donne `pdf_illisible` ;
- un jeton d'un compte non validé reçoit 401.

## Message court à envoyer
> Anna, deux détails d'erreurs (R-B-13 dans `docs/CONTRACTS.md`) : transformer l'exception de smalot en code court `pdf_illisible`, et faire refuser par `api_user()` les comptes non validés. Rien d'urgent.

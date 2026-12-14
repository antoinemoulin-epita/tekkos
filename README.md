# Tekkos — Assistant documentaire pour PME

Projet Web EPITA 2A (App Dev).

Plateforme web où un utilisateur dépose les documents de son entreprise et les interroge en langage naturel. L'IA répond uniquement à partir de ces documents (RAG), cite ses sources, et indique quand l'information est introuvable.

## Équipe

| Membre | Rôle |
| --- | --- |
| Antoine Moulin | Étudiant A — Web & comptes |
| Anna Bensammar | Étudiant B — Documents & recherche |
| Isadora Cathalat | Étudiant C — IA & services |

## Production

https://antoine.moulin.13h37.io

Pile : Debian 13, Apache 2, PHP 8.4, MariaDB 11.8.

## Connexion au VPS

Connexion par clé SSH, sans mot de passe :

```
ssh root@antoine.moulin.13h37.io
```

Première fois : envoyer sa clé publique (`cat ~/.ssh/id_ed25519.pub`) à Antoine, qui l'ajoute sur le serveur.

## Premier test commun

Envoyer une phrase au modèle d'embeddings, stocker le vecteur reçu, puis vérifier que le LLM répond correctement à une question portant sur cette phrase.

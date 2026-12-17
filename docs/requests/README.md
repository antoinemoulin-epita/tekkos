# docs/requests : demandes entre rôles

Quand une session de A a besoin d'une fonction de B (Anna) ou de C (Isa) qui n'existe pas, Claude **ne la code pas à leur place**. Il écrit une demande ici (skill `/demande`) et code un repli dans les fichiers de A.

## Règles
- Un fichier par sujet : `AAAA-MM-JJ-<B|C>-<sujet-court>.md`, à partir de `TEMPLATE.md`.
- Chaque demande renvoie à une référence de `docs/CONTRACTS.md` (R-B-xx ou C-xx). Si la référence n'existe pas, la demande ajoute d'abord une proposition dans le contrat.
- Chaque demande se termine par un **message court**, prêt à coller sur le canal de l'équipe. C'est Antoine qui l'envoie : Claude ne contacte personne.
- `INDEX.md` liste toutes les demandes et leur statut : ouverte, acceptée, livrée, refusée, remplacée.
- Quand une fonction est livrée : statut « livrée » ici, statut [VALIDÉ] dans le contrat, et suppression du repli s'il n'a plus de raison d'être.

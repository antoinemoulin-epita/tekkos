# 03b : documents et chat de base (P0-06, P0-07)

| | |
|---|---|
| Jalon | H1 → H5 « relier connexion, dépôt TXT et chat ; afficher la réponse et sa référence dans le navigateur » |
| Branche | `a/p0-documents-chat` |
| Modèle et effort | Opus 5.5, `xhigh` |
| Durée | 3 à 4 h |
| Prérequis | 03a fusionné ; branche d'Anna fusionnée dans `main` (ou au moins disponible) |

## Prompt

```text
Session palier 0, partie b. Rôle A. Crée la branche a/p0-documents-chat depuis main à jour.
Objectif : preuve du jalon H5. Alice dépose un TXT, le voit dans sa liste, pose une question et voit la réponse avec ses sources.

Lis d'abord : docs/THE_PLAN.md P0-06 et P0-07 (§5) et §4.7 (texte non fiable) ; docs/CONTRACTS.md §2 (fonctions de B, réelles), §3 C-01 (chat_answer), §4 (points d'entrée A), §7 (messages d'erreur) ; le code réel de src/documents.php, src/extract.php, src/search.php, public/api.php en lecture seule ; .claude/rules/php-web.md et ui-templates.md.

Délègue à php-integrator ; visual-qa pour la vérification.

Tâches :
1. src/web/errors_map.php : human_error(string $code): string avec la table de CONTRACTS §7 (embed_failed_* compris).
2. Documents (public/documents.php, templates/pages/documents.php) :
   - liste via list_documents() : titre, description, date (format français), type déduit du mime_type (étiquette, icône et couleur de type) ; état vide avec appel à déposer ;
   - dépôt par formulaire classique (multipart, CSRF) : handle_upload() de B, puis ingest_document(). Titre par défaut : nom du fichier sans extension. Si handle_upload() n'existe pas encore, arrête-toi sur ce point et demande à Antoine de choisir : (a) attendre la fonction d'Anna (le dépôt web reste désactivé, avec un message) ; (b) code provisoire minimal dans src/web/upload_provisoire.php (taille 10 Mo, detect_mime(), stockage hors public/ sous un nom aléatoire avec extension tirée du MIME), marqué « à remplacer par handle_upload() (R-B-02) » et signalé à Anna ;
   - erreurs : codes de B traduits par human_error() ; UPLOAD_ERR_INI_SIZE et UPLOAD_ERR_FORM_SIZE traduits en fichier_trop_gros ;
   - édition du titre (≤ 255) et de la description (≤ 2 000) avec update_document() ; si la fonction renvoie false alors que le document existe et que rien n'a changé, ne pas afficher d'erreur (R-B-05 point 4) ;
   - suppression avec confirmation (POST, CSRF) via delete_document() ;
   - journal : document_upload, document_update, document_delete via log_action() si la fonction existe.
   Commence par le TXT, vérifie, puis PDF et DOCX (même code ; tests avec un fichier de chaque type).
3. Chat de base (public/chat.php, templates/pages/chat.php), sans streaming :
   - formulaire question (POST, CSRF, 1 à 1 000 caractères) ;
   - si chat_answer() de C existe : réponse et sources (titre, extrait, position, distance formatée « 0,43 ») ; status not_found affiché clairement avec la meilleure distance et le seuil ; erreurs de C traduites ; crédits restants ;
   - sinon : repli honnête : search_question() de B et affichage des passages trouvés, annoncé « Passages trouvés (réponse IA bientôt disponible) » ;
   - le texte des passages et de la réponse est échappé ; les marqueurs [n] deviennent des liens vers la source n (construction côté serveur, échappée) ;
   - pas de journal ici : C journalise les requêtes IA.
4. Tableau de bord : nombre de documents, lien vers le dépôt et le chat.
5. Droits : un test Playwright où Bruno tente d'éditer et de supprimer un document d'Alice en forgeant le POST (id d'Alice) : 404 et document intact.
6. Vérification : php -l ; npm run test ; npm run e2e (documents.spec.js : dépôt TXT, PDF, DOCX, erreur de format, édition, suppression ; chat.spec.js : une question, réponse ou repli affiché) ; les tests qui appellent Cohere ou le LLM portent l'étiquette @ia ; captures 390, 820, 1440 px ; aucune erreur console.

Si chat_answer() ou handle_upload() manquent : vérifie qu'elles sont déjà dans les demandes existantes (docs/requests/) ; sinon /demande.
Fin : fichiers, résultats, preuve du jalon H5 (captures de la réponse avec sa source), demandes ouvertes, message de commit proposé.
```

## Vérifications d'Antoine

- [ ] En local : dépôt d'un TXT, question dont la réponse est dans le TXT, source affichée.
- [ ] Un PDF et un DOCX passent ; un `.exe` renommé en `.pdf` est refusé avec un message humain.
- [ ] Bruno ne voit pas les documents d'Alice.
- [ ] Preuve du jalon H5 prête (capture ou démonstration en direct).

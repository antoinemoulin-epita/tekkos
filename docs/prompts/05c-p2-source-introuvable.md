# 05c : M6 la source, M7 l'introuvable (palier 2)

| | |
|---|---|
| Branche | `a/p2-source` |
| Modèle et effort | Opus 5.5, `xhigh` |
| Durée | 6 à 8 h |
| Prérequis | 05b fusionné ; R-B-03 (`get_chunk`) et R-B-04 (`get_document_file`) livrées par Anna, sinon replis |

## Prompt

```text
Session palier 2, moments M6 (source en 3D) et M7 (introuvable). Rôle A. Crée la branche a/p2-source depuis main à jour.
Vérifie d'abord dans docs/BACKLOG.md que le socle du jalon en cours est fait ; sinon, dis-le et attends.

Lis d'abord : docs/THE_PLAN.md §6 M6 et M7, §4.7 (PDF.js, fichiers) ; §7 (P2-M6-01 à 03, P2-M7-01) ; docs/CONTRACTS.md R-B-03, R-B-04, §4 (source.php, file.php), §5 (notfound), §6.

M6 :
- php-integrator : public/source.php (get_chunk, JSON de CONTRACTS §4, 404 si ce n'est pas à l'utilisateur) et public/file.php (get_document_file, en-têtes de .claude/rules/php-web.md, 404 sinon). Sans ces fonctions de B : la source s'ouvre à partir de l'extrait déjà reçu dans retrieval, sans page PDF, et le lien « Ouvrir le document » est masqué.
- three-engineer : objects/PdfPage.js : import dynamique de pdfjs-dist (vérifie avec Context7 comment servir le worker avec Vite) ; `useWasm: false` (l'option isEvalSupported n'existe plus en PDF.js 6) et worker servi par notre domaine (`?url` de Vite) ; recherche de la page : début du passage (80 caractères normalisés : espaces, ligatures, tirets de coupure) cherché dans le texte de chaque page ; rendu de la page dans un canvas puis CanvasTexture ; surlignage du passage à partir des positions des éléments de texte ; repli « page non localisée » avec une carte du passage. Pour DOCX et TXT : page typographiée à partir du texte du passage (canvas 2D, retour à la ligne, polices du site) en texture. API : open(source, fromStar), close().
- motion-director : séquence m06 (étiquettes : vol, dépliage, surlignage ; retour au même point à la fermeture) et panneau HTML (texte du passage, document, position, lien « Ouvrir le document ») ; Échap ferme ; focus géré (le panneau prend le focus, le rend à la puce d'origine à la fermeture).

M7 (motion-director, avec three-engineer pour ThresholdRing si une version 3D de l'anneau est utile) :
- sur tekkos:notfound : l'onde passe, les échos du top tombent hors de l'anneau du seuil sur le cadran, la sonde vire au bleu froid et s'éteint ;
- message : « Je ne trouve pas cette information dans vos documents. Passage le plus proche : distance 0,58 (seuil 0,50). », avec les valeurs réelles ;
- actions : « Reformuler » (focus dans le champ avec la question) et « Voir le passage le plus proche » (ouvre M6 sur top[0]) ;
- si la règle « pas de crédit consommé » est confirmée par Isa : l'afficher (« Aucun crédit utilisé ») ; sinon ne rien affirmer.

Tests :
- droits : Bruno sur source.php et file.php d'un passage et d'un document d'Alice : 404 (ajouter à tests/e2e/droits.spec.js) ;
- ouverture d'une source PDF, DOCX, TXT ; page PDF introuvable : carte de repli ;
- question hors corpus : message, distances réelles, aucun texte de réponse inventé ;
- préréglages fx-lab m06 et m07, captures par étiquette.

Critères d'acceptation : ceux de M6 et M7 dans THE_PLAN §6.
Fin : rapport, BACKLOG à jour (le palier 2 est-il complet ?), message de commit proposé.
```

## Vérifications d'Antoine

- [ ] Clic sur une citation d'un PDF : la bonne page s'ouvre, le passage est surligné.
- [ ] Question hors corpus : le message affiche les vraies distances ; tes crédits ne bougent pas si Isa a validé la règle.
- [ ] Le palier 2 est complet : tu peux faire la démo du RAG de bout en bout (M4 à M7).

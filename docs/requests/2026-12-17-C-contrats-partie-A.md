# Demande : chat, crédits, journal et administration pour la partie A

- Date : 2026-12-17
- Pour : C (Isa)
- De : A (Antoine)
- Référence : CONTRACTS C-01 à C-07
- Priorité : haute (C-01 et C-03 pour H5, C-02 et C-04 pour H12)
- Statut : ouverte

## Besoin
Tout est détaillé dans `docs/CONTRACTS.md` §3. L'essentiel :

1. **C-01** `chat_answer(int $userId, string $question, array $hooks = []): array` : recherche (fonctions de B), seuil, appel du LLM, coûts, crédits, journal ; tu m'appelles par des fonctions de rappel (`on_retrieval`, `on_token`, `on_incident`) et je m'occupe du flux SSE et de l'affichage. Sans streaming, `on_token` n'est jamais appelé et j'affiche la réponse finale progressivement.
2. **Règle à valider** : si la meilleure distance dépasse `RAG_MAX_DISTANCE` (0,50 proposé), pas d'appel au LLM et pas de crédit consommé ; le modèle cite ses passages sous la forme `[n]`.
3. **C-03** `log_action(?int $userId, string $action, array $context = []): void`. Pas `log()` : la fonction existe déjà en PHP, la redéclarer provoque une erreur fatale.
4. **C-02** crédits, offres, achat simulé, historique, factures ; **C-04** statistiques, coûts et journaux pour l'administration.
5. Optionnel (spectacle) : `field` dans `on_retrieval` (500 distances pour colorer la galaxie, sans second appel au modèle), `ai_status()` et `chaos_set()` pour simuler une panne (C-05), `LLM_PROVIDER=fake` pour les tests (C-07).

## Pourquoi
Relier le chat, les crédits, les factures et l'administration à l'interface (jalons H5 et H12) sans écrire de logique IA côté A.

## Repli côté A en attendant
- sans `chat_answer()` : la page de chat affiche les passages trouvés par `search_question()` de B, annoncés comme « passages trouvés, réponse IA bientôt disponible » ;
- sans `log_action()` : appels ignorés (vérification `function_exists`) et signalés dans le rapport de session ;
- sans fonctions de crédits : pages crédits en mode « bientôt disponible ».

## Critères d'acceptation
- signatures et retours conformes au contrat (ou contrat mis à jour d'un commun accord) ;
- aucun message technique dans les messages d'erreur renvoyés (codes de la section 7 du contrat) ;
- une question hors corpus ne consomme pas de crédit si la règle est validée.

## Message court à envoyer
> Salut Isa, pour relier le chat à l'interface sans empiéter sur ta partie, j'ai écrit une proposition dans `docs/CONTRACTS.md` (section 3). L'idée : `chat_answer($userId, $question, $hooks)`, tu gères recherche, seuil, LLM, coûts et crédits, et tu m'appelles par des callbacks ; moi je fais le flux SSE et l'affichage. Petit point important : nomme ta fonction de journal `log_action()` et pas `log()`, qui existe déjà en PHP et fait planter. Dis-moi ce qui te va, je mets le contrat à jour. Tu préfères quels noms de fichiers ? J'ai mis `src/ai/` par défaut.

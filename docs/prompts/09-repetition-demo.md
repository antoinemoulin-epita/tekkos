# 09 : répétition, vidéo de secours, gel (soutenance)

| | |
|---|---|
| Quand | J-2 pour la répétition, J-1 pour la vidéo et le gel |
| Branche | `a/demo` (corrections seulement) |
| Modèle et effort | Opus 5.5, `high` |
| Prérequis | corpus d'Anna en prod, questions de démonstration écrites (docs/DEMO.md §1) |

## Prompt

```text
Préparation de la soutenance, rôle A. Lis docs/DEMO.md en entier.

1. Lance /demo local, puis, après mon accord, /demo prod (lecture seule, trois questions au plus). Compare les deux rapports.
2. Fais la liste des anomalies trouvées, classées : bloquante pour la démo, gênante, cosmétique. Pour chaque bloquante et gênante du périmètre A : correction minimale (pas de refonte à deux jours de la soutenance), test, et dis-moi si elle peut entrer avant le gel. Pour B et C : message prêt à envoyer.
3. Vérifie la prod : bash infra/checks/smoke.sh https://antoine.moulin.13h37.io ; date d'expiration du certificat ; fx-lab bien en 404 ; APP_DEBUG faux (une page d'erreur provoquée ne montre rien de technique).
4. Mesure le scénario complet : durée de chaque étape et durée totale, comparées au tableau de docs/DEMO.md ; propose les coupes si on dépasse.
5. Prépare la feuille de route du jour J (docs/soutenance/jour-j.md) : ordre des onglets, comptes à utiliser (sans mots de passe), questions dans l'ordre avec les distances attendues, que faire si une étape échoue (renvoi aux plans de secours de DEMO.md), qui parle quand.
6. Coche dans docs/DEMO.md §3 ce qui peut être vérifié automatiquement ; liste ce qu'Antoine doit vérifier à la main.
```

## Vérifications d'Antoine

- [ ] Répétition complète, chronométrée, avec les trois membres.
- [ ] Vidéo de secours enregistrée la veille sur la prod (OBS, 1080p), copiée sur l'ordinateur, une clé USB et le Drive.
- [ ] Gel : plus aucune fusion sur `main` après la vidéo, sauf correctif critique validé par les trois.
- [ ] Le matin : site ouvert 10 min avant sur la machine de démo (shaders compilés, cache chaud), niveau de qualité vérifié sur le projecteur.

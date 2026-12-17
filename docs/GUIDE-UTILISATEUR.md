# Guide utilisateur de Tekkos

Ce guide explique, écran par écran, comment utiliser Tekkos. Il s'adresse à une personne qui travaille dans une petite entreprise et qui n'a besoin d'aucune connaissance technique.

Il décrit l'état réel du site à la date du 17 décembre 2026. Quand une fonction n'est pas encore livrée, le guide le dit avec la mention **Bientôt disponible**. Les captures ont été prises sur une version locale du site (adresse `http://localhost:8080`), avec des comptes et des documents d'exemple. Sur le site en ligne, l'adresse est `https://antoine.moulin.13h37.io`.

## Sommaire

1. [Présentation](#1-présentation)
2. [Créer un compte et valider son adresse](#2-créer-un-compte-et-valider-son-adresse)
3. [Se connecter, mot de passe oublié](#3-se-connecter-mot-de-passe-oublié)
4. [Le tableau de bord](#4-le-tableau-de-bord)
5. [Déposer et gérer ses documents](#5-déposer-et-gérer-ses-documents)
6. [Poser une question](#6-poser-une-question)
7. [La carte de vos documents](#7-la-carte-de-vos-documents)
8. [Profil et mot de passe](#8-profil-et-mot-de-passe)
9. [Jetons API](#9-jetons-api)
10. [Crédits et achats](#10-crédits-et-achats)
11. [Administration](#11-administration)
12. [Effets visuels et son](#12-effets-visuels-et-son)
13. [Erreurs courantes et que faire](#13-erreurs-courantes-et-que-faire)
14. [Accessibilité](#14-accessibilité)
15. [Ce qui n'est pas encore disponible](#15-ce-qui-nest-pas-encore-disponible)

---

## 1. Présentation

### Ce que fait Tekkos

Tekkos est un assistant pour les documents d'une entreprise. Vous déposez vos fichiers, puis vous leur posez des questions en français, comme à un collègue.

- Les réponses viennent **uniquement de vos documents**. Tekkos n'invente pas de réponse à partir d'Internet.
- Chaque réponse **cite ses sources** : vous voyez de quels documents et de quels passages elle vient.
- Si l'information n'est pas dans vos documents, Tekkos **le dit** au lieu de deviner.
- Vos documents restent privés. Une autre personne, même connectée, ne peut ni les voir ni les interroger.

![Page d'accueil de Tekkos : titre, phrase d'explication et boutons Créer un compte et Se connecter, devant un prisme 3D et des constellations de points.](img/guide/accueil.png)

### Ce que Tekkos ne fait pas

- Il ne lit pas les **PDF scannés** (des images de pages, sans texte). Seuls les PDF qui contiennent du vrai texte fonctionnent.
- Il n'accepte que trois formats : **TXT**, **PDF (texte)** et **DOCX**. Pas d'image, pas de tableur, pas de présentation.
- Il ne répond pas aux questions générales (« Quelle est la capitale du Pérou ? »).
- Il ne remplace pas une relecture : vérifiez toujours la source citée avant une décision importante.

### Les écrans

Une fois connecté, la barre du haut donne accès à : **Tableau de bord**, **Documents**, **Assistant**, **Carte**, **Crédits**, **Profil** et **Déconnexion**. Les administrateurs voient aussi **Administration**. Le bouton **Son** et le menu **Effets** (en bas de page) règlent le spectacle visuel et sonore (voir le [chapitre 12](#12-effets-visuels-et-son)).

Le site fonctionne sur ordinateur, tablette et téléphone.

---

## 2. Créer un compte et valider son adresse

### Créer le compte

1. Ouvrez la page d'accueil, puis cliquez sur **Créer un compte**.
2. Remplissez le **prénom**, le **nom**, l'**adresse e-mail** et le **mot de passe** (entre 12 et 128 caractères), puis confirmez le mot de passe.
3. Cliquez sur **Créer mon compte**.

![Formulaire de création de compte avec les champs prénom, nom, adresse e-mail, mot de passe et confirmation.](img/guide/inscription.png)

Une phrase facile à retenir fait un très bon mot de passe, par exemple « mon chat dort sur le canapé bleu ». Il n'y a aucune règle de majuscules ou de symboles.

Si un champ est faux, un message rouge apparaît sous le champ et un résumé en haut du formulaire. Rien n'est perdu : vos réponses restent affichées, sauf les mots de passe.

![Formulaire d'inscription envoyé vide : un message rouge sous chaque champ demande de le remplir.](img/guide/inscription-erreurs.png)

Une adresse e-mail ne peut servir qu'à un seul compte.

### Valider son adresse

Après l'envoi, la page « Vérifiez vos e-mails » s'affiche. Tekkos vous écrit alors un message avec un lien.

![Page « Vérifiez vos e-mails » : elle explique qu'un e-mail vient d'être envoyé et propose de le renvoyer.](img/guide/inscription-envoyee.png)

1. Ouvrez le message. Regardez dans les **indésirables** s'il n'arrive pas.
2. Cliquez sur le lien. Il ne fonctionne **qu'une fois** et reste valable 48 heures au plus.
3. Saisissez le **mot de passe choisi à l'inscription**, puis cliquez sur **Valider mon adresse**. Cette dernière étape évite qu'un programme de l'entreprise (antivirus, filtre de messagerie) valide votre compte à votre place en ouvrant le lien.

![Page de validation : un seul champ, « Mot de passe choisi à l'inscription », et le bouton Valider mon adresse.](img/guide/validation-formulaire.png)

4. Vous arrivez sur la page de connexion avec le message « Votre adresse e-mail est validée. Vous pouvez vous connecter. »

![Page de connexion avec, en haut, le message « Votre adresse e-mail est validée. Vous pouvez vous connecter. »](img/guide/validation-ok.png)

### Si le lien ne marche pas

Le message « Lien invalide ou expiré » apparaît quand le lien a déjà servi, qu'il a expiré ou qu'il est coupé (certains logiciels de messagerie découpent les longs liens). Saisissez votre adresse dans le formulaire « Renvoyer le lien de validation » : vous recevrez un nouveau message.

![Page « Lien invalide ou expiré » avec un formulaire pour renvoyer le lien de validation.](img/guide/validation-lien-invalide.png)

Pour des raisons de sécurité, Tekkos répond toujours de la même façon, que l'adresse soit connue ou non. Si vous ne recevez rien, vérifiez l'adresse saisie.

---

## 3. Se connecter, mot de passe oublié

### Se connecter

1. Ouvrez la page **Connexion**.
2. Saisissez votre adresse e-mail et votre mot de passe, puis cliquez sur **Se connecter**.

![Formulaire de connexion avec adresse e-mail, mot de passe, bouton Se connecter et liens « Mot de passe oublié ? » et « Créer un compte ».](img/guide/connexion.png)

Vous arrivez sur le [tableau de bord](#4-le-tableau-de-bord). Pour quitter, cliquez sur **Déconnexion** en haut à droite. Après deux heures sans aucune action, Tekkos ferme la session : il suffit de se reconnecter.

### Si la connexion échoue

![Formulaire de connexion avec le message d'erreur « E-mail ou mot de passe incorrect. »](img/guide/connexion-erreur.png)

| Message | Ce que cela veut dire |
|---|---|
| E-mail ou mot de passe incorrect. | L'adresse ou le mot de passe est faux. Tekkos ne dit pas lequel des deux, pour ne rien révéler à un inconnu. |
| Votre adresse e-mail n'est pas encore validée. Ouvrez le lien reçu par e-mail. | Le compte existe mais l'étape du [chapitre 2](#valider-son-adresse) n'est pas faite. Un lien « Renvoyer le lien de validation » s'affiche. |
| Ce compte est désactivé. Contactez l'administrateur. | Un administrateur a désactivé le compte. |
| Trop de tentatives de connexion. Réessayez dans … | Trop d'essais ratés de suite. Attendez le délai indiqué. |

### Mot de passe oublié

1. Sur la page de connexion, cliquez sur **Mot de passe oublié ?**
2. Saisissez l'adresse de votre compte, puis cliquez sur **Recevoir le lien**.
3. Le message « Si un compte existe pour cette adresse, un e-mail vient d'être envoyé. Le lien est valable une heure. » s'affiche. Cette phrase est la même que le compte existe ou non.
4. Ouvrez le lien reçu, choisissez un nouveau mot de passe et confirmez-le. Le lien ne fonctionne qu'une fois.

![Page « Mot de passe oublié » après l'envoi : un bandeau annonce qu'un e-mail vient d'être envoyé et que le lien est valable une heure.](img/guide/oubli-envoye.png)

Une fois le mot de passe changé, vos autres sessions ouvertes sont fermées.

---

## 4. Le tableau de bord

C'est la page d'arrivée après la connexion. Elle dit bonjour, indique le nombre de documents déposés et propose deux actions :

- **Documents** : **Déposer un document** ou **Voir mes documents**.
- **Assistant** : **Poser une question**.

![Tableau de bord : « Bonjour, Alice », deux cartes Documents (3 documents déposés) et Assistant, avec leurs boutons.](img/guide/tableau-de-bord.png)

Sur téléphone, la barre du haut se replie derrière le bouton **Menu**.

![Tableau de bord sur téléphone, avec le bouton Menu en haut à droite.](img/guide/m-tableau-de-bord.png)

![Menu ouvert sur téléphone : la liste des pages, de Tableau de bord à Profil, puis le bouton Déconnexion.](img/guide/m-menu.png)

---

## 5. Déposer et gérer ses documents

Page **Documents**.

### Ce qui est accepté

| Règle | Valeur |
|---|---|
| Formats | TXT, PDF (avec du texte) et DOCX |
| Taille | 10 Mo au plus par fichier |
| Longueur | environ 300 000 caractères de texte au plus |
| PDF scannés (images) | non pris en charge |
| PDF protégé par mot de passe ou abîmé | refusé |

### Déposer un document

1. Cliquez sur **Choisir un fichier** et sélectionnez-le. Vous pouvez aussi **glisser le fichier sur la page** : une zone « Déposez le fichier ici » apparaît.
2. Donnez un **titre** (facultatif : sans titre, Tekkos prend le nom du fichier) et une **description** (facultative, utile pour vous y retrouver).
3. Cliquez sur **Déposer le document**.

![Formulaire de dépôt avec un fichier choisi, le titre « Procédure de remboursement » et la description « Frais de repas et de déplacement ».](img/guide/documents-depot-rempli.png)

Une barre de progression suit l'envoi, et un bouton **Annuler l'envoi** permet de l'arrêter. Tekkos lit alors le fichier, le découpe en passages et le prépare pour la recherche. Quand c'est fini, le message « Document « … » ajouté. » s'affiche et le document apparaît dans la liste.

### Gérer la liste

Chaque document apparaît avec son type (TXT, PDF, DOCX), sa date de dépôt, son titre et sa description. Les plus récents sont en haut.

![Liste « Documents déposés (3) » : chaque ligne montre le type, la date, le titre, et les boutons Modifier et Supprimer.](img/guide/documents-liste.png)

**Modifier le titre ou la description.** Cliquez sur **Modifier**, changez les champs, puis **Enregistrer**. Le fichier lui-même ne change pas : pour une nouvelle version, déposez-la et supprimez l'ancienne.

![Page « Modifier un document » : titre et description à modifier, boutons Enregistrer et Annuler.](img/guide/documents-modifier.png)

**Supprimer.** Cliquez sur **Supprimer**. Une page de confirmation demande « Supprimer ce document ? ». Le fichier et tous ses passages sont alors supprimés **définitivement** et l'assistant ne peut plus s'en servir. Il n'y a pas de corbeille. Cliquez sur **Annuler** pour renoncer.

![Page « Supprimer ce document ? » avec l'avertissement que l'action est irréversible, et les boutons Supprimer définitivement et Annuler.](img/guide/documents-supprimer.png)

### Si le dépôt échoue

![Formulaire de dépôt avec le message rouge « Format non pris en charge. Formats acceptés : TXT, PDF (texte) et DOCX. » et le champ fichier entouré de rouge.](img/guide/documents-erreur-format.png)

Le message apparaît au-dessus du champ fichier. Le [tableau du chapitre 13](#13-erreurs-courantes-et-que-faire) liste tous les messages possibles et l'action à faire.

Sur téléphone, la page se présente en une seule colonne :

![Page Documents sur téléphone : formulaire de dépôt en une colonne.](img/guide/m-documents.png)

---

## 6. Poser une question

Page **Assistant**. Vous devez avoir déposé au moins un document. Sinon le message « Déposez d'abord un document : les réponses viennent uniquement de vos documents. » s'affiche.

![Page Assistant avant la première question : un champ « Votre question » et le bouton Poser la question.](img/guide/chat-vide.png)

> **Bientôt disponible.** La réponse rédigée en phrases par l'IA n'est pas encore livrée (elle dépend de la partie C du projet). Un bandeau le rappelle sur la page : « La réponse rédigée par l'IA sera bientôt disponible. En attendant, l'assistant affiche les passages de vos documents les plus proches de votre question. » Tout le reste de ce chapitre (recherche, sources, distances, cadran, « introuvable ») fonctionne déjà.

### Poser la question

1. Écrivez votre question dans le champ (1 000 caractères au plus). Une phrase complète marche mieux que des mots-clés.
2. Cliquez sur **Poser la question**, ou appuyez sur **Ctrl+Entrée** (**Cmd+Entrée** sur Mac).
3. Pour interrompre une réponse en cours, cliquez sur **Arrêter**.

### Quand l'information est trouvée

Exemple : « Quel est le plafond de remboursement du repas ? »

![Résultat : trois passages trouvés (Procédure de remboursement, Contrat de maintenance, Règlement intérieur), chacun avec sa distance, puis le cadran des distances.](img/guide/chat-trouve.png)

La page montre :

- **Les sources**, numérotées [1], [2], [3]. Chacune indique le type et le titre du document, un extrait du passage, son numéro dans le document (« Passage 1 ») et sa **distance**.
- **Le cadran des distances**, un petit schéma circulaire, avec une phrase qui le résume (« 1 passage sous le seuil de 0,50, sur 3. »).

### Comprendre la distance et le cadran

La **distance** mesure à quel point un passage ressemble à votre question. Elle va de 0 à 1 :

- **proche de 0** : le passage parle exactement de la même chose que la question ;
- **proche de 1** : le passage n'a presque rien à voir.

Le **seuil** est fixé à **0,50**. Un passage dont la distance est **sous le seuil** est jugé assez proche pour répondre à la question. Au-delà, il est écarté.

Dans le cadran, votre **question est au centre**. Chaque **point est un passage** : plus il est près du centre, plus il ressemble à la question. Le **cercle en pointillés est le seuil**. Un tableau équivalent est fourni sous le schéma pour les lecteurs d'écran (passage, document, distance, « sous le seuil » ou « au-delà du seuil »). Survolez un point, ou parcourez-les avec la touche **Tab**, pour voir son titre et sa distance.

Dans l'exemple, le passage de la « Procédure de remboursement » est à 0,49 : il passe juste sous le seuil et contient la réponse (« Le repas est remboursé dans la limite de 25 euros »). Les deux autres, à 0,62, sont écartés.

### Ouvrir une source

Cliquez sur **Voir le passage** : un panneau « Passage cité » s'ouvre avec le document, le numéro du passage et son extrait. Fermez-le avec **Fermer** ou la touche **Échap** ; le curseur revient où il était.

![Panneau « Passage cité » ouvert à droite de la page : type et titre du document, numéro du passage, extrait et bouton Ouvrir le document.](img/guide/chat-source.png)

> **Bientôt disponible.** Le panneau montre pour l'instant l'extrait affiché dans la liste, avec la mention « Extrait du passage. Le texte complet sera bientôt disponible. ». Le texte complet du passage et le bouton **Ouvrir le document** (qui ouvre le fichier d'origine dans un nouvel onglet) attendent la partie B.

### Quand l'information est introuvable

Exemple : « Quelle est la recette de la tarte aux framboises ? » Aucun passage n'est assez proche.

![Résultat « Information introuvable » : le message « Je ne trouve pas cette information dans vos documents », la distance la plus proche (0,63) et le seuil (0,50), avec les boutons Reformuler et Voir le passage le plus proche.](img/guide/chat-introuvable.png)

Tekkos ne devine pas. Il écrit « Je ne trouve pas cette information dans vos documents. », donne la distance du passage le plus proche (ici 0,63, au-dessus du seuil de 0,50) et propose deux boutons :

- **Reformuler** : vous ramène dans le champ de la question pour la réécrire.
- **Voir le passage le plus proche** : ouvre le passage le plus proche, pour vérifier à la main.

Que faire :

- **Reformulez** avec les mots du document (« plafond du repas » plutôt que « combien je peux dépenser pour manger »).
- **Vérifiez** que le document qui contient la réponse est bien déposé (page Documents).
- Si le document est un PDF, vérifiez qu'il contient du texte (essayez de sélectionner une phrase avec la souris).

Sur téléphone, la page Assistant s'affiche en une colonne :

![Page Assistant sur téléphone : le champ de question puis la liste des passages trouvés.](img/guide/m-chat.png)

### Limites actuelles

- Chaque question consomme des crédits (voir le [chapitre 10](#10-crédits-et-achats)). Quand il n'y en a plus, le message « Vous n'avez plus de crédits. » s'affiche avec un lien vers l'achat.
- Il y a une limite de questions dans le temps : si vous en posez trop vite, attendez quelques minutes.

---

## 7. La carte de vos documents

Page **Carte**. Elle montre vos documents comme un ciel d'étoiles : **chaque document est une constellation, et chaque étoile est un passage** de ce document.

![Page Carte : titre, bouton Finale, et à droite le panneau « Vos documents » avec les filtres par type, la recherche par titre et la liste des trois documents.](img/guide/carte.png)

À côté de la carte, le panneau **Vos documents** permet de :

- **filtrer par type** : cochez ou décochez PDF, DOCX, TXT (le nombre entre parenthèses compte les documents de ce type) ;
- **chercher par titre** : tapez quelques lettres, puis **Filtrer** ; **Effacer les filtres** remet tout ;
- **Centrer** la carte sur la constellation d'un document ;
- **Ouvrir** un document.

Tout se fait aussi au clavier avec cette liste, sans la souris. Avec la souris ou le doigt, tournez autour de la carte pour la parcourir. Le bouton **Finale** lance une courte séquence de fin, pour le plaisir.

> **Bientôt disponible.** Les étoiles elles-mêmes ne s'affichent pas encore : elles attendent la liste des passages de la partie B. La capture ci-dessus montre donc la carte sans étoiles. Aucune étoile n'est inventée : la carte ne montre que de vrais passages. La liste et les filtres fonctionnent déjà.

Si vous n'avez aucun document, la page affiche « Votre carte est vide » et vous invite à en déposer un.

---

## 8. Profil et mot de passe

Page **Profil**.

![Page Profil : adresse du compte, formulaire Identité (prénom, nom), formulaire Mot de passe, bloc Adresse e-mail et bloc Accès par l'API.](img/guide/profil.png)

### Identité

Changez votre **prénom** et votre **nom**, puis cliquez sur **Enregistrer**. Le message « Votre identité a été enregistrée. » confirme. Le prénom s'affiche sur le tableau de bord.

### Changer le mot de passe

1. Saisissez votre **mot de passe actuel**.
2. Saisissez le **nouveau mot de passe** (entre 12 et 128 caractères), puis confirmez-le.
3. Cliquez sur **Changer le mot de passe**.

Les erreurs s'affichent sous les champs concernés.

![Formulaire de changement de mot de passe avec les erreurs « Le mot de passe doit contenir au moins 12 caractères. » et « Les deux mots de passe sont différents. »](img/guide/profil-erreurs.png)

Après le changement, vos autres sessions ouvertes (un autre navigateur, un autre appareil) sont fermées.

### Adresse e-mail

> **Bientôt disponible.** Le changement d'adresse e-mail n'est pas encore possible : la page l'indique. Quand il le sera, la nouvelle adresse ne remplacera l'ancienne qu'après un clic sur le lien envoyé à cette nouvelle adresse.

---

## 9. Jetons API

Page **Jetons API** (lien « Gérer mes jetons API » en bas du profil).

Un **jeton** est une longue suite de caractères qui remplace votre mot de passe pour un **programme** : un script, un tableur automatisé, un autre logiciel de l'entreprise. Ce programme peut alors lire et gérer vos documents par l'API, sans passer par le site. Si vous n'écrivez pas de programme, vous n'avez pas besoin de jeton.

### Créer un jeton

1. Saisissez votre **mot de passe actuel** (pour confirmer que c'est bien vous).
2. Cliquez sur **Créer un jeton**.
3. Le jeton s'affiche **une seule fois**. Cliquez sur **Copier le jeton** et conservez-le dans un endroit sûr (un gestionnaire de mots de passe). Si vous le perdez, créez-en un autre.

![Jeton créé : un encadré « Votre nouveau jeton » contient le jeton (masqué dans cette capture) et un bouton Copier le jeton.](img/guide/jetons-cree.png)

Avec un mauvais mot de passe, le message « Mot de passe actuel incorrect. » s'affiche et aucun jeton n'est créé.

![Page Jetons API : le champ mot de passe est entouré de rouge avec le message « Mot de passe actuel incorrect. »](img/guide/jetons-erreur.png)

![Page Jetons API : bloc Créer un jeton, bloc Mes jetons et exemple d'appel curl.](img/guide/jetons.png)

### Utiliser le jeton avec curl

Les exemples ci-dessous ont été testés sur le site local. Remplacez `<votre-jeton>` par votre jeton et l'adresse par celle du site (`https://antoine.moulin.13h37.io` en ligne, `http://localhost:8080` en local). Sur le site en ligne, ils n'ont pas été testés.

Lister vos documents :

```bash
curl -H "Authorization: Bearer <votre-jeton>" \
  http://localhost:8080/api.php/documents
```

Réponse (extrait) : une liste JSON avec, pour chaque document, `id`, `title`, `description`, `filename`, `mime_type` et `created_at`.

Déposer un document (TXT, PDF ou DOCX) :

```bash
curl -H "Authorization: Bearer <votre-jeton>" \
  -F "file=@mon-fichier.txt" -F "title=Mon titre" \
  http://localhost:8080/api.php/documents
```

Réponse : `{"id":648,"title":"Mon titre"}` avec le code 201.

Supprimer un document (remplacez `648` par son `id`) :

```bash
curl -X DELETE -H "Authorization: Bearer <votre-jeton>" \
  http://localhost:8080/api.php/documents/648
```

Réponse : `{"ok":true}`. Si le document n'existe pas ou n'est pas à vous : `{"error":"introuvable"}` avec le code 404.

Voir l'historique des questions :

```bash
curl -H "Authorization: Bearer <votre-jeton>" \
  http://localhost:8080/api.php/history
```

Réponses d'erreur de l'API :

| Code | Contenu | Cause |
|---|---|---|
| 401 | `{"error":"non_autorise"}` | jeton absent, faux ou supprimé |
| 404 | `{"error":"introuvable"}` ou `{"error":"route_inconnue"}` | document inexistant, ou adresse d'API inconnue |
| 422 | `{"error":"format_non_supporte"}`, `fichier_manquant`, `fichier_trop_gros` | fichier refusé (mêmes règles que sur le site) |

> L'API est la partie B du projet. Les adresses ci-dessus sont celles livrées au 17 décembre 2026 ; elles peuvent s'enrichir (la recherche par l'API n'existe pas encore).

### Prudence

- Un jeton donne **les mêmes droits que votre compte** sur vos documents. Traitez-le comme un mot de passe.
- Ne l'écrivez jamais dans un fichier partagé, un e-mail, un dépôt de code ou une capture d'écran.
- Si vous pensez qu'il a fuité, changez votre mot de passe sans attendre et prévenez un administrateur.

> **Bientôt disponible.** La liste « Mes jetons » et la **révocation** (supprimer un jeton) ne sont pas encore disponibles depuis la page, qui l'indique. En attendant, un jeton créé reste valable : ne le créez que si vous en avez besoin, et demandez à un administrateur de le supprimer s'il est perdu.

---

## 10. Crédits et achats

Page **Crédits** et page **Mes achats** (lien « Voir mes achats et mes factures »).

Le principe : **chaque question posée à l'assistant consomme des crédits**. On achète des crédits avec des offres. Les achats sont **simulés** : aucun paiement réel n'est effectué.

![Page Crédits : le texte d'explication, le lien vers les achats, et les blocs Mon solde et Offres, chacun marqué « Bientôt disponible ».](img/guide/credits.png)

> **Bientôt disponible.** Cette fonction dépend de la partie C du projet, qui n'est pas encore livrée. Aujourd'hui, la page Crédits indique « Le suivi des crédits est bientôt disponible » à la place du solde, et « L'achat de crédits et les abonnements arrivent bientôt » à la place des offres. Il n'est donc pas encore possible d'acheter, de voir son solde ni de télécharger une facture.

![Page Mes achats : le bouton Acheter des crédits, et le message « L'historique des achats et le téléchargement des factures arrivent bientôt ».](img/guide/achats.png)

Quand la partie C sera livrée, vous pourrez :

- voir votre **solde** de crédits ;
- choisir une **offre** et valider l'achat simulé (avec une adresse de facturation) ;
- retrouver l'**historique** de vos achats et **télécharger les factures**.

---

## 11. Administration

Réservé aux **administrateurs**. Le menu **Administration** n'existe pas pour les autres comptes. Si une personne non autorisée ouvre l'adresse `/admin/`, elle voit la page « Accès refusé ».

![Page « Erreur 403 : Accès refusé » : « Cette page est réservée. Votre compte n'a pas les droits nécessaires. », avec un lien de retour au tableau de bord.](img/guide/acces-interdit.png)

### Vue d'ensemble

Un onglet par sujet : **Vue d'ensemble**, **Utilisateurs**, **Documents**, **Coûts IA**, **Journaux**, **Statut IA**.

![Vue d'ensemble de l'administration : nombre de comptes, comptes actifs, comptes validés, administrateurs, documents et passages, puis les raccourcis vers les autres pages.](img/guide/admin-accueil.png)

La vue d'ensemble donne les chiffres des comptes, des documents et des passages. Les chiffres des requêtes IA et du coût IA affichent « Bientôt disponible » (partie C).

### Utilisateurs

Recherchez un compte par adresse e-mail. Pour chaque compte, vous voyez le nom, le rôle, l'état (Actif ou Désactivé) et la date de création, et vous pouvez :

- ouvrir ses **Documents** ;
- le **Désactiver** (la personne ne peut plus se connecter ; vous pouvez réactiver le compte à tout moment) ;
- le **Supprimer**.

Votre propre compte porte la mention « Votre compte » : vous ne pouvez pas le désactiver ni le supprimer vous-même.

![Page Utilisateurs : champ de recherche et tableau des comptes avec les boutons Documents, Désactiver et Supprimer.](img/guide/admin-utilisateurs.png)

Désactiver et supprimer passent par une page de confirmation. **Supprimer un compte est définitif** : ses documents (fichiers compris), ses passages, ses jetons API, ses requêtes et ses achats sont supprimés.

![Confirmation « Supprimer ce compte ? » avec l'avertissement d'irréversibilité, et les boutons Supprimer définitivement et Annuler.](img/guide/admin-suppression.png)

### Documents

Liste des documents de **tous** les utilisateurs, avec le titre, le type, le propriétaire et la date. Chaque ligne a un bouton **Supprimer** (avec confirmation).

### Coûts IA et Journaux

> **Bientôt disponible.** Les pages **Coûts IA** (coût par utilisateur, par modèle, par période) et **Journaux** (actions enregistrées) affichent « Bientôt disponible » : elles attendent la partie C.

### Statut IA

Cette page montrera l'état des fournisseurs d'IA et permettra de **simuler une panne** du fournisseur principal pour une démonstration : les réponses passent alors par le fournisseur de secours, et la panne s'arrête seule après 10 minutes.

![Page Statut IA : bloc Fournisseurs marqué « Bientôt disponible », puis le bloc « Simuler une panne du fournisseur principal » avec un bouton désactivé.](img/guide/admin-statut.png)

> **Bientôt disponible.** Le statut des fournisseurs et l'interrupteur de panne attendent la partie C. Le bouton **Simuler une panne** est désactivé en attendant.

---

## 12. Effets visuels et son

Tekkos affiche un décor 3D (un prisme, des constellations de points) derrière les pages, et peut jouer des sons. Tout cela est facultatif : le site s'utilise exactement de la même façon sans.

### Le menu Effets

En bas de chaque page, le menu **Effets** règle la richesse du décor 3D :

| Choix | Effet |
|---|---|
| **Automatique** | Tekkos choisit selon votre ordinateur et baisse seul le niveau si l'affichage devient lent. C'est le réglage par défaut. |
| **Ultra** | Tous les effets, pour un ordinateur puissant (carte graphique dédiée, puce Apple Pro). |
| **Haute** | Presque tous les effets. |
| **Basse** | Décor allégé, pour un ordinateur modeste ou un téléphone. |
| **Sans 3D** | Aucun décor 3D : fond uni, pages seules. |

Votre choix est mémorisé dans ce navigateur.

![Tableau de bord au niveau « Sans 3D » : fond uni sans prisme, et le menu Effets du pied de page indique « Sans 3D ».](img/guide/effets-sans-3d.png)

Choisissez **Sans 3D** si le site est lent, si l'ordinateur chauffe, si la batterie baisse vite, ou si le mouvement vous gêne.

### Le bouton Son

Le bouton **Son**, en haut à droite, active ou coupe les sons du site. Le son est **coupé par défaut**. Un clic l'active (l'icône change), un autre le coupe. Le choix est mémorisé dans ce navigateur.

### Mouvement réduit

Si votre système est réglé sur « réduire les animations » (réglage d'accessibilité de Windows, macOS, Android ou iOS), Tekkos le respecte : l'ouverture animée n'est pas jouée, les mouvements de caméra et les textes qui s'écrivent progressivement sont remplacés par un affichage direct. Ce réglage est indépendant du menu Effets.

### L'ouverture animée

À la première visite de la session, la page d'accueil peut jouer une courte ouverture animée. Elle ne se rejoue pas pendant la même session.

---

## 13. Erreurs courantes et que faire

Les messages ci-dessous sont ceux que le site affiche. Aucun message technique n'est jamais montré : si une erreur n'a pas de message dédié, vous voyez « Une erreur est survenue. Réessayez. »

### Dépôt de documents

| Message affiché | Cause | Action |
|---|---|---|
| Aucun fichier reçu. Choisissez un fichier TXT, PDF ou DOCX. | Le formulaire a été envoyé sans fichier. | Choisissez un fichier, puis redéposez. |
| Ce fichier dépasse 10 Mo. | Le fichier est trop gros. | Réduisez-le (exportez le PDF en qualité réduite, supprimez des images) ou découpez-le en deux fichiers. |
| Format non pris en charge. Formats acceptés : TXT, PDF (texte) et DOCX. | Le fichier est d'un autre type (image, tableur, présentation…). | Enregistrez-le en DOCX, PDF ou TXT. |
| Aucun texte n'a pu être extrait. S'il s'agit d'un PDF scanné, il n'est pas pris en charge. | Le fichier est vide ou ne contient que des images. | Utilisez une version avec du vrai texte. Un PDF scanné doit d'abord passer par un logiciel de reconnaissance de texte (OCR). |
| Ce fichier DOCX est illisible ou endommagé. | Le fichier DOCX est abîmé. | Ouvrez-le dans Word, enregistrez-le de nouveau, puis redéposez. |
| Ce fichier PDF est protégé ou endommagé : il n'a pas pu être lu. | PDF chiffré (mot de passe) ou abîmé. | Retirez la protection ou réexportez le PDF. |
| Ce document est trop long pour être analysé (environ 300 000 caractères au plus). | Trop de texte. | Découpez le document en plusieurs fichiers. |
| Le fichier n'a pas pu être enregistré. Réessayez plus tard. | Problème de stockage côté serveur. | Réessayez dans quelques minutes ; si cela persiste, prévenez l'administrateur. |
| Le service d'analyse des documents est momentanément indisponible. Réessayez dans quelques minutes. | Le service qui prépare les documents pour la recherche ne répond pas. | Patientez, puis redéposez. Le document n'a pas été ajouté. |

### Questions à l'assistant

| Message affiché | Cause | Action |
|---|---|---|
| Déposez d'abord un document : les réponses viennent uniquement de vos documents. | Aucun document dans votre compte. | Déposez un document (page Documents). |
| Information introuvable : aucun passage de vos documents n'est assez proche de la question. | Aucun passage sous le seuil de 0,50. | Reformulez, ou déposez le document qui contient la réponse (voir le [chapitre 6](#quand-linformation-est-introuvable)). |
| Vous n'avez plus de crédits. | Le solde est épuisé. | Suivez le lien d'achat (**Bientôt disponible** tant que la partie C n'est pas livrée). |
| Vous avez posé beaucoup de questions en peu de temps. Patientez quelques minutes. | Trop de questions envoyées à la suite. | Attendez quelques minutes. |
| Une autre question est encore en cours. Attendez sa réponse ou arrêtez-la, puis réessayez. | Une question précédente n'est pas terminée. | Attendez la fin de la réponse, ou cliquez sur **Arrêter**. |
| La réponse a pris trop de temps. Réessayez. | Le service d'IA a mis trop de temps. | Posez la question de nouveau. |
| Le service d'IA est indisponible pour le moment. Réessayez plus tard. | Le fournisseur d'IA est en panne. | Réessayez plus tard. |
| Problème de connexion au service d'IA. Réessayez. | Coupure réseau entre Tekkos et le service d'IA. | Réessayez. |
| La réponse reçue était inutilisable. Réessayez. | Le service d'IA a renvoyé une réponse incomplète. | Reposez la question. |
| Ce passage ou ce document est introuvable. | Le passage ou le document a été supprimé, ou n'est pas à vous. | Actualisez la page et reposez la question. |

### Crédits et achats

Ces messages concernent la partie C, **Bientôt disponible**.

| Message affiché | Cause | Action |
|---|---|---|
| Cette offre n'existe plus. | L'offre choisie a été retirée. | Rechargez la page Crédits et choisissez une autre offre. |
| Le paiement simulé a été refusé. | Le paiement simulé a échoué. | Recommencez l'achat. |
| Complétez l'adresse de facturation. | L'adresse de facturation est incomplète. | Remplissez tous les champs d'adresse. |

### Compte et session

| Message affiché | Cause | Action |
|---|---|---|
| Votre session a expiré. Rechargez la page. | Vous êtes resté longtemps sur la page sans agir, ou la session est fermée. | Rechargez la page. Au besoin, reconnectez-vous. |
| Votre session a été fermée. Reconnectez-vous. | Votre mot de passe a été changé ailleurs, ou le compte a été désactivé. | Reconnectez-vous avec le nouveau mot de passe. |
| Lien invalide ou expiré | Le lien reçu par e-mail a déjà servi ou a expiré. | Demandez un nouveau lien. |
| Mot de passe actuel incorrect. | Le mot de passe saisi pour confirmer est faux. | Saisissez de nouveau votre mot de passe actuel. |
| Trop de tentatives. Réessayez dans … | Trop d'essais de suite, ou trop d'envois d'e-mails rapprochés. | Attendez le délai indiqué. |

### Pages d'erreur

| Page | Cause | Action |
|---|---|---|
| Erreur 403, Accès refusé | Votre compte n'a pas le droit d'ouvrir cette page. | Revenez au tableau de bord. |
| Erreur 404, Page introuvable | La page n'existe pas, ou elle n'est pas accessible avec votre compte (par exemple le document d'une autre personne). | Revenez au tableau de bord. |
| Erreur 419, Session expirée | La session a expiré pendant que vous remplissiez un formulaire. | Rechargez la page et recommencez. |
| Erreur 429, Trop de tentatives | Trop de demandes en peu de temps. | Attendez un peu avant de réessayer. |
| Erreur 500, Une erreur est survenue | Panne côté serveur. | Réessayez plus tard et prévenez l'administrateur si cela persiste. |

---

## 14. Accessibilité

Tekkos est conçu pour s'utiliser **au clavier** et avec un **lecteur d'écran**. Les captures montrent l'apparence, mais chaque écran est utilisable sans souris ni vue.

### Au clavier

| Touche | Effet |
|---|---|
| **Tab** / **Maj+Tab** | Passer à l'élément suivant ou précédent. L'élément actif est entouré d'un contour visible. |
| **Entrée** ou **Espace** | Activer un bouton ou un lien. |
| **Ctrl+Entrée** (**Cmd+Entrée** sur Mac) | Envoyer la question dans l'assistant. |
| **Échap** | Fermer le panneau « Passage cité ». Annuler la zone de dépôt par glisser-déposer. |
| Premier **Tab** sur une page | Fait apparaître le lien « Aller au contenu », qui saute la barre de navigation. |

La carte des documents et le cadran des distances se parcourent aussi avec la touche **Tab** : la liste « Vos documents » donne accès à tout ce que la carte 3D montre.

### Avec un lecteur d'écran

- Chaque champ de formulaire a une **étiquette** lue à voix haute ; les erreurs sont annoncées et liées au champ concerné.
- Les **résultats de l'assistant** sont annoncés phrase par phrase, et les résultats de dépôt de document sont annoncés dès qu'ils arrivent.
- Le **cadran des distances** est doublé d'un **tableau** (passage, document, distance, « sous le seuil » ou « au-delà du seuil »).
- Le menu **Effets** et le bouton **Son** sont des commandes ordinaires. Le décor 3D est purement décoratif : il est ignoré par les lecteurs d'écran.

### Autres aides

- Les textes sont lisibles : contraste élevé sur fond sombre, boutons assez grands pour le doigt.
- Le **mouvement réduit** du système est respecté, et le niveau **Sans 3D** retire tout décor animé (voir le [chapitre 12](#12-effets-visuels-et-son)).
- Le site s'adapte à la largeur de l'écran (ordinateur, tablette, téléphone) sans défilement horizontal, et le texte reste lisible quand vous le grossissez.

---

## 15. Ce qui n'est pas encore disponible

Cette liste sert de repère à la date du 17 décembre 2026. Elle disparaîtra au fur et à mesure des livraisons des parties B et C.

| Fonction | Où | Attend |
|---|---|---|
| Réponse rédigée par l'IA (les passages trouvés s'affichent déjà) | Assistant | Partie C |
| Texte complet d'un passage et ouverture du fichier d'origine | Assistant, panneau « Passage cité » | Partie B |
| Étoiles de la carte | Carte | Partie B |
| Solde de crédits, offres, achats simulés, factures | Crédits, Mes achats | Partie C |
| Liste et révocation des jetons API | Jetons API | Partie B |
| Changement d'adresse e-mail | Profil | Partie B |
| Statistiques, coûts IA, journaux, statut des fournisseurs, simulation de panne | Administration | Partie C |

---

## Aide supplémentaire

- Si une page ne répond plus, rechargez-la. Si le problème persiste, essayez le niveau **Sans 3D** (menu Effets).
- Pour toute question sur votre compte, contactez l'administrateur de votre entreprise.
- Pour installer Tekkos sur un serveur, voir la [notice d'installation](INSTALL.md).

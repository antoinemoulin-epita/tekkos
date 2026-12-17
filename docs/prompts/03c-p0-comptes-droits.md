# 03c : comptes complets, profil, jetons API, droits (P0-08 à P0-12)

| | |
|---|---|
| Jalon | H5 → H9 « finaliser les comptes et la gestion documentaire ; vérifier les droits sur chaque action » |
| Branche | `a/p0-comptes` |
| Modèle et effort | Opus 5.5, `xhigh` |
| Durée | 3 à 4 h |
| Prérequis | 03b fusionné ; colonnes R-B-08 livrées par Anna (sinon : replis indiqués) |

## Prompt

```text
Session palier 0, partie c. Rôle A. Crée la branche a/p0-comptes depuis main à jour.
Objectif : les comptes du cahier §5 au complet, les jetons API, et la preuve que les droits sont vérifiés sur chaque action (jalon H9).

Lis d'abord : docs/THE_PLAN.md P0-08 à P0-12 (§5) et §4.4 (comptes, e-mails) ; docs/CONTRACTS.md R-B-06, R-B-08, C-03 ; .claude/rules/php-web.md (section comptes) ; le schéma réel de users (sql/schema.sql, lecture seule).

Délègue à php-integrator ; security-reviewer relit à la fin ; visual-qa vérifie.

Tâches :
1. E-mails : src/web/mail.php avec send_mail($to, $subject, $html, $text). Propose d'ajouter PHPMailer (dépendance Composer partagée : attends l'accord). Transport SMTP réglé par les variables MAIL_* (Mailpit en local). Gabarits templates/emails/ (HTML simple et texte).
2. Inscription (public/register.php) : prénom, nom, e-mail (unique, minuscules), mot de passe (12 à 128 caractères) et confirmation. Jeton de validation : 32 octets aléatoires envoyés, sha256 stocké dans verify_token, expiration 48 h si verify_expires existe. Message neutre identique que l'adresse soit libre ou non ; si elle est prise, e-mail au titulaire (« quelqu'un a essayé de créer un compte avec votre adresse »). Journal register.
3. Validation (public/verify.php?token=…) : comparaison du haché, usage unique, expiration ; succès : is_verified=1, jeton effacé, connexion proposée ; lien de renvoi (limité à 1 par minute). Journal email_verified.
4. Mot de passe oublié (public/forgot.php) et réinitialisation (public/reset.php) : message neutre ; jeton haché dans reset_token, reset_expires à 1 h ; usage unique ; nouveau mot de passe avec confirmation ; session régénérée ; journal password_reset_request et password_reset.
5. Profil (public/profile.php) : modifier prénom et nom ; changer de mot de passe (ancien exigé, journal password_change) ; changer d'e-mail (si pending_email existe : validation de la nouvelle adresse avant bascule ; sinon : désactiver cette fonction avec un message « bientôt disponible » et l'indiquer dans la demande à Anna) ; journal profile_update et email_change.
6. Jetons API (public/tokens.php) : créer avec create_api_token() et afficher le jeton une seule fois (bouton copier, avertissement) ; lister et révoquer avec list_api_tokens() et revoke_api_token() si elles existent (R-B-06), sinon liste masquée avec « bientôt disponible ». Exemple d'appel curl sur la page. Journal api_token_create, api_token_revoke.
7. Limitation des tentatives de connexion avec failed_logins et locked_until si présents (délai croissant après 5 échecs, remise à zéro à la réussite) ; message neutre.
8. Suite des droits tests/e2e/droits.spec.js : pour chaque point d'entrée A qui prend un identifiant (documents : édition, suppression ; et tout autre existant), Bruno reçoit 404 sur les ressources d'Alice ; un utilisateur non admin reçoit 403 sur /admin/ (page vide créée pour le test si besoin) ; un compte désactivé est déconnecté à la requête suivante.
9. Tests e2e des comptes : inscription avec lecture du lien dans Mailpit, validation, connexion ; mot de passe oublié de bout en bout ; changement de mot de passe ; jeton API créé puis utilisé avec curl sur /api.php/documents en local.
10. Relecture : lance security-reviewer sur tous les fichiers A créés ou modifiés ; corrige ce qui est dans le périmètre A ; transmets le reste par /demande.

Fin : fichiers, résultats des tests, constats de sécurité (corrigés ou transmis), preuve du jalon H9 (suite des droits verte), demandes ouvertes, message de commit proposé.
```

## Vérifications d'Antoine

- [ ] Inscription complète en local avec l'e-mail reçu dans Mailpit ; puis en prod avec une adresse yopmail.
- [ ] Le lien de validation ne marche qu'une fois ; le lien de réinitialisation expire.
- [ ] La suite `droits.spec.js` est verte.
- [ ] Tu sais expliquer : pourquoi on stocke le haché des jetons, pourquoi les messages sont neutres.

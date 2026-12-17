<?php

declare(strict_types=1);

/**
 * Comptes : inscription, validation d'adresse, mot de passe oublié, profil (P0-08 à P0-10).
 *
 * Jetons envoyés par e-mail : 32 octets aléatoires (64 caractères hexadécimaux). En base, seulement leur
 * haché sha256 (verify_token, reset_token) : quelqu'un qui lit la base ne peut pas s'en servir.
 * Usage unique : le haché est effacé dans la même requête UPDATE que l'action, avec une condition sur sa
 * valeur, donc deux clics simultanés ne peuvent pas l'utiliser deux fois.
 *
 * Les expirations sont calculées et comparées en SQL (NOW()) : PHP et MariaDB n'ont pas forcément le même
 * fuseau horaire (demande R-B-12), une comparaison faite d'un seul côté reste juste.
 *
 * Colonnes optionnelles (R-B-08), utilisées dès qu'elles existent :
 * - verify_expires : sans elle, le lien de validation n'expire pas (il reste à usage unique) ;
 * - pending_email : sans elle, le changement d'adresse est désactivé (« bientôt disponible ») ;
 * - password_changed_at : sans elle, les autres sessions sont fermées grâce à l'empreinte du haché (auth.php).
 *
 * Limites d'envoi (limiteur de fichiers, rate_limit.php), quel que soit le chemin (inscription, adresse déjà
 * prise, renvoi du lien, réinitialisation, changement d'adresse) : 1 e-mail par minute et 5 par 24 h vers une
 * même adresse, 10 envois par heure depuis une même IP. Au-delà, rien n'est envoyé ni modifié, et la page
 * affiche le même message neutre.
 */

require_once __DIR__ . '/users.php';
require_once __DIR__ . '/validation.php';
require_once __DIR__ . '/throttle.php';
require_once __DIR__ . '/mail.php';
require_once __DIR__ . '/rate_limit.php';

const VERIFY_TOKEN_HOURS = 48;
const RESET_TOKEN_MINUTES = 60;
const MAIL_COOLDOWN_SECONDS = 60;
const ACCOUNT_TOKEN_PATTERN = '/^[a-f0-9]{64}$/';
const MAIL_TO_MINUTE_MAX = 1;
const MAIL_TO_DAY_MAX = 5;
const MAIL_IP_HOUR_MAX = 10;
/** Durée minimale des réponses d'inscription, de renvoi du lien et de mot de passe oublié (millisecondes). */
const ACCOUNT_MIN_RESPONSE_MS = 600;

/* ---------- Jetons ---------- */

/**
 * Nouveau jeton : la valeur à envoyer par e-mail et le haché à stocker.
 *
 * @return array{token: string, hash: string}
 */
function account_token_create(): array
{
    $token = bin2hex(random_bytes(32));

    return ['token' => $token, 'hash' => hash('sha256', $token)];
}

/** Haché d'un jeton reçu, ou null si son format est invalide (inutile d'interroger la base). */
function account_token_hash(mixed $token): ?string
{
    if (!is_string($token) || preg_match(ACCOUNT_TOKEN_PATTERN, $token) !== 1) {
        return null;
    }

    return hash('sha256', $token);
}

/** Lien absolu envoyé par e-mail (/verify.php?token=… ou /reset.php?token=…). */
function account_link(string $path, string $token): string
{
    return app_url() . $path . '?' . http_build_query(['token' => $token]);
}

/** Fragment SQL fixe qui pose l'expiration du jeton de validation, si la colonne existe. */
function verify_expires_set_sql(): string
{
    return users_has_column('verify_expires') ? ', verify_expires = NOW() + INTERVAL ' . VERIFY_TOKEN_HOURS . ' HOUR' : '';
}

/* ---------- Limite d'envoi d'e-mails (1 par minute et par session) ---------- */

/** Secondes à attendre avant un nouvel envoi de ce type depuis cette session (0 : permis). */
function mail_cooldown_wait(string $kind, ?int $now = null): int
{
    $now ??= time();
    $last = $_SESSION['mail_cooldown'][$kind] ?? null;

    return is_int($last) ? max(0, $last + MAIL_COOLDOWN_SECONDS - $now) : 0;
}

function mail_cooldown_start(string $kind, ?int $now = null): void
{
    $_SESSION['mail_cooldown'][$kind] = $now ?? time();
}

/* ---------- Limites d'envoi indépendantes de la session ---------- */

/**
 * Réserve un envoi d'e-mail vers $email. Renvoie false (rien n'est compté) si l'une des limites est atteinte :
 * 1 par minute et 5 par 24 h vers cette adresse, 10 par heure depuis l'IP du client.
 */
function mail_quota_take(string $email, ?int $now = null): bool
{
    $ip = client_ip();
    if (rate_limit_peek('mail_to_minute', $email, MAIL_TO_MINUTE_MAX, 60, $now)
        || rate_limit_peek('mail_to_day', $email, MAIL_TO_DAY_MAX, 86_400, $now)
        || rate_limit_peek('mail_ip', $ip, MAIL_IP_HOUR_MAX, 3_600, $now)) {
        return false;
    }
    rate_limit_hit('mail_to_minute', $email, MAIL_TO_MINUTE_MAX, 60, $now);
    rate_limit_hit('mail_to_day', $email, MAIL_TO_DAY_MAX, 86_400, $now);
    rate_limit_hit('mail_ip', $ip, MAIL_IP_HOUR_MAX, 3_600, $now);

    return true;
}

/**
 * Durée de réponse minimale des actions qui pourraient révéler l'existence d'une adresse par leur temps
 * (inscription, renvoi du lien, mot de passe oublié). À appeler sur tous les chemins, avant la réponse.
 */
function account_pad_response(): void
{
    pad_response_time(request_start_time(), ACCOUNT_MIN_RESPONSE_MS);
}

/* ---------- Inscription et validation ---------- */

/**
 * Inscrit un compte (non validé) et envoie le lien de validation.
 *
 * Adresse déjà prise par un compte validé : rien n'est modifié, le titulaire est prévenu par e-mail.
 * Adresse prise par un compte jamais validé : nom, mot de passe et jeton sont remplacés par cette inscription
 * (la dernière inscription gagne, l'ancien lien ne marche plus) et le lien part à l'adresse.
 * Limite d'envoi atteinte (mail_quota_take) : rien n'est créé, modifié ni envoyé (statut limited).
 * Dans tous les cas la page affiche le même message : elle ne révèle pas si l'adresse existe.
 *
 * @return array{status: 'created'|'renewed'|'exists'|'limited', user_id: ?int}
 */
function account_register(string $firstName, string $lastName, string $email, string $password): array
{
    // Haché calculé dans tous les cas : le temps de réponse ne dépend pas de l'existence du compte.
    $hash = password_hash($password, PASSWORD_DEFAULT);
    $token = account_token_create();
    $existing = find_user_by_email($email);
    if (!mail_quota_take($email)) {
        return ['status' => 'limited', 'user_id' => $existing !== null ? (int) $existing['id'] : null];
    }

    if ($existing === null) {
        try {
            $stmt = db()->prepare(
                'INSERT INTO users (email, password_hash, first_name, last_name, role, is_verified, is_active, verify_token)
                 VALUES (?, ?, ?, ?, \'user\', 0, 1, ?)'
            );
            $stmt->execute([$email, $hash, $firstName, $lastName, $token['hash']]);
            $userId = (int) db()->lastInsertId();
            account_set_verify_expiry($userId);
            account_send_verify_mail($email, $token['token']);

            return ['status' => 'created', 'user_id' => $userId];
        } catch (PDOException $error) {
            if ($error->getCode() !== '23000') {
                throw $error;
            }
            // Inscription simultanée avec la même adresse : on retombe sur le cas « adresse prise ».
            $existing = find_user_by_email($email);
            if ($existing === null) {
                throw $error;
            }
        }
    }

    $userId = (int) $existing['id'];
    if (!(bool) $existing['is_verified']) {
        $stmt = db()->prepare(
            'UPDATE users SET password_hash = ?, first_name = ?, last_name = ?, verify_token = ?' . verify_expires_set_sql()
            . ' WHERE id = ? AND is_verified = 0'
        );
        $stmt->execute([$hash, $firstName, $lastName, $token['hash'], $userId]);
        account_send_verify_mail($email, $token['token']);

        return ['status' => 'renewed', 'user_id' => $userId];
    }

    send_template_mail($email, 'Tentative de création de compte sur Tekkos', 'register-exists', [
        'loginUrl' => app_url() . '/login.php',
        'forgotUrl' => app_url() . '/forgot.php',
    ]);

    return ['status' => 'exists', 'user_id' => $userId];
}

function account_set_verify_expiry(int $userId): void
{
    if (!users_has_column('verify_expires')) {
        return;
    }
    $stmt = db()->prepare('UPDATE users SET verify_expires = NOW() + INTERVAL ' . VERIFY_TOKEN_HOURS . ' HOUR WHERE id = ?');
    $stmt->execute([$userId]);
}

/**
 * Lien de validation. Pas de prénom dans cet e-mail : il a été choisi par la personne qui s'inscrit,
 * qui n'est peut-être pas la titulaire de l'adresse (texte imposé à un tiers).
 */
function account_send_verify_mail(string $email, string $token): bool
{
    return send_template_mail($email, 'Validez votre adresse e-mail', 'verify', [
        'link' => account_link('/verify.php', $token),
        'hours' => VERIFY_TOKEN_HOURS,
        'expires' => users_has_column('verify_expires'),
    ]);
}

/**
 * Compte associé à un jeton de validation encore valable, ou null (jeton inconnu, déjà utilisé, expiré).
 * Sert à la fois à la validation d'une inscription et à la confirmation d'une nouvelle adresse.
 *
 * @return array{id: int, email: string, pending_email: ?string, is_verified: bool}|null
 */
function account_find_by_verify_token(mixed $token): ?array
{
    $hash = account_token_hash($token);
    if ($hash === null) {
        return null;
    }
    $pending = users_has_column('pending_email') ? 'pending_email' : 'NULL AS pending_email';
    $expiry = users_has_column('verify_expires') ? ' AND (verify_expires IS NULL OR verify_expires > NOW())' : '';
    $stmt = db()->prepare(
        'SELECT id, email, ' . $pending . ', is_verified, verify_token FROM users WHERE verify_token = ? AND is_active = 1' . $expiry . ' LIMIT 1'
    );
    $stmt->execute([$hash]);
    $row = $stmt->fetch();
    if (!is_array($row) || !hash_equals((string) $row['verify_token'], $hash)) {
        return null;
    }

    return [
        'id' => (int) $row['id'],
        'email' => (string) $row['email'],
        'pending_email' => $row['pending_email'] === null ? null : (string) $row['pending_email'],
        'is_verified' => (bool) $row['is_verified'],
    ];
}

/**
 * Utilise un jeton de validation.
 *
 * Statuts : verified (inscription validée), email_changed (nouvelle adresse confirmée),
 * conflict (la nouvelle adresse a été prise entre-temps : demande annulée), invalid.
 *
 * @return array{status: string, user_id: ?int}
 */
function account_confirm_token(mixed $token): array
{
    $account = account_find_by_verify_token($token);
    if ($account === null) {
        return ['status' => 'invalid', 'user_id' => null];
    }
    $hash = (string) account_token_hash($token);
    $clearExpiry = users_has_column('verify_expires') ? ', verify_expires = NULL' : '';

    if ($account['is_verified'] && $account['pending_email'] !== null) {
        try {
            $stmt = db()->prepare(
                'UPDATE users SET email = pending_email, pending_email = NULL, verify_token = NULL' . $clearExpiry
                . ' WHERE id = ? AND verify_token = ?'
            );
            $stmt->execute([$account['id'], $hash]);
        } catch (PDOException $error) {
            if ($error->getCode() !== '23000') {
                throw $error;
            }
            $stmt = db()->prepare('UPDATE users SET pending_email = NULL, verify_token = NULL' . $clearExpiry . ' WHERE id = ?');
            $stmt->execute([$account['id']]);

            return ['status' => 'conflict', 'user_id' => $account['id']];
        }

        return ['status' => $stmt->rowCount() === 1 ? 'email_changed' : 'invalid', 'user_id' => $account['id']];
    }

    $stmt = db()->prepare(
        'UPDATE users SET is_verified = 1, verify_token = NULL' . $clearExpiry . ' WHERE id = ? AND verify_token = ?'
    );
    $stmt->execute([$account['id'], $hash]);

    return ['status' => $stmt->rowCount() === 1 ? 'verified' : 'invalid', 'user_id' => $account['id']];
}

/**
 * Validation d'un lien avec le mot de passe du compte (constat S1).
 *
 * Une inscription sur une adresse jamais validée remplace le mot de passe : sans ce contrôle, quelqu'un pourrait
 * s'inscrire avec l'adresse d'une autre personne, qui validerait d'un clic un compte dont il connaît le mot de passe.
 * Exiger le mot de passe prouve que la personne qui clique est celle qui l'a choisi. Les échecs sont comptés
 * comme des échecs de connexion (account_check_current_password).
 *
 * Statuts : ceux de account_confirm_token, plus wrong_password et throttled (voir wait).
 * kind : register ou email_change, pour réafficher le bon formulaire.
 *
 * @return array{status: string, user_id: ?int, wait: int, kind: string}
 */
function account_confirm_with_password(mixed $token, string $password): array
{
    $account = account_find_by_verify_token($token);
    if ($account === null) {
        return ['status' => 'invalid', 'user_id' => null, 'wait' => 0, 'kind' => 'register'];
    }
    $kind = account_verify_kind($account);
    $check = account_check_current_password($account['id'], $password);
    if ($check['status'] !== 'ok') {
        return [
            'status' => $check['status'] === 'throttled' ? 'throttled' : 'wrong_password',
            'user_id' => $account['id'],
            'wait' => $check['wait'],
            'kind' => $kind,
        ];
    }

    return account_confirm_token($token) + ['wait' => 0, 'kind' => $kind];
}

/** register (validation d'une inscription) ou email_change (confirmation d'une nouvelle adresse). */
function account_verify_kind(array $account): string
{
    return $account['is_verified'] && $account['pending_email'] !== null ? 'email_change' : 'register';
}

/**
 * Renvoie un lien de validation à un compte actif non validé. Renvoie l'id du compte si un e-mail est parti.
 * Limites d'envoi vérifiées avant de remplacer le jeton : un renvoi refusé ne casse pas le lien déjà envoyé.
 */
function account_resend_verification(string $email): ?int
{
    $user = find_user_by_email($email);
    if ($user === null || (bool) $user['is_verified'] || !(bool) $user['is_active'] || !mail_quota_take($email)) {
        return null;
    }
    $token = account_token_create();
    $recent = users_has_column('verify_expires')
        ? ' AND (verify_expires IS NULL OR verify_expires <= NOW() + INTERVAL ' . (VERIFY_TOKEN_HOURS * 60 - 1) . ' MINUTE)'
        : '';
    $stmt = db()->prepare(
        'UPDATE users SET verify_token = ?' . verify_expires_set_sql() . ' WHERE id = ? AND is_verified = 0' . $recent
    );
    $stmt->execute([$token['hash'], (int) $user['id']]);
    if ($stmt->rowCount() !== 1) {
        return null;
    }
    account_send_verify_mail($email, $token['token']);

    return (int) $user['id'];
}

/* ---------- Mot de passe oublié ---------- */

/**
 * Prépare une réinitialisation pour un compte actif et validé, et envoie le lien (valable 1 h).
 * Un seul envoi par minute et par compte (calculé sur reset_expires). Renvoie l'id si un e-mail est parti.
 * Un compte non validé n'en reçoit pas : il passe par le renvoi du lien de validation.
 */
function account_request_reset(string $email): ?int
{
    $user = find_user_by_email($email);
    if ($user === null || !(bool) $user['is_active'] || !(bool) $user['is_verified'] || !mail_quota_take($email)) {
        return null;
    }
    $token = account_token_create();
    $stmt = db()->prepare(
        'UPDATE users SET reset_token = ?, reset_expires = NOW() + INTERVAL ' . RESET_TOKEN_MINUTES . ' MINUTE
         WHERE id = ? AND is_active = 1
           AND (reset_expires IS NULL OR reset_expires <= NOW() + INTERVAL ' . (RESET_TOKEN_MINUTES - 1) . ' MINUTE)'
    );
    $stmt->execute([$token['hash'], (int) $user['id']]);
    if ($stmt->rowCount() !== 1) {
        return null;
    }
    send_template_mail($email, 'Réinitialisez votre mot de passe', 'reset', [
        'firstName' => (string) ($user['first_name'] ?? ''),
        'link' => account_link('/reset.php', $token['token']),
        'minutes' => RESET_TOKEN_MINUTES,
    ]);

    return (int) $user['id'];
}

/** Id du compte associé à un jeton de réinitialisation encore valable, ou null. */
function account_find_by_reset_token(mixed $token): ?int
{
    $hash = account_token_hash($token);
    if ($hash === null) {
        return null;
    }
    $stmt = db()->prepare(
        'SELECT id, reset_token FROM users WHERE reset_token = ? AND reset_expires > NOW() AND is_active = 1 LIMIT 1'
    );
    $stmt->execute([$hash]);
    $row = $stmt->fetch();
    if (!is_array($row) || !hash_equals((string) $row['reset_token'], $hash)) {
        return null;
    }

    return (int) $row['id'];
}

/**
 * Remplace le mot de passe avec un jeton de réinitialisation (usage unique). Renvoie l'id du compte, ou null.
 * Le compteur d'échecs de connexion est remis à zéro et, si la colonne existe, password_changed_at ferme
 * toutes les sessions ouvertes du compte.
 */
function account_reset_password(mixed $token, string $password): ?int
{
    $userId = account_find_by_reset_token($token);
    if ($userId === null) {
        return null;
    }
    $stmt = db()->prepare(
        'UPDATE users SET password_hash = ?, reset_token = NULL, reset_expires = NULL' . password_changed_set_sql()
        . ' WHERE id = ? AND reset_token = ? AND reset_expires > NOW()'
    );
    $stmt->execute([password_hash($password, PASSWORD_DEFAULT), $userId, (string) account_token_hash($token)]);

    return $stmt->rowCount() === 1 ? $userId : null;
}

/** Fragment SQL fixe : horodatage du changement et remise à zéro du compteur d'échecs, si les colonnes existent. */
function password_changed_set_sql(): string
{
    $sql = users_has_column('password_changed_at') ? ', password_changed_at = NOW()' : '';
    if (users_has_column('failed_logins') && users_has_column('locked_until')) {
        $sql .= ', failed_logins = 0, locked_until = NULL';
    }

    return $sql;
}

/* ---------- Profil ---------- */

/**
 * Vérifie le mot de passe actuel d'un utilisateur connecté (changement de mot de passe ou d'adresse).
 * Les échecs comptent comme des échecs de connexion : une session volée ne permet pas de deviner le mot de passe.
 *
 * @return array{status: 'ok'|'wrong'|'throttled', wait: int}
 */
function account_check_current_password(int $userId, string $password): array
{
    $user = find_user_by_id($userId);
    if ($user === null) {
        return ['status' => 'wrong', 'wait' => 0];
    }
    $email = (string) $user['email'];
    $wait = throttle_wait($email, $user);
    if ($wait > 0) {
        return ['status' => 'throttled', 'wait' => $wait];
    }
    if ($password === '' || strlen($password) > 1024 || !password_verify($password, (string) $user['password_hash'])) {
        $wait = throttle_fail($email, $user);

        return ['status' => $wait > 0 ? 'throttled' : 'wrong', 'wait' => $wait];
    }
    throttle_clear($email, $user);

    return ['status' => 'ok', 'wait' => 0];
}

/**
 * Change le mot de passe d'un utilisateur connecté (ancien mot de passe déjà vérifié).
 * Les autres sessions du compte seront fermées ; la page appelle ensuite session_remember_password()
 * pour garder la session courante ouverte.
 */
function account_change_password(int $userId, string $newPassword): void
{
    $stmt = db()->prepare('UPDATE users SET password_hash = ?' . password_changed_set_sql() . ' WHERE id = ?');
    $stmt->execute([password_hash($newPassword, PASSWORD_DEFAULT), $userId]);
}

/** Vrai si le changement d'adresse e-mail est disponible (colonne pending_email, R-B-08). */
function email_change_available(): bool
{
    return users_has_column('pending_email');
}

/**
 * Demande de changement d'adresse : la nouvelle adresse est gardée dans pending_email et ne remplace
 * l'ancienne qu'après un clic sur le lien envoyé à la nouvelle adresse.
 * Adresse déjà prise par un autre compte : aucun envoi, mais la page affiche le même message.
 * Renvoie true si un e-mail est parti.
 */
function account_request_email_change(int $userId, string $newEmail): bool
{
    if (!email_change_available() || find_user_by_email($newEmail) !== null || !mail_quota_take($newEmail)) {
        return false;
    }
    $user = find_user_by_id($userId);
    if ($user === null) {
        return false;
    }
    $token = account_token_create();
    $stmt = db()->prepare(
        'UPDATE users SET pending_email = ?, verify_token = ?' . verify_expires_set_sql() . ' WHERE id = ? AND is_verified = 1'
    );
    $stmt->execute([$newEmail, $token['hash'], $userId]);
    if ($stmt->rowCount() !== 1) {
        return false;
    }

    return send_template_mail($newEmail, 'Confirmez votre nouvelle adresse e-mail', 'email-change', [
        'firstName' => (string) ($user['first_name'] ?? ''),
        'link' => account_link('/verify.php', $token['token']),
        'hours' => VERIFY_TOKEN_HOURS,
        'expires' => users_has_column('verify_expires'),
    ]);
}

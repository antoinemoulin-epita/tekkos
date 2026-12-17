<?php

declare(strict_types=1);

/**
 * Accès SQL à la table users (la seule table que A lit et écrit directement, CONTRACTS §9).
 * Requêtes préparées uniquement. A n'écrit jamais users.credits (colonne de C).
 */

require_once __DIR__ . '/../db.php';

/** Colonnes toujours présentes (sql/schema.sql d'Anna). */
const USER_BASE_COLUMNS = ['id', 'email', 'password_hash', 'first_name', 'last_name', 'role', 'is_verified', 'is_active', 'credits', 'created_at'];

/** Colonnes demandées à Anna (R-B-08, R-B-12), lues seulement si elles existent. */
const USER_OPTIONAL_COLUMNS = ['failed_logins', 'locked_until', 'last_login_at', 'pending_email', 'password_changed_at'];

/**
 * Noms des colonnes réelles de users, lus une fois par requête dans INFORMATION_SCHEMA.
 * Permet au code de profiter des colonnes de R-B-08 dès qu'Anna les ajoute, sans modification.
 *
 * @return array<string, true>
 */
function users_columns(): array
{
    static $columns = null;
    if ($columns === null) {
        $stmt = db()->prepare(
            'SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?'
        );
        $stmt->execute(['users']);
        $columns = array_fill_keys(array_map('strval', $stmt->fetchAll(PDO::FETCH_COLUMN)), true);
    }

    return $columns;
}

function users_has_column(string $column): bool
{
    return isset(users_columns()[$column]);
}

/** Liste SQL des colonnes à lire : colonnes de base et colonnes optionnelles présentes (liste blanche). */
function users_select_list(): string
{
    $columns = USER_BASE_COLUMNS;
    foreach (USER_OPTIONAL_COLUMNS as $column) {
        if (users_has_column($column)) {
            $columns[] = $column;
        }
    }

    return implode(', ', $columns);
}

function find_user_by_email(string $email): ?array
{
    $stmt = db()->prepare('SELECT ' . users_select_list() . ' FROM users WHERE email = ? LIMIT 1');
    $stmt->execute([$email]);
    $row = $stmt->fetch();

    return is_array($row) ? $row : null;
}

function find_user_by_id(int $id): ?array
{
    $stmt = db()->prepare('SELECT ' . users_select_list() . ' FROM users WHERE id = ? LIMIT 1');
    $stmt->execute([$id]);
    $row = $stmt->fetch();

    return is_array($row) ? $row : null;
}

/** Remplace le haché du mot de passe (password_needs_rehash à la connexion, changement de mot de passe). */
function update_password_hash(int $userId, string $hash): void
{
    $stmt = db()->prepare('UPDATE users SET password_hash = ? WHERE id = ?');
    $stmt->execute([$hash, $userId]);
}

/** Modifie le prénom et le nom (valeurs déjà validées par validate_text). */
function update_user_names(int $userId, string $firstName, string $lastName): void
{
    $stmt = db()->prepare('UPDATE users SET first_name = ?, last_name = ? WHERE id = ?');
    $stmt->execute([$firstName, $lastName, $userId]);
}

/**
 * Empreinte du dernier changement de mot de passe (valeur de password_changed_at, ou chaîne vide).
 * Gardée en session à la connexion : si elle change en base, les autres sessions sont fermées
 * (voir current_user). On compare des chaînes, pas des heures : aucun souci de fuseau entre PHP et MariaDB.
 */
function user_password_stamp(array $user): string
{
    $value = $user['password_changed_at'] ?? null;

    return $value === null ? '' : (string) $value;
}

/**
 * Empreinte du haché du mot de passe, gardée en session à la connexion.
 * Fonctionne sans la colonne password_changed_at : dès que le haché change en base (changement ou
 * réinitialisation du mot de passe), l'empreinte ne correspond plus et les autres sessions sont fermées.
 * On garde un sha256 du haché, pas le haché lui-même, pour ne rien laisser d'utile dans les fichiers de session.
 */
function user_password_fingerprint(array $user): string
{
    return hash('sha256', (string) ($user['password_hash'] ?? ''));
}

/** Note l'heure de la dernière connexion (si la colonne last_login_at existe). */
function touch_last_login(int $userId): void
{
    if (!users_has_column('last_login_at')) {
        return;
    }
    $stmt = db()->prepare('UPDATE users SET last_login_at = ? WHERE id = ?');
    $stmt->execute([date('Y-m-d H:i:s'), $userId]);
}

/** Retire les données qu'on ne garde jamais en mémoire de session ni dans une vue. */
function public_user(array $user): array
{
    unset($user['password_hash'], $user['failed_logins'], $user['locked_until']);
    $user['id'] = (int) $user['id'];
    $user['is_verified'] = (bool) $user['is_verified'];
    $user['is_active'] = (bool) $user['is_active'];

    return $user;
}

/** Nom affichable : prénom, sinon partie locale de l'e-mail. */
function user_display_name(array $user): string
{
    $first = trim((string) ($user['first_name'] ?? ''));
    if ($first !== '') {
        return $first;
    }

    return strstr((string) ($user['email'] ?? ''), '@', true) ?: 'vous';
}

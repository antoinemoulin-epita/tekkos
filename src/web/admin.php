<?php

declare(strict_types=1);

/**
 * Aides de l'espace administrateur (P0-14) : pagination, recherche, comptes (SQL de A sur users seulement),
 * documents de tous les utilisateurs (fonctions de B), filtres des pages coûts et journaux (fonctions de C).
 *
 * Aucune logique de B ni de C ici. Les noms commencent par adminview_ : B et C déclareront admin_stats(),
 * admin_list_documents()… (CONTRACTS R-B-06 et C-04) et il ne faut jamais entrer en collision avec eux.
 */

require_once __DIR__ . '/../db.php';
require_once __DIR__ . '/users.php';
require_once __DIR__ . '/validation.php';
require_once __DIR__ . '/documents_view.php';

const ADMIN_PER_PAGE = 20;

/** Page la plus haute acceptée dans une URL (au-delà, page 1 : évite un OFFSET énorme). */
const ADMIN_MAX_PAGE = 10000;

const ADMIN_SEARCH_MAX = 255;

/** Actions du journal connues (CONTRACTS C-03) : liste blanche du filtre de la page des journaux. */
const ADMIN_LOG_ACTIONS = [
    'login', 'login_failed', 'logout', 'register', 'email_verified', 'password_reset_request', 'password_reset',
    'password_change', 'email_change', 'profile_update', 'document_upload', 'document_update', 'document_delete',
    'api_token_create', 'api_token_revoke', 'purchase', 'admin_user_disable', 'admin_user_enable', 'admin_user_delete',
    'admin_document_delete', 'chaos_on', 'chaos_off',
];

/** Regroupements possibles de la page des coûts (liste blanche transmise à admin_costs()). */
const ADMIN_COST_GROUPS = ['user' => 'Par utilisateur', 'model' => 'Par modèle', 'day' => 'Par jour'];

/** Charge les fichiers de C utiles à l'administration (statistiques, coûts, journaux), s'ils existent. */
function adminview_load_c(): void
{
    if (!function_exists('admin_stats') || !function_exists('admin_costs') || !function_exists('admin_logs')) {
        doc_require_optional('ai/*.php', 'stats*.php', 'costs*.php', 'log*.php');
    }
}

/** Numéro de page lu dans l'URL : entier de 1 à ADMIN_MAX_PAGE, sinon 1. */
function adminview_page(mixed $raw): int
{
    $page = parse_id($raw);

    return $page === null || $page > ADMIN_MAX_PAGE ? 1 : $page;
}

function adminview_offset(int $page, int $perPage = ADMIN_PER_PAGE): int
{
    return ($page - 1) * $perPage;
}

/** Nombre de pages pour $total lignes (au moins 1). */
function adminview_page_count(int $total, int $perPage = ADMIN_PER_PAGE): int
{
    return max(1, (int) ceil($total / $perPage));
}

/** Texte de recherche lu dans l'URL : nettoyé, 255 caractères au plus, UTF-8 valide ; sinon chaîne vide. */
function adminview_search(mixed $raw): string
{
    if (!is_string($raw)) {
        return '';
    }
    $value = trim($raw);
    if (!mb_check_encoding($value, 'UTF-8') || preg_match('/[\x00-\x1F\x7F]/', $value) === 1) {
        return '';
    }

    return mb_substr($value, 0, ADMIN_SEARCH_MAX);
}

/**
 * Motif LIKE « contient » pour un texte saisi, avec « ! » comme caractère d'échappement (clause ESCAPE '!').
 * Sans cela, « _ » et « % » tapés par l'administrateur seraient des jokers (« a_b » trouverait « axb »).
 * « ! » plutôt que la barre oblique inverse : son sens ne dépend pas du mode SQL NO_BACKSLASH_ESCAPES.
 */
function adminview_like_contains(string $text): string
{
    return '%' . str_replace(['!', '%', '_'], ['!!', '!%', '!_'], $text) . '%';
}

/** Date AAAA-MM-JJ valide lue dans l'URL, ou null (« 2026-02-30 » est refusée). */
function adminview_date(mixed $raw): ?string
{
    if (!is_string($raw) || preg_match('/^\d{4}-\d{2}-\d{2}$/', $raw) !== 1) {
        return null;
    }
    $date = DateTimeImmutable::createFromFormat('!Y-m-d', $raw);

    return $date !== false && $date->format('Y-m-d') === $raw ? $raw : null;
}

/** Valeur prise dans une liste blanche, sinon null. */
function adminview_allowed(mixed $raw, array $allowed): ?string
{
    return is_string($raw) && in_array($raw, $allowed, true) ? $raw : null;
}

/** Nom de modèle d'IA plausible (« command-r-08-2024 », « mistral/large ») ou null. */
function adminview_model(mixed $raw): ?string
{
    return is_string($raw) && preg_match('#^[A-Za-z0-9._:/-]{1,100}$#', $raw) === 1 ? $raw : null;
}

/**
 * Résultat d'une fonction de liste de C ou B, ramené à [lignes, total].
 * Accepte ['rows' => [...], 'total' => n] (proposé dans CONTRACTS C-04) ou une simple liste (total inconnu : null).
 *
 * @return array{0: list<array>, 1: ?int}
 */
function adminview_rows_total(mixed $result): array
{
    if (!is_array($result)) {
        return [[], 0];
    }
    if (array_key_exists('rows', $result) && is_array($result['rows'])) {
        $rows = array_values(array_filter($result['rows'], 'is_array'));
        $total = isset($result['total']) && is_numeric($result['total']) ? (int) $result['total'] : null;

        return [$rows, $total];
    }

    return [array_values(array_filter($result, 'is_array')), null];
}

/** Valeur affichable d'une cellule : texte, nombre au format français, « — » si absente. */
function adminview_cell(mixed $value, int $decimals = 0): string
{
    if ($value === null || $value === '') {
        return '—';
    }
    if (is_int($value) || is_float($value) || (is_string($value) && is_numeric($value) && $decimals > 0)) {
        return format_number((float) $value, $decimals);
    }

    return is_scalar($value) ? (string) $value : '—';
}

/* ---------- Comptes (SQL de A, table users seulement) ---------- */

/** Colonnes de users montrées dans l'administration (jamais le haché du mot de passe ni les jetons). */
const ADMIN_USER_COLUMNS = 'id, email, first_name, last_name, role, is_verified, is_active, created_at';

/**
 * Comptes, 20 par page, filtrés par e-mail (contient), plus récents d'abord.
 *
 * @return array{rows: list<array>, total: int}
 */
function adminview_list_users(string $search, int $page): array
{
    $where = '';
    $params = [];
    if ($search !== '') {
        $where = " WHERE email LIKE ? ESCAPE '!'";
        $params[] = adminview_like_contains(mb_strtolower($search));
    }

    $count = db()->prepare('SELECT COUNT(*) FROM users' . $where);
    $count->execute($params);
    $total = (int) $count->fetchColumn();

    $stmt = db()->prepare('SELECT ' . ADMIN_USER_COLUMNS . ' FROM users' . $where . ' ORDER BY id DESC LIMIT ? OFFSET ?');
    $position = 1;
    foreach ($params as $param) {
        $stmt->bindValue($position++, $param, PDO::PARAM_STR);
    }
    // LIMIT et OFFSET liés en entiers : avec les requêtes préparées émulées de PDO, une chaîne donnerait LIMIT '20'.
    $stmt->bindValue($position++, ADMIN_PER_PAGE, PDO::PARAM_INT);
    $stmt->bindValue($position, adminview_offset($page), PDO::PARAM_INT);
    $stmt->execute();

    return ['rows' => $stmt->fetchAll(), 'total' => $total];
}

/** Identifiant et e-mail de tous les comptes (repli de la liste des documents sans admin_list_documents()). */
function adminview_all_user_emails(): array
{
    $stmt = db()->prepare('SELECT id, email FROM users ORDER BY id');
    $stmt->execute();

    return array_column($stmt->fetchAll(), 'email', 'id');
}

/** Nombres de comptes connus de A : total, actifs, validés, administrateurs. */
function adminview_user_counts(): array
{
    $stmt = db()->prepare(
        "SELECT COUNT(*) AS users, COALESCE(SUM(is_active = 1), 0) AS active, COALESCE(SUM(is_verified = 1), 0) AS verified, COALESCE(SUM(role = 'admin'), 0) AS admins FROM users"
    );
    $stmt->execute();
    $row = $stmt->fetch() ?: [];

    return array_map('intval', $row + ['users' => 0, 'active' => 0, 'verified' => 0, 'admins' => 0]);
}

/**
 * Active ou désactive un compte. Jamais celui de l'administrateur qui agit (contrôlé aussi par la page).
 * La session du compte désactivé est fermée à sa requête suivante (current_user relit is_active).
 */
function adminview_set_active(int $targetId, bool $active, int $adminId): bool
{
    if ($targetId === $adminId) {
        return false;
    }
    $stmt = db()->prepare('UPDATE users SET is_active = ? WHERE id = ? AND id <> ?');
    $stmt->execute([$active ? 1 : 0, $targetId, $adminId]);

    return $stmt->rowCount() > 0;
}

/** Supprime la ligne users (documents, passages, jetons, requêtes IA et achats partent en cascade, schéma de B). */
function adminview_delete_user_row(int $targetId, int $adminId): bool
{
    if ($targetId === $adminId) {
        return false;
    }
    $stmt = db()->prepare('DELETE FROM users WHERE id = ? AND id <> ?');
    $stmt->execute([$targetId, $adminId]);

    return $stmt->rowCount() > 0;
}

/* ---------- Documents de tous les utilisateurs (fonctions de B) ---------- */

/** Ligne de document de B (list_documents ou admin_list_documents) prête à afficher, avec son propriétaire. */
function adminview_document_row(array $row, int $ownerId, string $ownerEmail): array
{
    $type = doc_type((string) ($row['mime_type'] ?? ''));

    return [
        'id' => (int) $row['id'],
        'title' => (string) ($row['title'] ?? ''),
        'type' => $type,
        'owner_id' => $ownerId,
        'owner_email' => $ownerEmail,
        'chunk_count' => isset($row['chunk_count']) ? (int) $row['chunk_count'] : null,
        'created_at' => (string) ($row['created_at'] ?? ''),
        'date' => format_date((string) ($row['created_at'] ?? '')),
        'date_iso' => format_iso((string) ($row['created_at'] ?? '')),
    ];
}

/**
 * Repli sans admin_list_documents() : documents de chaque compte par list_documents() de B, sans SQL sur
 * les tables de B. Coût : une requête par compte, acceptable pour un projet de quelques dizaines de comptes.
 *
 * @return list<array> plus récents d'abord
 */
function adminview_all_documents_fallback(?int $ownerFilter = null): array
{
    $documents = [];
    foreach (adminview_all_user_emails() as $ownerId => $email) {
        $ownerId = (int) $ownerId;
        if ($ownerFilter !== null && $ownerId !== $ownerFilter) {
            continue;
        }
        foreach (list_documents($ownerId) as $row) {
            $documents[] = adminview_document_row($row, $ownerId, (string) $email);
        }
    }
    usort($documents, static fn (array $a, array $b): int => [$b['created_at'], $b['id']] <=> [$a['created_at'], $a['id']]);

    return $documents;
}

/**
 * Une page de documents de tous les utilisateurs (ou d'un seul).
 * admin_list_documents() de B si elle existe (R-B-06), sinon le repli ci-dessus paginé en PHP.
 *
 * @return array{rows: list<array>, total: ?int, has_next: bool}
 */
function adminview_documents_page(?int $ownerFilter, int $page): array
{
    if (function_exists('admin_list_documents')) {
        // Une ligne de plus que la page : savoir s'il existe une page suivante sans connaître le total.
        $rows = admin_list_documents($ownerFilter, ADMIN_PER_PAGE + 1, adminview_offset($page));
        $mapped = [];
        foreach ($rows as $row) {
            $mapped[] = adminview_document_row($row, (int) ($row['user_id'] ?? 0), (string) ($row['owner_email'] ?? ''));
        }

        return ['rows' => array_slice($mapped, 0, ADMIN_PER_PAGE), 'total' => null, 'has_next' => count($mapped) > ADMIN_PER_PAGE];
    }
    $all = adminview_all_documents_fallback($ownerFilter);
    $rows = array_slice($all, adminview_offset($page), ADMIN_PER_PAGE);

    return ['rows' => $rows, 'total' => count($all), 'has_next' => adminview_offset($page) + ADMIN_PER_PAGE < count($all)];
}

/** Un document de n'importe quel utilisateur, avec son propriétaire, ou null. */
function adminview_find_document(int $docId): ?array
{
    if (function_exists('admin_list_documents')) {
        for ($offset = 0; $offset < 100000; $offset += 200) {
            $rows = admin_list_documents(null, 200, $offset);
            foreach ($rows as $row) {
                if ((int) $row['id'] === $docId) {
                    return adminview_document_row($row, (int) ($row['user_id'] ?? 0), (string) ($row['owner_email'] ?? ''));
                }
            }
            if (count($rows) < 200) {
                break;
            }
        }

        return null;
    }
    foreach (adminview_all_documents_fallback() as $doc) {
        if ($doc['id'] === $docId) {
            return $doc;
        }
    }

    return null;
}

/** Nombre total de documents (repli des statistiques sans admin_stats()). */
function adminview_document_count(): int
{
    $count = 0;
    foreach (array_keys(adminview_all_user_emails()) as $ownerId) {
        $count += count(list_documents((int) $ownerId));
    }

    return $count;
}

/**
 * Supprime un document de n'importe quel utilisateur.
 * admin_delete_document() de B si elle existe ; sinon delete_document() de B avec le propriétaire retrouvé
 * (delete_document() efface déjà le fichier stocké : rien à supprimer en plus côté A).
 */
function adminview_delete_document(array $doc): bool
{
    if (function_exists('admin_delete_document')) {
        return admin_delete_document($doc['id']);
    }

    return delete_document($doc['owner_id'], $doc['id']);
}

/* ---------- Filtres des pages coûts et journaux (transmis à C, CONTRACTS C-04) ---------- */

/**
 * Filtres communs lus dans l'URL et validés : utilisateur, période, page.
 * Une valeur invalide est ignorée (jamais transmise à C). Période inversée : bornes échangées.
 *
 * @return array{user_id: ?int, from: ?string, to: ?string, page: int, limit: int, offset: int}
 */
function adminview_common_filters(array $query): array
{
    $from = adminview_date($query['from'] ?? null);
    $to = adminview_date($query['to'] ?? null);
    if ($from !== null && $to !== null && $from > $to) {
        [$from, $to] = [$to, $from];
    }
    $page = adminview_page($query['page'] ?? null);

    return [
        'user_id' => parse_id($query['user'] ?? null),
        'from' => $from,
        'to' => $to,
        'page' => $page,
        'limit' => ADMIN_PER_PAGE,
        'offset' => adminview_offset($page),
    ];
}

/** Filtres de la page des coûts : communs, plus modèle et regroupement (liste blanche, « user » par défaut). */
function adminview_cost_filters(array $query): array
{
    return adminview_common_filters($query) + [
        'model' => adminview_model($query['model'] ?? null),
        'group' => adminview_allowed($query['group'] ?? null, array_keys(ADMIN_COST_GROUPS)) ?? 'user',
    ];
}

/** Filtres de la page des journaux : communs, plus action (liste blanche ADMIN_LOG_ACTIONS). */
function adminview_log_filters(array $query): array
{
    return adminview_common_filters($query) + [
        'action' => adminview_allowed($query['action'] ?? null, ADMIN_LOG_ACTIONS),
    ];
}

/** Paramètres d'URL à garder dans la pagination (noms courts de l'URL, sans la page). */
function adminview_filter_query(array $filters): array
{
    return array_filter([
        'user' => $filters['user_id'] ?? null,
        'from' => $filters['from'] ?? null,
        'to' => $filters['to'] ?? null,
        'model' => $filters['model'] ?? null,
        'group' => $filters['group'] ?? null,
        'action' => $filters['action'] ?? null,
    ], static fn ($v): bool => $v !== null && $v !== '');
}

/**
 * Appelle une fonction de liste de C avec ses filtres et ramène le résultat au format de la page.
 * Fonction absente : null (« bientôt disponible ») ; échec : error_log et liste vide avec erreur.
 *
 * @return array{rows: list<array>, total: ?int, has_next: bool, error: bool}|null
 */
function adminview_call_list(string $function, array $filters): ?array
{
    if (!in_array($function, ['admin_costs', 'admin_logs'], true) || !function_exists($function)) {
        return null;
    }
    $cFilters = $filters;
    unset($cFilters['page']);
    try {
        [$rows, $total] = adminview_rows_total($function($cFilters));
    } catch (Throwable $error) {
        error_log('[tekkos] ' . $function . ' : ' . $error->getMessage());

        return ['rows' => [], 'total' => null, 'has_next' => false, 'error' => true];
    }
    $hasNext = $total !== null ? $filters['offset'] + count($rows) < $total : count($rows) >= $filters['limit'];

    return ['rows' => array_slice($rows, 0, $filters['limit']), 'total' => $total, 'has_next' => $hasNext, 'error' => false];
}

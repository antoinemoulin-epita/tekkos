<?php

declare(strict_types=1);

/**
 * fx-lab : banc d'essai des séquences et du monde 3D (THE_PLAN §4.5), réservé au développement local.
 *
 * GET /fx-lab.php?play=m05&seed=1&quality=haute&data=demo&t=2.4&freeze=1&debug=1
 * Répond 404 si APP_ENV n'est pas « local ». Les paramètres sont validés en liste blanche, puis transmis
 * au JavaScript (front/src/lab/fx-lab.js) par json_script, jamais collés dans du code.
 */

require_once __DIR__ . '/../src/web/bootstrap.php';

if (!app_is_local()) {
    abort(404);
}

/** Valeur de $_GET[$key] si elle correspond au motif, sinon null. */
function lab_param(string $key, string $pattern): ?string
{
    $value = $_GET[$key] ?? null;

    return is_string($value) && preg_match($pattern, $value) === 1 ? $value : null;
}

$t = lab_param('t', '/^\d{1,2}(\.\d{1,3})?$/');
$seed = lab_param('seed', '/^\d{1,6}$/');

$params = [
    'play' => lab_param('play', '/^(m(0[1-9]|10)|monde|prisme|galaxie)$/'),
    'seed' => $seed === null ? 1 : (int) $seed,
    'quality' => lab_param('quality', '/^(ultra|haute|basse|repli)$/'),
    'data' => lab_param('data', '/^(demo|empty|demo20k)$/') ?? 'demo',
    't' => $t === null ? null : (float) $t,
    'freeze' => lab_param('freeze', '/^1$/') !== null,
    'debug' => lab_param('debug', '/^1$/') !== null,
    'preset' => lab_param('preset', '/^[a-z0-9-]{1,32}$/'),
];

render('pages/fx-lab', [
    'title' => 'Laboratoire d\'effets',
    'page' => 'fx-lab',
    'stage' => 'center',
    'viewer' => current_user(),
    'params' => $params,
]);

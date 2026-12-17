<?php
/**
 * Formulaire de filtres (GET) des pages Coûts IA et Journaux. Les valeurs sont revalidées côté serveur.
 *
 * @var string $path chemin de la page
 * @var string $kind costs | logs
 * @var array $filters filtres validés (adminview_cost_filters ou adminview_log_filters)
 * @var array<int, string> $userOptions id => e-mail
 */

$select = 'select w-full min-h-11';
?>
<form method="get" action="<?= e($path) ?>" class="grid gap-4 rounded-lg border border-line p-4 sm:grid-cols-2 lg:grid-cols-4" aria-label="Filtres">
    <div class="field">
        <label for="filter-user" class="label">Utilisateur</label>
        <select id="filter-user" name="user" class="<?= e($select) ?>">
            <option value="">Tous</option>
            <?php foreach ($userOptions as $id => $email) : ?>
                <option value="<?= e($id) ?>"<?= (int) $id === $filters['user_id'] ? ' selected' : '' ?>><?= e($email) ?></option>
            <?php endforeach; ?>
        </select>
    </div>
    <?php if ($kind === 'costs') : ?>
        <div class="field">
            <label for="filter-model" class="label">Modèle</label>
            <input type="text" id="filter-model" name="model" class="input" maxlength="100" value="<?= e($filters['model'] ?? '') ?>" autocomplete="off">
        </div>
        <div class="field">
            <label for="filter-group" class="label">Regrouper</label>
            <select id="filter-group" name="group" class="<?= e($select) ?>">
                <?php foreach (ADMIN_COST_GROUPS as $value => $label) : ?>
                    <option value="<?= e($value) ?>"<?= $value === $filters['group'] ? ' selected' : '' ?>><?= e($label) ?></option>
                <?php endforeach; ?>
            </select>
        </div>
    <?php else : ?>
        <div class="field">
            <label for="filter-action" class="label">Action</label>
            <select id="filter-action" name="action" class="<?= e($select) ?>">
                <option value="">Toutes</option>
                <?php foreach (ADMIN_LOG_ACTIONS as $action) : ?>
                    <option value="<?= e($action) ?>"<?= $action === $filters['action'] ? ' selected' : '' ?>><?= e($action) ?></option>
                <?php endforeach; ?>
            </select>
        </div>
    <?php endif; ?>
    <div class="field">
        <label for="filter-from" class="label">Du</label>
        <input type="date" id="filter-from" name="from" class="input" value="<?= e($filters['from'] ?? '') ?>">
    </div>
    <div class="field">
        <label for="filter-to" class="label">Au</label>
        <input type="date" id="filter-to" name="to" class="input" value="<?= e($filters['to'] ?? '') ?>">
    </div>
    <div class="flex items-end gap-2 <?= $kind === 'costs' ? 'sm:col-span-1 lg:col-span-3' : 'sm:col-span-2 lg:col-span-4' ?>">
        <button type="submit" class="btn min-h-11">Filtrer</button>
        <a href="<?= e($path) ?>" class="btn min-h-11" data-variant="outline">Réinitialiser</a>
    </div>
</form>

<?php
/**
 * Champ de formulaire accessible : label lié, aide et erreur reliées par aria-describedby,
 * aria-invalid quand le champ est en erreur. Les mots de passe ne sont jamais réaffichés.
 *
 * @var string $name nom du champ (sert aussi d'identifiant si $id est absent)
 * @var string $label
 * @var string|null $id
 * @var string|null $type text, email, password…
 * @var string|null $value valeur réaffichée (ignorée pour un mot de passe)
 * @var string|null $error message d'erreur du champ
 * @var string|null $hint aide affichée sous le champ
 * @var string|null $autocomplete
 * @var string|null $inputmode
 * @var int|null $maxlength
 * @var int|null $minlength
 * @var bool|null $required
 */

$id ??= $name;
$type ??= 'text';
$value = $type === 'password' ? '' : (string) ($value ?? '');
$error ??= null;
$hint ??= null;
$required ??= true;
$describedBy = [];
if ($hint !== null) {
    $describedBy[] = $id . '-hint';
}
if ($error !== null) {
    $describedBy[] = $id . '-error';
}
?>
<div class="field"<?= $error !== null ? ' data-invalid="true"' : '' ?>>
    <label for="<?= e($id) ?>" class="label"><?= e($label) ?></label>
    <input type="<?= e($type) ?>" id="<?= e($id) ?>" name="<?= e($name) ?>" class="input"
        <?= $value !== '' ? 'value="' . e($value) . '"' : '' ?>
        <?= $required ? 'required' : '' ?>
        <?= isset($maxlength) ? 'maxlength="' . e($maxlength) . '"' : '' ?>
        <?= isset($minlength) ? 'minlength="' . e($minlength) . '"' : '' ?>
        <?= isset($autocomplete) ? 'autocomplete="' . e($autocomplete) . '"' : '' ?>
        <?= isset($inputmode) ? 'inputmode="' . e($inputmode) . '"' : '' ?>
        <?= $describedBy !== [] ? 'aria-describedby="' . e(implode(' ', $describedBy)) . '"' : '' ?>
        <?= $error !== null ? 'aria-invalid="true"' : '' ?>>
    <?php if ($hint !== null) : ?>
        <p id="<?= e($id) ?>-hint" class="text-sm text-dim"><?= e($hint) ?></p>
    <?php endif; ?>
    <?php if ($error !== null) : ?>
        <p id="<?= e($id) ?>-error" class="text-sm text-alert"><?= e($error) ?></p>
    <?php endif; ?>
</div>

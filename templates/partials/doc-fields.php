<?php
/**
 * Champs titre et description d'un document (dépôt et modification).
 * Chaque erreur est liée à son champ (aria-describedby, aria-invalid).
 *
 * @var array{title: string, description: string} $old valeurs à réafficher
 * @var array<string, string> $fieldErrors erreurs par champ
 * @var string $idPrefix préfixe des id (deux formulaires ne partagent jamais un id)
 * @var bool $titleRequired titre obligatoire (modification) ou facultatif (dépôt)
 */

$titleId = $idPrefix . 'title';
$descriptionId = $idPrefix . 'description';
$titleError = $fieldErrors['title'] ?? null;
$descriptionError = $fieldErrors['description'] ?? null;
?>
<div class="field"<?= $titleError !== null ? ' data-invalid="true"' : '' ?>>
    <label for="<?= e($titleId) ?>" class="label">Titre<?= $titleRequired ? '' : ' (facultatif)' ?></label>
    <input type="text" id="<?= e($titleId) ?>" name="title" class="input" maxlength="<?= e(DOC_TITLE_MAX) ?>"
        value="<?= e($old['title']) ?>"<?= $titleRequired ? ' required' : '' ?><?= $titleError !== null ? ' aria-invalid="true" aria-describedby="' . e($titleId) . '-error"' : '' ?>>
    <?php if ($titleError !== null) : ?>
        <p id="<?= e($titleId) ?>-error" class="text-sm"><?= e($titleError) ?></p>
    <?php endif; ?>
</div>
<div class="field"<?= $descriptionError !== null ? ' data-invalid="true"' : '' ?>>
    <label for="<?= e($descriptionId) ?>" class="label">Description (facultative)</label>
    <textarea id="<?= e($descriptionId) ?>" name="description" class="textarea" rows="3" maxlength="<?= e(DOC_DESCRIPTION_MAX) ?>"
        <?= $descriptionError !== null ? ' aria-invalid="true" aria-describedby="' . e($descriptionId) . '-error"' : '' ?>><?= e($old['description']) ?></textarea>
    <?php if ($descriptionError !== null) : ?>
        <p id="<?= e($descriptionId) ?>-error" class="text-sm"><?= e($descriptionError) ?></p>
    <?php endif; ?>
</div>

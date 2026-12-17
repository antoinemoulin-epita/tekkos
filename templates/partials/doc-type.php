<?php
/**
 * Pastille du type d'un document : icône, étiquette et couleur du type.
 * La couleur ne porte jamais seule l'information : l'étiquette (PDF, DOCX, TXT) est toujours écrite.
 * Les classes sont écrites en entier pour que Tailwind les trouve.
 *
 * @var string|null $type pdf, docx, txt ou null (type inconnu)
 */

$type ??= null;
$styles = [
    'pdf' => 'border-pdf/40 text-pdf',
    'docx' => 'border-docx/40 text-docx',
    'txt' => 'border-txt/40 text-txt',
];
$class = $styles[$type] ?? 'border-line text-dim';
?>
<span class="badge gap-1.5 rounded-md border bg-surface-2 px-2 py-0.5 font-mono text-xs <?= e($class) ?>">
    <?php if ($type === 'pdf') : ?>
        <svg aria-hidden="true" focusable="false" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 13h2.5a1.5 1.5 0 0 1 0 3H8v-3zm0 3v3"/></svg>
    <?php elseif ($type === 'docx') : ?>
        <svg aria-hidden="true" focusable="false" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="m8 12 1.5 6 2.5-4 2.5 4 1.5-6"/></svg>
    <?php elseif ($type === 'txt') : ?>
        <svg aria-hidden="true" focusable="false" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 13h8M8 17h6"/></svg>
    <?php else : ?>
        <svg aria-hidden="true" focusable="false" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></svg>
    <?php endif; ?>
    <?= e(doc_type_label($type)) ?>
</span>

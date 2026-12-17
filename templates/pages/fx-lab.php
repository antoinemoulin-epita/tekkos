<?php
/**
 * Page du fx-lab (développement local seulement) : un titre discret, la légende des données d'exemple
 * et les paramètres transmis au JavaScript. Le monde 3D occupe le fond de l'écran.
 *
 * @var array $params
 */
?>
<section class="pointer-events-none select-none">
    <h1 class="font-display text-2xl text-ink">Laboratoire d'effets</h1>
    <p class="mt-1 text-sm text-dim">Données d'exemple, inventées pour les essais : aucune ne vient d'un compte réel.</p>
    <p data-lab-status class="mt-1 text-sm text-dim"></p>
</section>
<?= json_script('fx-lab-params', $params) ?>

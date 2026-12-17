<?php
/**
 * Illustrations de repli du récit de l'accueil (P3-IMG-01) : un SVG fixe par chapitre.
 *
 * Décoratives (aria-hidden) : le texte du chapitre porte toute l'information. Couleurs de la palette du Prisme
 * (THE_PLAN §3.2) par attributs fill et stroke, jamais d'attribut style (CSP). Les proportions du chapitre 2
 * (chevauchement) et le nombre d'étoiles allumées du chapitre 4 (K) suivent la configuration réelle.
 * data-fallback : la séquence m02 masque l'image quand le monde 3D est actif ; data-part nomme les éléments
 * qu'elle peut animer en mode sans 3D.
 *
 * @var int $chapter 1 à 5
 * @var array{chunk_size: int, chunk_overlap: int, embed_dim: int, top_k: int, max_distance: float, max_upload: int} $facts
 */

$c = [
    'surface' => '#0C0F16',
    'surface2' => '#131826',
    'line' => '#1F2636',
    'ink' => '#E9EDF5',
    'dim' => '#8D96A8',
    'answer' => '#FFF3DD',
    'pdf' => '#FFB547',
    'docx' => '#9C7BFF',
    'txt' => '#3FE0CF',
    'cold' => '#6FA8FF',
];
$mono = 'JetBrains Mono Variable, ui-monospace, monospace';
$names = [1 => 'documents', 2 => 'passages', 3 => 'etoiles', 4 => 'sonde', 5 => 'reponse'];
$name = $names[$chapter] ?? 'documents';

// Ciel de fond commun : quelques étoiles pâles, toujours aux mêmes places.
$sky = [[28, 40], [96, 22], [178, 48], [262, 18], [338, 36], [452, 30], [440, 96], [20, 150], [466, 190],
    [30, 300], [120, 336], [214, 322], [318, 342], [404, 318], [458, 268]];

/** Coordonnées d'un point à la distance $r et à l'angle $deg (degrés, sens trigonométrique, y vers le haut). */
$polar = static fn (float $cx, float $cy, float $r, float $deg): array => [
    round($cx + $r * cos(deg2rad($deg)), 1),
    round($cy - $r * sin(deg2rad($deg)), 1),
];

/** Feuille avec coin replié (96 × 124), lignes de texte et étiquette du type. */
$sheet = static function (string $color, string $label) use ($c, $mono): string {
    $lines = '';
    foreach ([46, 60, 74, 88, 102] as $i => $y) {
        $end = $i === 4 ? 56 : 82;
        $lines .= '<line x1="14" y1="' . $y . '" x2="' . $end . '" y2="' . $y . '" stroke="' . $c['dim'] . '" stroke-opacity="0.45" stroke-width="3" stroke-linecap="round"/>';
    }

    return '<path d="M0 0H70L96 26V124H0Z" fill="' . $c['surface2'] . '" stroke="' . $color . '" stroke-width="2" stroke-linejoin="round"/>'
        . '<path d="M70 0V26H96" fill="none" stroke="' . $color . '" stroke-width="2" stroke-linejoin="round"/>'
        . '<text x="14" y="30" fill="' . $color . '" font-family="' . $mono . '" font-size="13" font-weight="600">' . e($label) . '</text>'
        . $lines;
};

/** Prisme de verre en perspective : face avant, face arrière décalée, arêtes. */
$prism = static function (float $x, float $y, float $size) use ($c): string {
    $h = $size * 1.15;
    $front = [[$x, $y], [$x + $size / 2, $y + $h], [$x - $size / 2, $y + $h]];
    $dx = $size * 0.28;
    $dy = -$size * 0.18;
    $back = array_map(static fn (array $p): array => [$p[0] + $dx, $p[1] + $dy], $front);
    $pts = static fn (array $tri): string => implode(' ', array_map(static fn (array $p): string => round($p[0], 1) . ',' . round($p[1], 1), $tri));
    $edges = '';
    foreach ($front as $i => $p) {
        $edges .= '<line x1="' . round($p[0], 1) . '" y1="' . round($p[1], 1) . '" x2="' . round($back[$i][0], 1) . '" y2="' . round($back[$i][1], 1) . '"/>';
    }

    return '<g data-part="prism" stroke="' . $c['answer'] . '" stroke-linejoin="round">'
        . '<polygon points="' . $pts($back) . '" fill="' . $c['answer'] . '" fill-opacity="0.03" stroke-opacity="0.35" stroke-width="1.5"/>'
        . '<g stroke-opacity="0.35" stroke-width="1.5">' . $edges . '</g>'
        . '<polygon points="' . $pts($front) . '" fill="' . $c['answer'] . '" fill-opacity="0.07" stroke-opacity="0.85" stroke-width="2"/>'
        . '</g>';
};
?>
<svg data-fallback data-illustration="<?= e($name) ?>" viewBox="0 0 480 360" class="h-auto w-full" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">
    <rect x="0.5" y="0.5" width="479" height="359" rx="16" fill="<?= e($c['surface']) ?>" stroke="<?= e($c['line']) ?>"/>
    <g fill="<?= e($c['dim']) ?>" fill-opacity="0.35">
        <?php foreach ($sky as [$x, $y]) : ?>
            <circle cx="<?= e($x) ?>" cy="<?= e($y) ?>" r="1.2"/>
        <?php endforeach; ?>
    </g>

<?php if ($chapter === 1) : ?>
    <?php /* Trois feuilles typées glissent vers le prisme. */ ?>
    <g stroke="<?= e($c['answer']) ?>" stroke-opacity="0.25" stroke-width="1.5" stroke-dasharray="2 6" stroke-linecap="round" fill="none">
        <path d="M110 250 C200 250 260 220 318 200"/>
        <path d="M180 200 C240 196 280 190 318 188"/>
        <path d="M250 150 C280 160 300 170 318 176"/>
    </g>
    <g data-part="sheet-txt" transform="translate(36 168) rotate(-9)"><?= $sheet($c['txt'], 'TXT') ?></g>
    <g data-part="sheet-docx" transform="translate(112 118) rotate(-2)"><?= $sheet($c['docx'], 'DOCX') ?></g>
    <g data-part="sheet-pdf" transform="translate(190 70) rotate(6)"><?= $sheet($c['pdf'], 'PDF') ?></g>
    <?= $prism(372, 104, 104) ?>
    <g data-part="rays" stroke-width="2" stroke-linecap="round">
        <line x1="420" y1="196" x2="466" y2="176" stroke="<?= e($c['pdf']) ?>"/>
        <line x1="422" y1="204" x2="468" y2="200" stroke="<?= e($c['docx']) ?>"/>
        <line x1="420" y1="212" x2="464" y2="226" stroke="<?= e($c['txt']) ?>"/>
    </g>

<?php elseif ($chapter === 2) : ?>
    <?php
    // Trois passages sur une largeur de 400 : 3 W - 2 chevauchements = 400, chevauchement = W × overlap / size.
    $ratio = $facts['chunk_size'] > 0 ? max(0.0, min(0.45, $facts['chunk_overlap'] / $facts['chunk_size'])) : 0.15;
    $w = 400 / (3 - 2 * $ratio);
    $ov = $w * $ratio;
    $starts = [40, 40 + $w - $ov, 40 + 2 * ($w - $ov)];
    ?>
    <?php /* Une feuille fendue en bandes, puis les bandes (passages) qui s'en détachent. */ ?>
    <g data-part="sheet" transform="translate(40 34)">
        <path d="M0 0H84L112 28V164H0Z" fill="<?= e($c['surface2']) ?>" stroke="<?= e($c['pdf']) ?>" stroke-width="2" stroke-linejoin="round"/>
        <path d="M84 0V28H112" fill="none" stroke="<?= e($c['pdf']) ?>" stroke-width="2" stroke-linejoin="round"/>
        <g stroke="<?= e($c['pdf']) ?>" stroke-width="1.5" stroke-dasharray="5 4">
            <line x1="-6" y1="48" x2="118" y2="48"/>
            <line x1="-6" y1="88" x2="118" y2="88"/>
            <line x1="-6" y1="128" x2="118" y2="128"/>
        </g>
        <g stroke="<?= e($c['dim']) ?>" stroke-opacity="0.45" stroke-width="3" stroke-linecap="round">
            <line x1="14" y1="20" x2="70" y2="20"/><line x1="14" y1="34" x2="96" y2="34"/>
            <line x1="14" y1="62" x2="96" y2="62"/><line x1="14" y1="76" x2="80" y2="76"/>
            <line x1="14" y1="102" x2="96" y2="102"/><line x1="14" y1="116" x2="88" y2="116"/>
            <line x1="14" y1="142" x2="96" y2="142"/><line x1="14" y1="154" x2="60" y2="154"/>
        </g>
    </g>
    <g fill="none" stroke="<?= e($c['dim']) ?>" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M172 112l10 10-10 10M186 112l10 10-10 10"/>
    </g>
    <g data-part="bands">
        <?php foreach ([0, 1, 2, 3] as $i) : ?>
            <?php $bx = 214 + $i * 14; $by = 38 + $i * 40; ?>
            <g data-part="band">
                <rect x="<?= e($bx) ?>" y="<?= e($by) ?>" width="212" height="30" rx="5" fill="<?= e($c['pdf']) ?>" fill-opacity="0.1" stroke="<?= e($c['pdf']) ?>" stroke-width="1.5"/>
                <line x1="<?= e($bx + 12) ?>" y1="<?= e($by + 11) ?>" x2="<?= e($bx + 190) ?>" y2="<?= e($by + 11) ?>" stroke="<?= e($c['dim']) ?>" stroke-opacity="0.5" stroke-width="3" stroke-linecap="round"/>
                <line x1="<?= e($bx + 12) ?>" y1="<?= e($by + 20) ?>" x2="<?= e($bx + 130) ?>" y2="<?= e($by + 20) ?>" stroke="<?= e($c['dim']) ?>" stroke-opacity="0.5" stroke-width="3" stroke-linecap="round"/>
            </g>
        <?php endforeach; ?>
    </g>
    <?php /* Frise du texte : trois passages et les deux zones de chevauchement, à l'échelle de la configuration. */ ?>
    <g data-part="overlap">
        <?php foreach ([1, 2] as $j) : ?>
            <rect x="<?= e(round($starts[$j], 1)) ?>" y="246" width="<?= e(round($ov, 1)) ?>" height="56" fill="<?= e($c['pdf']) ?>" fill-opacity="0.22"/>
        <?php endforeach; ?>
        <?php foreach ($starts as $j => $x) : ?>
            <rect x="<?= e(round($x, 1)) ?>" y="<?= $j === 1 ? '278' : '252' ?>" width="<?= e(round($w, 1)) ?>" height="18" rx="4" fill="<?= e($c['surface2']) ?>" fill-opacity="0.6" stroke="<?= e($c['pdf']) ?>" stroke-width="1.5"/>
        <?php endforeach; ?>
        <line x1="40" y1="318" x2="440" y2="318" stroke="<?= e($c['line']) ?>" stroke-width="2"/>
        <g fill="<?= e($c['dim']) ?>" font-family="<?= e($mono) ?>" font-size="12" text-anchor="middle">
            <text x="<?= e(round(40 + $w / 2, 1)) ?>" y="240"><?= e(format_number($facts['chunk_size'])) ?></text>
            <text x="<?= e(round($starts[1] + $ov / 2, 1)) ?>" y="338" fill="<?= e($c['pdf']) ?>"><?= e(format_number($facts['chunk_overlap'])) ?></text>
            <text x="<?= e(round($starts[2] + $ov / 2, 1)) ?>" y="338" fill="<?= e($c['pdf']) ?>"><?= e(format_number($facts['chunk_overlap'])) ?></text>
        </g>
    </g>

<?php elseif ($chapter === 3) : ?>
    <?php
    // Trois constellations (une par document), étoiles reliées dans l'ordre du texte.
    $constellations = [
        'pdf' => [[70, 96], [112, 70], [158, 92], [150, 138], [104, 150]],
        'docx' => [[292, 62], [338, 88], [384, 66], [424, 112], [376, 142]],
        'txt' => [[60, 260], [110, 228], [156, 266], [204, 244], [236, 300]],
    ];
    $highlight = [110, 228];
    ?>
    <?php foreach ($constellations as $type => $stars) : ?>
        <g data-part="constellation-<?= e($type) ?>">
            <polyline points="<?= e(implode(' ', array_map(static fn (array $p): string => $p[0] . ',' . $p[1], $stars))) ?>" fill="none" stroke="<?= e($c[$type]) ?>" stroke-opacity="0.4" stroke-width="1.5"/>
            <?php foreach ($stars as [$x, $y]) : ?>
                <circle cx="<?= e($x) ?>" cy="<?= e($y) ?>" r="10" fill="<?= e($c[$type]) ?>" fill-opacity="0.12"/>
                <circle cx="<?= e($x) ?>" cy="<?= e($y) ?>" r="4" fill="<?= e($c[$type]) ?>"/>
            <?php endforeach; ?>
        </g>
    <?php endforeach; ?>
    <g data-part="vector">
        <circle cx="<?= e($highlight[0]) ?>" cy="<?= e($highlight[1]) ?>" r="15" fill="none" stroke="<?= e($c['answer']) ?>" stroke-width="1.5"/>
        <path d="M124 222 L 262 190" fill="none" stroke="<?= e($c['answer']) ?>" stroke-opacity="0.6" stroke-width="1.5" stroke-dasharray="3 4"/>
        <rect x="262" y="166" width="190" height="62" rx="8" fill="<?= e($c['surface2']) ?>" stroke="<?= e($c['line']) ?>" stroke-width="1.5"/>
        <text x="276" y="192" fill="<?= e($c['answer']) ?>" font-family="<?= e($mono) ?>" font-size="12">[0,02 −0,11 0,09 …]</text>
        <text x="276" y="214" fill="<?= e($c['dim']) ?>" font-family="<?= e($mono) ?>" font-size="12"><?= e(format_number($facts['embed_dim'])) ?> nombres</text>
    </g>

<?php elseif ($chapter === 4) : ?>
    <?php
    // Sonde au centre, anneaux de distance, anneau du seuil ; les K étoiles les plus proches s'allument.
    [$cx, $cy] = [220, 184];
    $threshold = 112;
    $points = [ // rayon, angle, type ; triés du plus proche au plus lointain
        [30, 40, 'pdf'], [42, 200, 'txt'], [55, 300, 'docx'], [63, 120, 'pdf'], [72, 250, 'txt'],
        [85, 20, 'docx'], [98, 160, 'pdf'], [122, 330, 'txt'], [128, 95, 'docx'], [140, 210, 'pdf'],
        [150, 282, 'txt'], [158, 12, 'pdf'], [164, 140, 'docx'], [174, 190, 'txt'], [182, 352, 'docx'], [168, 62, 'pdf'],
    ];
    $lit = min(count($points), max(1, $facts['top_k']));
    [$lx, $ly] = $polar($cx, $cy, $threshold, -38);
    ?>
    <g data-part="rings" fill="none" stroke="<?= e($c['line']) ?>" stroke-width="1.5">
        <circle cx="<?= e($cx) ?>" cy="<?= e($cy) ?>" r="50"/>
        <circle cx="<?= e($cx) ?>" cy="<?= e($cy) ?>" r="156"/>
    </g>
    <circle data-part="threshold" cx="<?= e($cx) ?>" cy="<?= e($cy) ?>" r="<?= e($threshold) ?>" fill="none" stroke="<?= e($c['cold']) ?>" stroke-width="1.5" stroke-dasharray="6 5"/>
    <text x="<?= e($lx + 8) ?>" y="<?= e($ly + 14) ?>" fill="<?= e($c['cold']) ?>" font-family="<?= e($mono) ?>" font-size="12">seuil <?= e(format_distance($facts['max_distance'])) ?></text>
    <g data-part="threads" stroke="<?= e($c['answer']) ?>" stroke-opacity="0.45" stroke-width="1.2">
        <?php foreach (array_slice($points, 0, $lit) as [$r, $a]) : ?>
            <?php [$x, $y] = $polar($cx, $cy, $r, $a); ?>
            <line x1="<?= e($cx) ?>" y1="<?= e($cy) ?>" x2="<?= e($x) ?>" y2="<?= e($y) ?>"/>
        <?php endforeach; ?>
    </g>
    <g data-part="stars">
        <?php foreach ($points as $i => [$r, $a, $type]) : ?>
            <?php [$x, $y] = $polar($cx, $cy, $r, $a); ?>
            <?php if ($i < $lit) : ?>
                <circle cx="<?= e($x) ?>" cy="<?= e($y) ?>" r="10" fill="<?= e($c[$type]) ?>" fill-opacity="0.2"/>
                <circle data-part="lit" cx="<?= e($x) ?>" cy="<?= e($y) ?>" r="4.5" fill="<?= e($c[$type]) ?>"/>
            <?php else : ?>
                <circle cx="<?= e($x) ?>" cy="<?= e($y) ?>" r="3" fill="<?= e($c[$type]) ?>" fill-opacity="0.35"/>
            <?php endif; ?>
        <?php endforeach; ?>
    </g>
    <g data-part="probe">
        <circle cx="<?= e($cx) ?>" cy="<?= e($cy) ?>" r="26" fill="<?= e($c['answer']) ?>" fill-opacity="0.08"/>
        <circle cx="<?= e($cx) ?>" cy="<?= e($cy) ?>" r="14" fill="none" stroke="<?= e($c['answer']) ?>" stroke-opacity="0.6" stroke-width="1.5"/>
        <circle cx="<?= e($cx) ?>" cy="<?= e($cy) ?>" r="6" fill="<?= e($c['answer']) ?>"/>
    </g>
    <text x="456" y="40" text-anchor="end" fill="<?= e($c['answer']) ?>" font-family="<?= e($mono) ?>" font-size="14">K = <?= e(format_number($facts['top_k'])) ?></text>

<?php else : ?>
    <?php /* Seuls les passages retenus partent vers le prisme ; la réponse cite [1] et [2]. */ ?>
    <g data-part="unused" fill="<?= e($c['dim']) ?>" fill-opacity="0.4">
        <circle cx="44" cy="62" r="3"/><circle cx="120" cy="150" r="3"/><circle cx="36" cy="196" r="3"/>
        <circle cx="128" cy="300" r="3"/><circle cx="58" cy="318" r="3"/>
    </g>
    <g data-part="threads" fill="none" stroke-width="2" stroke-linecap="round">
        <path d="M76 104 C140 104 168 150 200 182" stroke="<?= e($c['pdf']) ?>" stroke-opacity="0.8"/>
        <path d="M76 254 C140 254 168 214 200 196" stroke="<?= e($c['txt']) ?>" stroke-opacity="0.8"/>
    </g>
    <g data-part="sources" font-family="<?= e($mono) ?>" font-size="12">
        <circle cx="70" cy="104" r="12" fill="<?= e($c['pdf']) ?>" fill-opacity="0.2"/>
        <circle cx="70" cy="104" r="5" fill="<?= e($c['pdf']) ?>"/>
        <text x="70" y="84" text-anchor="middle" fill="<?= e($c['pdf']) ?>">[1]</text>
        <circle cx="70" cy="254" r="12" fill="<?= e($c['txt']) ?>" fill-opacity="0.2"/>
        <circle cx="70" cy="254" r="5" fill="<?= e($c['txt']) ?>"/>
        <text x="70" y="284" text-anchor="middle" fill="<?= e($c['txt']) ?>">[2]</text>
    </g>
    <?= $prism(222, 142, 74) ?>
    <line data-part="beam" x1="266" y1="198" x2="300" y2="198" stroke="<?= e($c['answer']) ?>" stroke-width="3" stroke-linecap="round"/>
    <g data-part="answer">
        <rect x="300" y="112" width="156" height="172" rx="10" fill="<?= e($c['surface2']) ?>" stroke="<?= e($c['answer']) ?>" stroke-opacity="0.6" stroke-width="1.5"/>
        <g stroke="<?= e($c['answer']) ?>" stroke-opacity="0.55" stroke-width="4" stroke-linecap="round">
            <line x1="318" y1="140" x2="436" y2="140"/>
            <line x1="318" y1="160" x2="400" y2="160"/>
            <line x1="318" y1="200" x2="436" y2="200"/>
            <line x1="318" y1="220" x2="380" y2="220"/>
            <line x1="318" y1="260" x2="410" y2="260"/>
        </g>
        <g font-family="<?= e($mono) ?>" font-size="11" text-anchor="middle">
            <rect x="406" y="151" width="30" height="18" rx="4" fill="<?= e($c['pdf']) ?>" fill-opacity="0.15" stroke="<?= e($c['pdf']) ?>"/>
            <text x="421" y="164" fill="<?= e($c['pdf']) ?>">[1]</text>
            <rect x="386" y="211" width="30" height="18" rx="4" fill="<?= e($c['txt']) ?>" fill-opacity="0.15" stroke="<?= e($c['txt']) ?>"/>
            <text x="401" y="224" fill="<?= e($c['txt']) ?>">[2]</text>
        </g>
    </g>
<?php endif; ?>
</svg>

/**
 * M10 : la finale (palier 4). THE_PLAN §6 M10.
 *
 * Étiquettes : envol, logo, retour, repos.
 * 1. envol : les étoiles (puis la poussière) migrent vers les points tirés sur le logo TEKKOS
 *    (LogoStars.getTargets, 8 000 au plus), face à la caméra courante ; les noms des documents s'effacent ;
 * 2. logo : arrivée, le logo tient 2 s ;
 * 3. retour : chaque étoile revient exactement à sa place (Galaxy.morph de 1 à 0) ;
 * 4. repos : cibles oubliées, noms et orbite de la carte rendus.
 *
 * Déclencheur : bouton « Finale » de la page carte (tekkos:finale), rejouable : une finale relancée
 * repart de l'état courant (pas de saut). Pendant la finale, l'orbite est suspendue (le logo est posé
 * face à la caméra) ; Échap, une navigation ou une nouvelle finale ramènent un état stable.
 * Le logo est placé au-dessus du centre (offsetY 0,2) : les étoiles additives n'écrivent pas la
 * profondeur, le prisme ne doit pas passer devant les lettres. Sur la carte en grand écran, la liste
 * occupe la droite : le logo se pose à gauche, à mi-hauteur, hors du prisme et du panneau.
 * Immersion (cameraRig.immersion) : la caméra se rapproche pendant l'envol et revient pendant le retour ;
 * les points du logo sont calculés pour la caméra rapprochée (taille et place à l'arrivée inchangées).
 * Mouvement réduit : pas de migration ni d'immersion ; la galaxie s'efface (0,2 s), le logo apparaît en
 * fondu, tient 2 s, puis la galaxie revient en fondu. Mobile : logo plus large (fill 0,86), migration plus
 * courte.
 */
import { Vector3 } from 'three';
import { gsap } from './gsap.js';
import { immerseTween } from './helpers.js';
import { m10Timings } from './timing.js';

export const meta = Object.freeze({
  id: 'm10',
  titre: 'Finale',
  palier: 4,
  labels: ['envol', 'logo', 'retour', 'repos'],
  station: 'map',
  fixtures: [],
});

/** Plafond de points du logo (THE_PLAN §6 M10). */
const MAX_POINTS = 8000;
/** Distance du logo devant la caméra et part de la largeur visible qu'il occupe. */
const LOGO_DISTANCE = 14;
const LOGO_FILL = { desktop: 0.62, mobile: 0.86, beside: 0.42 };
const LOGO_OFFSET_Y = 0.2;
/** Carte sur grand écran (panneau de la liste à droite) : logo à gauche, à mi-hauteur. */
const SIDE_PANEL_MIN_WIDTH = 1024;
const LOGO_OFFSET_Y_BESIDE = -0.02;
/** Décalage horizontal du logo (part de la largeur visible). */
const LOGO_SHIFT_X = 0.25;

const _right = new Vector3();

/**
 * Largeur visible à une distance de la caméra (zoom compris, comme LogoStars.getTargets).
 * @param {import('three').PerspectiveCamera} camera
 * @param {number} distance
 */
function visibleWidth(camera, distance) {
  return (2 * distance * Math.tan((camera.fov * Math.PI) / 360) * camera.aspect) / (camera.zoom || 1);
}

/**
 * Décale des points (x, y, z du monde) le long de l'axe droit de la caméra.
 * @param {Float32Array} points
 * @param {import('three').PerspectiveCamera} camera
 * @param {number} amount unités du monde (négatif : vers la gauche)
 */
function shiftSideways(points, camera, amount) {
  camera.updateMatrixWorld();
  _right.setFromMatrixColumn(camera.matrixWorld, 0).normalize().multiplyScalar(amount);
  for (let k = 0; k < points.length; k += 3) {
    points[k] += _right.x;
    points[k + 1] += _right.y;
    points[k + 2] += _right.z;
  }
}

/**
 * Police et masque du logo prêts avant la timeline (le premier calcul prend quelques dizaines de ms).
 * @param {import('./director.js').SequenceContext} ctx
 */
export async function prepare(ctx) {
  await ctx.world.prepare(['logoStars']);
}

/**
 * @param {import('./director.js').SequenceContext} ctx data : {}
 * @returns {gsap.core.Timeline}
 */
export function build(ctx) {
  const { world, variant } = ctx;
  const { galaxy } = world;
  const T = m10Timings(variant);
  const L = T.labels;
  const d = T.durations;
  const tl = gsap.timeline({ paused: true });
  const created = world.lazyObjects();
  const labels = 'mapLabels' in created ? world.mapLabels : null;
  const controls = world.mapControls;
  const start = galaxy.morph;
  const state = { assigned: 0, controls: controls?.enabled ?? null };

  const count = Math.min(MAX_POINTS, galaxy.morphCapacity);
  const rig = world.cameraRig;
  // Le logo arrive caméra rapprochée (immersion) : ses points sont posés plus petits d'autant, pour qu'il
  // ait à l'arrivée la taille et la place prévues (zoom autour du centre de l'image).
  const zoomNow = world.camera?.zoom || 1;
  const zoomEnd = variant.reduced || !rig?.zoomFor ? zoomNow : rig.zoomFor(1);
  const s = zoomNow / zoomEnd;
  // Carte sur grand écran : la liste occupe la droite ; le logo se pose dans la partie libre, à gauche.
  const beside = world.mapMode && !variant.mobile && window.innerWidth >= SIDE_PANEL_MIN_WIDTH;
  const targets = world.logoStars.getTargets(count, {
    distance: LOGO_DISTANCE,
    fill: s * (beside ? LOGO_FILL.beside : variant.mobile ? LOGO_FILL.mobile : LOGO_FILL.desktop),
    offsetY: s * (beside ? LOGO_OFFSET_Y_BESIDE : LOGO_OFFSET_Y),
  });
  if (beside)
    shiftSideways(targets, world.camera, -s * LOGO_SHIFT_X * visibleWidth(world.camera, LOGO_DISTANCE));

  // --- envol ---
  tl.addLabel('envol', L.envol);
  tl.call(
    () => {
      state.assigned = galaxy.setMorphTargets(targets);
      if (controls) controls.enabled = false;
      if (labels) labels.hide(0.3);
      ctx.sound('ignite', { volume: 0.7, rate: 0.8 });
    },
    undefined,
    L.envol,
  );
  if (variant.reduced) {
    // Pas de migration : la galaxie s'efface, le logo apparaît en fondu à « logo ».
    tl.to(galaxy, { opacity: 0, duration: d.fade, ease: 'none' }, L.envol);
    tl.set(galaxy, { morph: 1 }, L.envol + d.fade);
    tl.to(galaxy, { opacity: 1, duration: d.fade, ease: 'none' }, L.envol + d.fade);
  } else {
    tl.fromTo(
      galaxy,
      { morph: start },
      {
        morph: 1,
        duration: d.morphIn * (1 - start) || 0.001,
        ease: 'power2.inOut',
        immediateRender: false,
      },
      L.envol,
    );
  }

  // Temps fort : immersion pendant l'envol (le logo se forme en se rapprochant), retour avec les étoiles.
  immerseTween(tl, rig, true, { at: L.envol, duration: d.morphIn, reduced: variant.reduced });
  immerseTween(tl, rig, false, { at: L.retour, duration: d.morphOut, reduced: variant.reduced });

  // --- logo ---
  tl.addLabel('logo', L.logo);
  tl.call(() => ctx.sound('recompose', { volume: 0.6 }), undefined, L.logo);

  // --- retour ---
  tl.addLabel('retour', L.retour);
  if (variant.reduced) {
    tl.to(galaxy, { opacity: 0, duration: d.fade, ease: 'none' }, L.retour);
    tl.set(galaxy, { morph: 0 }, L.retour + d.fade);
    tl.to(galaxy, { opacity: 1, duration: d.fade, ease: 'none' }, L.retour + d.fade);
  } else {
    tl.to(galaxy, { morph: 0, duration: d.morphOut, ease: 'power2.inOut' }, L.retour);
  }

  // --- repos ---
  tl.addLabel('repos', L.repos);
  tl.call(() => restore(), undefined, L.repos);
  tl.to({}, { duration: 0.001 }, T.end);

  /** Carte rendue : cibles oubliées, orbite et noms revenus. */
  function restore() {
    galaxy.setMorphTargets(null);
    galaxy.morph = 0;
    galaxy.opacity = 1;
    if (controls && world.mapControls === controls) controls.enabled = state.controls ?? true;
    if (labels && world.mapMode) labels.show(0.4);
  }

  ctx.controls.finishStable = restore;
  // Arrêt brutal (navigation, Échap pendant la migration) : retour immédiat à la carte. Une finale relancée
  // (stop sans abandon) laisse les étoiles où elles sont : la suivante repart de là.
  ctx.controls.abandon = restore;
  ctx.cleanup(() => {
    if (controls && world.mapControls === controls) controls.enabled = state.controls ?? true;
  });
  ctx.state = state;
  return tl;
}

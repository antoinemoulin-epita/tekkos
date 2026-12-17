/**
 * Déclencheur de l'ouverture (M1), dans le JS de l'interface : décide, crée la couche tout de suite (avant
 * GSAP), suit la progression du chargement du monde, gère « Passer », Échap, le clic et le plafond de 4,5 s,
 * puis charge sequences/m01-ouverture.js (morceau de GSAP) pour l'animer.
 *
 * - Une fois par session (sessionStorage) ; la clé est posée dès le départ : une navigation pendant
 *   l'ouverture ne la rejoue pas.
 * - Jamais sous un navigateur piloté (Playwright), sauf avec ?opening=1 ; jamais dans fx-lab.
 * - Mouvement réduit, ou niveau « Sans 3D » demandé (URL ou menu Effets) : logo fixe et fondu de 300 ms.
 * - Le contenu de #page n'est jamais masqué aux lecteurs d'écran : seule la partie dessinée est aria-hidden.
 * - Sans son : l'ouverture précède toute action de l'utilisateur (le son n'est jamais joué avant).
 */
import { on } from '../bridge/events.js';
import { getQualityPreference, prefersReducedMotion } from '../boot/quality.js';
import {
  MOBILE_MAX_WIDTH,
  OPENING_KEY,
  OPENING_MAX,
  OPENING_SKIP_DELAY,
  shouldPlayOpening,
} from '../sequences/timing.js';
import { createOpeningLayer } from './opening-layer.js';

function readSeen() {
  try {
    return sessionStorage.getItem(OPENING_KEY) === '1';
  } catch {
    return false;
  }
}

function markSeen() {
  try {
    sessionStorage.setItem(OPENING_KEY, '1');
  } catch {
    // Stockage indisponible : l'ouverture pourrait revenir au rechargement, rien de plus.
  }
}

/**
 * Lance l'ouverture si elle doit l'être.
 * @returns {{finish: () => void} | null}
 */
export function initOpening() {
  const html = document.documentElement;
  const params = new URLSearchParams(location.search);
  const page = document.getElementById('page')?.dataset.page ?? null;
  const play = shouldPlayOpening({
    seen: readSeen(),
    page,
    webdriver: navigator.webdriver === true,
    forced: params.get('opening') === '1',
  });
  if (!play || !document.body) return null;
  markSeen();

  const startedAt = performance.now();
  const mobile = window.innerWidth <= MOBILE_MAX_WIDTH;
  const reduced =
    prefersReducedMotion() || params.get('quality') === 'repli' || getQualityPreference() === 'repli';
  const layer = createOpeningLayer(document, { mobile });
  // Premier enfant du body : le bouton « Passer » est le premier arrêt de la tabulation.
  document.body.prepend(layer.root);
  html.dataset.intro = 'on';

  // --- Progression réelle du chargement du monde (0 à 1) ---
  const worldDone = () => html.dataset.world === 'ready' || html.dataset.world === 'off';
  let progress = worldDone() ? 1 : 0;
  const offs = [
    on('world-progress', (detail) => {
      const value = Number(detail?.progress);
      if (Number.isFinite(value)) progress = Math.max(progress, Math.min(1, value));
    }),
    on('world-ready', () => {
      progress = 1;
    }),
  ];
  // Niveau repli ou échec du monde : rien à charger, le fil peut aller au bout.
  const observer = new MutationObserver(() => {
    if (worldDone()) progress = 1;
  });
  observer.observe(html, { attributes: true, attributeFilter: ['data-world'] });

  /** @type {gsap.core.Timeline | null} */
  let timeline = null;
  /** @type {{skip?: () => any, abandon?: () => void}} */
  const controls = {};
  /** @type {Array<() => void>} */
  const cleanups = [];
  let done = false;

  const remove = () => {
    layer.root.remove();
    delete html.dataset.intro;
  };

  /** @param {{skipped?: boolean}} [options] */
  function finish({ skipped = false } = {}) {
    if (done) return;
    done = true;
    clearTimeout(capTimer);
    clearTimeout(skipTimer);
    observer.disconnect();
    offs.forEach((off) => off());
    document.removeEventListener('keydown', onKeydown, true);
    cleanups.splice(0).forEach((fn) => fn());
    if (skipped && controls.skip) {
      const fade = controls.skip();
      timeline?.kill();
      if (fade && typeof fade.eventCallback === 'function') fade.eventCallback('onComplete', remove);
      else remove();
      return;
    }
    controls.abandon?.();
    timeline?.kill();
    remove();
  }

  /** @param {KeyboardEvent} event */
  const onKeydown = (event) => {
    if (event.key === 'Escape') finish({ skipped: true });
  };
  document.addEventListener('keydown', onKeydown, true);
  layer.root.addEventListener('pointerdown', (event) => {
    if (event.target instanceof Element && event.target.closest('[data-opening-skip]')) return;
    finish({ skipped: true });
  });
  layer.skip?.addEventListener('click', () => finish({ skipped: true }));
  offs.push(on('navigate', ({ from } = {}) => from && finish({ skipped: true })));

  // « Passer » visible après 1 s (mouvement réduit : l'ouverture est finie avant).
  const skipTimer = setTimeout(() => {
    if (layer.skip) layer.skip.hidden = false;
  }, OPENING_SKIP_DELAY * 1000);
  // Plafond absolu : 4,5 s après l'apparition de la couche, quoi qu'il arrive (chargement lent de GSAP…).
  const capTimer = setTimeout(() => finish({ skipped: true }), OPENING_MAX * 1000);

  import('../sequences/m01-ouverture.js')
    .then(({ build }) => {
      if (done) return;
      timeline = build({
        variant: { reduced, mobile },
        data: { layer, progress: () => progress, deadline: startedAt + OPENING_MAX * 1000 },
        lab: false,
        controls,
        cleanup: (fn) => cleanups.push(fn),
      });
      timeline.eventCallback('onComplete', () => finish());
      timeline.play();
    })
    .catch(() => finish());

  return { finish: () => finish({ skipped: true }) };
}

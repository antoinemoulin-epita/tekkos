/**
 * Pilotage du récit de l'accueil (M2) par le défilement : ScrollTrigger, Lenis, épingles, mouvement réduit.
 * La timeline (sequences/m02-recit.js) ne fait que poser des paramètres ; ce module décide de son instant.
 *
 * Lancé par le régisseur quand la page d'accueil est montée et que le monde est prêt ; arrêté à la
 * navigation suivante (htmx) ou quand le monde disparaît (niveau repli). Sans monde, rien ne change : le
 * texte et les illustrations SVG restent.
 *
 * gsap.matchMedia, deux modes :
 * - défilement « scrubé » (pas de préférence de mouvement réduit) : Lenis (branché sur le ticker de GSAP,
 *   ScrollTrigger.update à chaque défilement), une épingle par chapitre (70 % de la fenêtre, 35 % sous
 *   820 px), l'instant de la timeline suit la progression de l'épingle, lissé à chaque image ;
 * - mouvement réduit : ni Lenis, ni épingle, ni scrub ; en entrant dans un chapitre, le monde passe à l'état
 *   final du chapitre derrière un fondu de l'image de 0,2 s, et le texte des chapitres encore sous la
 *   fenêtre apparaît en fondu de 0,2 s.
 *
 * Les illustrations [data-fallback] sont masquées par la classe story-3d (visibility : même place, aucun
 * décalage) tant que le récit 3D tourne, et un voile garde le texte lisible au-dessus des étoiles.
 * Quand les épingles sont créées alors que la page a déjà défilé (monde prêt en retard), la position de
 * lecture est rétablie (ancrage sur l'élément visible en haut).
 */
import Lenis from 'lenis';
import { gsap, ScrollTrigger } from './gsap.js';
import { holdCamera } from './helpers.js';
import { MOBILE_MAX_WIDTH, STORY_CHAPTERS, storyChapterEnd, storyPinLength, storyTime } from './timing.js';

/** Vitesse du lissage de l'instant (par seconde). */
const SMOOTHING = 9;
/** Réglage par défaut du ticker de GSAP (rétabli à l'arrêt : Lenis demande lagSmoothing(0)). */
const LAG_SMOOTHING = [500, 33];

/**
 * @param {{world: import('../world/World.js').World, root: HTMLElement, timeline: gsap.core.Timeline}} options
 * @returns {{stop: () => void, mode: () => string, time: () => number} | null}
 */
export function startStory({ world, root, timeline: tl }) {
  const story = root.querySelector('[data-home-story]');
  if (!(story instanceof HTMLElement)) return null;
  const html = document.documentElement;
  const hero = story.querySelector('[data-home-hero]');
  /** @type {HTMLElement[]} */
  const sections = STORY_CHAPTERS.map((name) => story.querySelector(`[data-chapter-name="${name}"]`)).filter(
    (el) => el instanceof HTMLElement,
  );
  if (sections.length !== STORY_CHAPTERS.length) return null;

  story.classList.add('story-3d');
  let held = false;
  let mode = 'none';
  /** Prend la main sur la caméra (la transition vers la station « accueil » s'arrête là où elle est). */
  const hold = () => {
    if (held) return;
    held = true;
    holdCamera(world.cameraRig);
  };
  /** @param {number} time */
  const setTime = (time) => {
    if (time > 0) hold();
    if (held) tl.time(time);
  };

  const mm = gsap.matchMedia();
  mm.add(
    {
      // Conditions par paires : gsap.matchMedia n'appelle la fonction que si l'une d'elles est vraie.
      reduce: '(prefers-reduced-motion: reduce)',
      motion: '(prefers-reduced-motion: no-preference)',
      mobile: `(max-width: ${MOBILE_MAX_WIDTH}px)`,
      desktop: `(min-width: ${MOBILE_MAX_WIDTH + 1}px)`,
    },
    (context) => {
      const { reduce, mobile } = /** @type {Record<string, boolean>} */ (context.conditions ?? {});
      if (reduce || world.reducedMotion) return reducedMode();
      return scrubMode(Boolean(mobile));
    },
  );

  /** @param {boolean} mobile */
  function scrubMode(mobile) {
    mode = 'scrub';
    html.dataset.story = 'scrub';
    const anchor = captureAnchor();
    const lenis = new Lenis({ autoRaf: false, anchors: true });
    lenis.on('scroll', ScrollTrigger.update);
    /** @param {number} time */
    const raf = (time) => lenis.raf(time * 1000);
    gsap.ticker.add(raf);
    gsap.ticker.lagSmoothing(0);

    const progresses = sections.map(() => 0);
    let target = 0;
    const pin = storyPinLength({ mobile });
    const triggers = sections.map((section, i) =>
      ScrollTrigger.create({
        trigger: section,
        start: 'top top',
        end: `+=${pin}%`,
        pin: true,
        pinSpacing: true,
        onUpdate: (self) => {
          progresses[i] = self.progress;
          target = storyTime(progresses);
        },
      }),
    );
    ScrollTrigger.refresh();
    restoreAnchor(anchor, lenis);
    triggers.forEach((trigger, i) => {
      progresses[i] = trigger.progress;
    });
    target = storyTime(progresses);
    let current = target;
    setTime(current);

    /** @param {number} _time @param {number} deltaMs */
    const tick = (_time, deltaMs) => {
      const delta = target - current;
      if (Math.abs(delta) < 1e-4) {
        if (current !== target) {
          current = target;
          setTime(current);
        }
        return;
      }
      current += delta * (1 - Math.exp(-(Math.min(deltaMs, 100) / 1000) * SMOOTHING));
      setTime(current);
    };
    gsap.ticker.add(tick);

    return () => {
      gsap.ticker.remove(tick);
      gsap.ticker.remove(raf);
      lenis.destroy();
      gsap.ticker.lagSmoothing(...LAG_SMOOTHING);
    };
  }

  function reducedMode() {
    mode = 'reduced';
    html.dataset.story = 'reduced';
    const vh = window.innerHeight;
    let chapter = -1;
    sections.forEach((section, i) => {
      if (section.getBoundingClientRect().top < vh * 0.6) chapter = i;
    });
    setTime(storyChapterEnd(chapter));

    /** @type {gsap.core.Timeline | null} */
    let fade = null;
    /** @param {number} index */
    const enter = (index) => {
      if (index === chapter) return;
      chapter = index;
      fade?.kill();
      fade = gsap
        .timeline()
        .to(world.canvas, { opacity: 0, duration: 0.1, ease: 'none' })
        .add(() => setTime(storyChapterEnd(index)))
        .to(world.canvas, { opacity: 1, duration: 0.1, ease: 'none' });
    };
    sections.forEach((section, i) => {
      ScrollTrigger.create({
        trigger: section,
        start: 'top 60%',
        end: 'max',
        onEnter: () => enter(i),
        onLeaveBack: () => enter(i - 1),
      });
      // Texte encore sous la fenêtre : fondu de 0,2 s à l'entrée (end « max » : jamais « quitté »).
      const text = section.querySelector('[data-chapter-text]');
      if (text && section.getBoundingClientRect().top > vh * 0.9) {
        gsap.set(text, { opacity: 0 });
        ScrollTrigger.create({
          trigger: section,
          start: 'top 90%',
          end: 'max',
          once: true,
          onEnter: () => gsap.to(text, { opacity: 1, duration: 0.2, ease: 'none' }),
        });
      }
    });
    ScrollTrigger.refresh();
    return () => {
      fade?.kill();
      gsap.set(world.canvas, { clearProps: 'opacity' });
    };
  }

  /** Élément visible en haut de la fenêtre et sa position, avant la création des épingles. */
  function captureAnchor() {
    if (window.scrollY <= 0) return null;
    for (const el of [hero, ...sections]) {
      if (!(el instanceof HTMLElement)) continue;
      const rect = el.getBoundingClientRect();
      if (rect.bottom > 0) return { el, top: rect.top };
    }
    return null;
  }

  /**
   * @param {{el: HTMLElement, top: number} | null} anchor
   * @param {Lenis} lenis
   */
  function restoreAnchor(anchor, lenis) {
    if (!anchor) return;
    const box = anchor.el.parentElement?.classList.contains('pin-spacer')
      ? anchor.el.parentElement
      : anchor.el;
    const delta = box.getBoundingClientRect().top - anchor.top;
    if (Math.abs(delta) < 1) return;
    const y = window.scrollY + delta;
    lenis.scrollTo(y, { immediate: true, force: true });
    ScrollTrigger.update();
  }

  // Polices chargées après coup : les positions des épingles sont recalculées.
  document.fonts?.ready.then(() => {
    if (mode !== 'none') ScrollTrigger.refresh();
  });

  return {
    mode: () => mode,
    time: () => tl.time(),
    stop() {
      mode = 'none';
      mm.revert();
      story.classList.remove('story-3d');
      delete html.dataset.story;
    },
  };
}

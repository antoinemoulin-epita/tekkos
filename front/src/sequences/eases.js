/**
 * Courbes nommées du Prisme (THE_PLAN §3.4), créées une seule fois avec CustomEase :
 * - « prism.out » : décélération longue, matière lourde (vols de caméra, apparitions du prisme) ;
 * - « light.snap » : départ sec, arrivée nette, sans dépassement (lumière, étoiles qui s'allument) ;
 * - « drift » : sinusoïde lente pour l'ambiance (en aller-retour : yoyo, repeat -1).
 *
 * Ce module est importé par le monde (caméra) : il reste léger et n'enregistre que CustomEase.
 * Les autres plugins (ScrollTrigger, SplitText, Flip, MorphSVG, DrawSVG) s'enregistreront dans
 * sequences/gsap.js (API-VERIFIEES §2.2), pour ne pas alourdir le morceau du monde.
 */
import { gsap } from 'gsap';
import { CustomEase } from 'gsap/CustomEase';

gsap.registerPlugin(CustomEase);

/** Noms des courbes, à passer à `ease:` dans GSAP. */
export const EASES = Object.freeze({
  prismOut: 'prism.out',
  lightSnap: 'light.snap',
  drift: 'drift',
});

CustomEase.create(EASES.prismOut, 'M0,0 C0.12,0.58 0.25,0.84 0.45,0.94 0.65,1 0.8,1 1,1');
CustomEase.create(EASES.lightSnap, 'M0,0 C0.06,0.5 0.18,0.9 0.4,0.985 0.58,1 0.78,1 1,1');
CustomEase.create(EASES.drift, 'M0,0 C0.37,0 0.63,1 1,1');

export { gsap, CustomEase };

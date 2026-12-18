/**
 * Lumière du monde (THE_PLAN §3.1, « Prisme de lumière chaude ») : une seule lumière directionnelle, la même
 * pour l'orbe, la bande des documents, le halo et le prisme, et une rampe de couleurs chaude unique.
 *
 * - Direction : définie dans le repère de la caméra (du haut à gauche et un peu de face). Chaque objet la
 *   ramène dans le repère du monde à chaque image (lightToWorld) : la composition reste la même sur toutes
 *   les pages (accueil, tableau de bord, carte en orbite), le côté éclairé est toujours en haut à gauche.
 * - Rampe : crème (pleine lumière) vers or, ambre, orange profond, puis braise presque noire dans l'ombre.
 *   Valeurs sRGB passées à THREE.Color (three les convertit dans l'espace linéaire de travail). Le shader
 *   commun est shaders/chunks/warm-light.glsl.
 *
 * Aucune dépendance au DOM ; les tableaux de couleurs sont créés par objet (un uniform par matériau).
 */
import { Color, Vector3 } from 'three';
import { PALETTE } from './palette.js';

/** Direction de la lumière dans le repère de la caméra (vers la lumière) : haut, gauche, un peu de face. */
export const LIGHT_VIEW = Object.freeze(new Vector3(-0.62, 0.6, 0.5).normalize());

/**
 * Rampe chaude, de l'ombre à la pleine lumière (sRGB) : braise, orange profond, ambre, or, crème.
 * Le crème est --c-answer de la palette (lumière de la réponse).
 */
export const WARM_RAMP = Object.freeze(['#2a0b03', '#c2410c', '#ff8a2a', '#ffc56e', PALETTE.answer]);

/** Gris ardoise terne des étoiles au-delà du seuil (M5) : froid sans être bleu-vert. */
export const DIM_COLOR = '#7d8699';

/**
 * Couleurs de la rampe pour un uniform `vec3 uRamp[5]`.
 * @returns {Color[]}
 */
export function warmRampColors() {
  return WARM_RAMP.map((hex) => new Color(hex));
}

/**
 * Direction de la lumière dans le repère du monde, pour une caméra (sans parent : son quaternion est son
 * orientation dans le monde). Sans caméra : la direction de vue est celle de la station d'accueil (−z).
 * @param {import('three').Camera | null | undefined} camera
 * @param {Vector3} out
 * @param {Vector3} [view] direction dans le repère de la caméra (LIGHT_VIEW par défaut)
 * @returns {Vector3}
 */
export function lightToWorld(camera, out, view = LIGHT_VIEW) {
  out.copy(view);
  if (camera) out.applyQuaternion(camera.quaternion);
  return out.normalize();
}

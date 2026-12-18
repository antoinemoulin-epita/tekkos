/**
 * Pointeur sur les particules (prisme, orbe) : World donne la position du pointeur (coordonnées normalisées
 * de l'image) à chaque mouvement ; l'objet en tire, à chaque image, la droite caméra-pointeur et une force
 * tirée par un ressort amorti (les grains proches de la droite s'écartent, puis reviennent avec un petit
 * rebond). Le calcul se fait sur le processeur, sans allocation ; les shaders lisent uPointer (point de la
 * droite dans le plan de l'objet, face à la caméra) et uPointerStrength.
 */
import { Vector3 } from 'three';
import { approach } from './ramp.js';

/** Ressort : pulsation, amortissement. */
const SPRING_OMEGA = 9;
const SPRING_DAMPING = 0.42;

const _ray = new Vector3();
const _target = new Vector3();
const _center = new Vector3();
const _forward = new Vector3();

export class PointerSpring {
  constructor() {
    /** Position visée (NDC), présence, vitesse accumulée depuis la dernière image. */
    this.x = 0;
    this.y = 0;
    this.inside = false;
    this.seen = false;
    this._speed = 0;
    this._lastX = 0;
    this._lastY = 0;
    this.value = 0;
    this.velocity = 0;
    this._rayDir = new Vector3(0, 0, -1);
  }

  /**
   * @param {number} ndcX
   * @param {number} ndcY
   * @param {boolean} inside faux sur un élément d'interface ou hors de la fenêtre
   */
  set(ndcX, ndcY, inside) {
    if (Number.isFinite(ndcX) && Number.isFinite(ndcY)) {
      if (this.seen) this._speed += Math.hypot(ndcX - this._lastX, ndcY - this._lastY);
      this.x = ndcX;
      this.y = ndcY;
      this._lastX = ndcX;
      this._lastY = ndcY;
      this.seen = true;
    }
    this.inside = Boolean(inside);
  }

  /**
   * Avance le ressort et place le point du pointeur dans le plan qui passe par `object` face à la caméra.
   * @param {number} dt
   * @param {import('three').PerspectiveCamera | null} camera
   * @param {import('three').Object3D} object centre du plan
   * @param {boolean} interactive faux : force nulle (mouvement réduit, basse, pas de caméra)
   * @param {Vector3} outPoint point du pointeur (monde), écrit si la force n'est pas nulle
   * @returns {number} force courante (peut passer un peu sous 0 au retour)
   */
  update(dt, camera, object, interactive, outPoint) {
    const on = interactive && this.inside && this.seen;
    // Plus le pointeur bouge, plus les grains s'écartent ; immobile, il garde une petite emprise.
    const speed = Math.min(1, this._speed * 6);
    this._speed = 0;
    const goal = on ? 0.35 + 0.65 * speed : 0;
    if (dt > 0.1 || !interactive) {
      // Image figée, longue pause, mode sans interaction : état d'équilibre directement.
      this.value = interactive ? goal : 0;
      this.velocity = 0;
    } else {
      const accel =
        SPRING_OMEGA * SPRING_OMEGA * (goal - this.value) - 2 * SPRING_DAMPING * SPRING_OMEGA * this.velocity;
      this.velocity += accel * dt;
      this.value += this.velocity * dt;
    }
    if (!camera || Math.abs(this.value) < 1e-4) return this.value;
    camera.updateMatrixWorld();
    _ray.set(this.x, this.y, 0.5).unproject(camera).sub(camera.position).normalize();
    // Le rayon suit le pointeur avec un léger retard (le sillage s'étire, puis se referme).
    const follow = dt > 0.1 ? 1 : approach(dt, 14);
    _target.copy(this._rayDir).lerp(_ray, follow).normalize();
    this._rayDir.copy(_target);
    object.getWorldPosition(_center);
    const depth = Math.max(0.1, _center.sub(camera.position).dot(camera.getWorldDirection(_forward)));
    const along = depth / Math.max(0.05, this._rayDir.dot(_forward));
    outPoint.copy(camera.position).addScaledVector(this._rayDir, along);
    return this.value;
  }
}

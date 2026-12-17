/**
 * Passage entre l'écran (pixels CSS de la fenêtre) et le monde, sans allocation : les objets reçoivent
 * des rectangles d'écran (champ de question, curseur) et doivent poser de la lumière dessous.
 *
 * `viewport` est l'objet partagé de World (taille CSS du canvas, rapport de pixels, échelle des points),
 * mis à jour au redimensionnement.
 */
import { Vector3 } from 'three';

/**
 * @typedef {{left: number, top: number, width: number, height: number, pixelRatio: number,
 *   bufferHeight: number, fov: number, pointScale: number}} Viewport
 */

/**
 * Viewport par défaut (tests, objets créés hors du monde).
 * @returns {Viewport}
 */
export function defaultViewport() {
  return {
    left: 0,
    top: 0,
    width: 1280,
    height: 720,
    pixelRatio: 1,
    bufferHeight: 720,
    fov: 40,
    pointScale: 989,
  };
}

/**
 * Échelle des points : pixels du tampon par unité du monde à distance 1.
 * @param {number} bufferHeight
 * @param {number} fov degrés
 */
export function pointScale(bufferHeight, fov) {
  return bufferHeight / (2 * Math.tan((fov * Math.PI) / 360));
}

const _ndc = new Vector3();
const _forward = new Vector3();

/**
 * Point du monde affiché au pixel (x, y) de la fenêtre, sur le plan perpendiculaire à l'axe de vue
 * situé à `depth` unités devant la caméra.
 * @param {import('three').PerspectiveCamera} camera
 * @param {Viewport} viewport
 * @param {number} x pixels CSS (clientX)
 * @param {number} y pixels CSS (clientY)
 * @param {number} depth
 * @param {Vector3} target
 * @returns {Vector3}
 */
export function screenToWorld(camera, viewport, x, y, depth, target) {
  camera.updateMatrixWorld();
  const ndcX = ((x - viewport.left) / Math.max(1, viewport.width)) * 2 - 1;
  const ndcY = -((y - viewport.top) / Math.max(1, viewport.height)) * 2 + 1;
  _ndc.set(ndcX, ndcY, 0.5).unproject(camera).sub(camera.position).normalize();
  camera.getWorldDirection(_forward);
  const along = depth / Math.max(0.05, _ndc.dot(_forward));
  return target.copy(camera.position).addScaledVector(_ndc, along);
}

/**
 * Hauteur visible (unités du monde) à `depth` devant la caméra.
 * @param {import('three').PerspectiveCamera} camera
 * @param {number} depth
 */
export function visibleHeight(camera, depth) {
  return (2 * depth * Math.tan((camera.fov * Math.PI) / 360)) / (camera.zoom || 1);
}

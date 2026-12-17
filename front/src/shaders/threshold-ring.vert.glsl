// Anneau du seuil (M7) : quad tourné vers la caméra, centré sur la sonde. vUv va de -1 à 1.
uniform vec3 uCenter;
uniform float uHalfSize;   // demi-côté du quad (unités du monde)

varying vec2 vUv;

void main() {
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 p = uCenter + (right * position.x + up * position.y) * 2.0 * uHalfSize;
  vUv = position.xy * 2.0;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}

// Feuille de papier lumineuse (M4). Le froissement (uCrumple) plie la feuille avec un bruit de valeur
// et la resserre ; vShade assombrit les creux.
#include "./chunks/noise.glsl"

uniform float uCrumple;

varying vec2 vUv;
varying float vShade;

void main() {
  vUv = uv;
  vec3 p = position;
  float n = valueNoise(vec3(p.xy * 2.6, 1.7)) - 0.5;
  float n2 = valueNoise(vec3(p.xy * 6.3, 4.2)) - 0.5;
  p.z += uCrumple * (n * 0.6 + n2 * 0.22);
  p.xy *= 1.0 - 0.36 * uCrumple * (0.7 + n);
  vShade = 1.0 + uCrumple * n2 * 1.8;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}

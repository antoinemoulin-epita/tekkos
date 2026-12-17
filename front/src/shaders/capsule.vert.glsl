// Capsule (le prompt, M5) : grains fins sur la surface d'une gélule ; ceux vus de profil s'éclairent
// (silhouette dessinée par la lumière), l'éclat uGlow fait monter toute la gélule.
#include "./chunks/particle.glsl"

uniform vec3 uColor;
uniform float uGlow;
uniform float uOpacity;
uniform float uSize;       // diamètre de base (pixels CSS)
uniform float uPixelRatio;

attribute vec3 aNormal;
attribute float aSeed;

varying vec3 vColor;
varying float vAlpha;
varying float vDiameter;

void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * viewMatrix * world;
  vec3 n = normalize(mat3(modelMatrix) * aNormal);
  vec3 view = normalize(cameraPosition - world.xyz);
  float graze = 1.0 - abs(dot(n, view));
  float light = (0.12 + 1.4 * graze * graze * graze) * (0.6 + uGlow * 0.8);
  float alpha = uOpacity;
  float css = uSize * (0.85 + 0.3 * aSeed);
  vDiameter = particleDiameter(css, uPixelRatio, alpha);
  gl_PointSize = vDiameter + 1.0;
  vColor = uColor * light;
  vAlpha = alpha;
}

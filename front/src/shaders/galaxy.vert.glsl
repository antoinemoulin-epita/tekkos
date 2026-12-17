// Étoiles de la galaxie : un seul Points pour tous les passages, les ancres de constellation et la poussière.
// Taille en pixels du tampon de dessin (le rapport de pixels est déjà dans uScale), plancher et plafond.
#include "./chunks/twinkle.glsl"

uniform float uTime;
uniform float uScale;      // pixels par unité du monde à distance 1 : hauteur du tampon / (2 tan(fov / 2))
uniform float uSize;       // taille de base d'une étoile, en unités du monde
uniform float uPixelRatio;
uniform float uTwinkle;    // 0 : immobile, 1 : scintillement
uniform float uOpacity;    // apparition globale
uniform float uBrightness;
uniform float uField;      // 1 quand les distances d'une question colorent la galaxie (M5)
uniform float uHitBoost;   // éclat ajouté aux étoiles du top-K
uniform vec3 uColors[4];   // pdf, docx, txt, poussière
uniform vec3 uFarColor;    // teinte des étoiles lointaines quand uField = 1

attribute float aType;
attribute float aSeed;
attribute float aSize;
attribute float aDist;
attribute float aHit;

varying vec3 vColor;
varying float vAlpha;

void main() {
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  float depth = -mvPosition.z;

  vec3 color = uColors[int(aType + 0.5)];
  float dust = step(2.5, aType);
  float anchor = step(2.0, aSize);

  float light = (0.55 + 0.45 * fract(aSeed * 7.31)) * twinkle(aSeed, uTime, uTwinkle);
  light *= mix(1.0, 0.45, dust) * mix(1.0, 0.6, anchor);

  // Distances réelles d'une question : proche = chaud et brillant, au-delà = froid et terne.
  float near = 1.0 - smoothstep(0.15, 0.75, aDist);
  light *= mix(1.0, mix(0.22, 1.6, near), uField);
  color = mix(color, mix(uFarColor, color, near), uField);

  float hit = step(0.5, aHit);
  light += hit * uHitBoost;

  float px = uSize * aSize * (1.0 + hit * 0.8) * uScale / max(depth, 0.1);
  float minPx = 1.5 * uPixelRatio;
  float fade = clamp(px / minPx, 0.0, 1.0);
  px = clamp(px, minPx, 40.0 * uPixelRatio);

  vColor = color * uBrightness;
  vAlpha = light * fade * smoothstep(0.8, 3.0, depth) * uOpacity;
  gl_PointSize = px;
  gl_Position = projectionMatrix * mvPosition;
}

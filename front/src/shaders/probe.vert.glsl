// Sonde (M5) : petite orbe de particules fines. Les grains naissent sur le rectangle du champ de question
// (aStart, monde) et se condensent autour de uCenter : la plupart sur une coquille (aShell = 1) dont la
// silhouette s'éclaire selon l'angle de vue, les autres en un cœur dense. La coquille tourne lentement.
#include "./chunks/particle.glsl"

uniform float uCondense;   // 0 : dispersés sur le champ ; 1 : condensés
uniform vec3 uCenter;
uniform float uRadius;
uniform float uSpin;
uniform float uPulse;      // 0 à 1 : respiration de l'attente
uniform float uTime;
uniform float uSize;       // diamètre de base (pixels CSS)
uniform float uPixelRatio;
uniform float uOpacity;
uniform vec3 uWarm;
uniform vec3 uCold;
uniform float uColdness;

attribute vec3 aStart;
attribute vec3 aOffset;    // position dans l'orbe (rayon 1 : coquille)
attribute float aShell;
attribute float aSeed;

varying vec3 vColor;
varying float vAlpha;
varying float vDiameter;

void main() {
  float delay = aSeed * 0.35;
  float k = clamp((uCondense - delay) / 0.65, 0.0, 1.0);
  float e = 1.0 - pow(1.0 - k, 3.0);

  float a = uTime * (0.35 + aSeed * 0.5) * uSpin;
  vec3 o = aOffset;
  float c = cos(a);
  float s = sin(a);
  o.xz = vec2(c * o.x - s * o.z, s * o.x + c * o.z);
  vec3 target = uCenter + o * uRadius * (1.0 + uPulse * 0.18);
  vec3 p = mix(aStart, target, e);

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;

  // Coquille : grains vus de profil plus lumineux ; cœur : lumière douce.
  vec3 view = normalize(cameraPosition - p);
  float graze = 1.0 - abs(dot(normalize(o + 1e-5), view));
  float light = mix(0.55, 0.06 + 1.5 * graze * graze * graze, aShell) * (1.0 + uPulse * 0.7);
  // Pendant la condensation, chaque grain est une lettre qui se détache : lumière égale.
  light = mix(0.55, light, e);

  vec3 color = mix(uWarm, uCold, uColdness);
  float alpha = uOpacity * mix(0.6, 1.0, e);
  float css = uSize * (0.85 + 0.3 * fract(aSeed * 9.13)) * mix(1.15, 1.0, e);
  vDiameter = particleDiameter(css, uPixelRatio, alpha);
  gl_PointSize = vDiameter + 1.0;
  vColor = color * light;
  vAlpha = alpha;
}

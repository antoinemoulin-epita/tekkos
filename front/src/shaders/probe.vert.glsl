// Sonde (M5) : nuage de particules qui se condense depuis le rectangle du champ de question (aStart, monde)
// vers une petite sphère tourbillonnante autour de uCenter. Les particules du cœur sont plus grosses.
uniform float uCondense;   // 0 : dispersées sur le champ ; 1 : condensées
uniform vec3 uCenter;
uniform float uRadius;
uniform float uSpin;
uniform float uPulse;      // 0 à 1 : respiration de l'attente
uniform float uTime;
uniform float uScale;
uniform float uSize;
uniform float uPixelRatio;
uniform float uOpacity;
uniform vec3 uWarm;
uniform vec3 uCold;
uniform float uColdness;

attribute vec3 aStart;
attribute vec3 aOffset;
attribute float aSeed;

varying vec3 vColor;
varying float vAlpha;

void main() {
  float delay = aSeed * 0.35;
  float k = clamp((uCondense - delay) / 0.65, 0.0, 1.0);
  float e = 1.0 - pow(1.0 - k, 3.0);

  float a = uTime * (0.5 + aSeed * 1.6) * uSpin;
  vec3 o = aOffset;
  float c = cos(a);
  float s = sin(a);
  o.xz = vec2(c * o.x - s * o.z, s * o.x + c * o.z);
  vec3 target = uCenter + o * uRadius * (1.0 + uPulse * 0.22);
  vec3 p = mix(aStart, target, e);

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float depth = -mv.z;
  float core = 1.0 - smoothstep(0.0, 0.55, length(aOffset));
  float px = uSize * (0.7 + core * 1.6) * (1.0 + uPulse * 0.35) * uScale / max(depth, 0.1);
  gl_PointSize = clamp(px, 1.5 * uPixelRatio, 30.0 * uPixelRatio);
  gl_Position = projectionMatrix * mv;

  vColor = mix(uWarm, uCold, uColdness) * (0.9 + core * 1.3 + uPulse * 0.6);
  vAlpha = uOpacity * (0.45 + 0.55 * fract(aSeed * 9.13)) * mix(0.55, 1.0, e);
}

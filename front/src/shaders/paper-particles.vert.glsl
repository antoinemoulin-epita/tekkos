// Particules de la dissolution (M4) : une par passage (ou par groupe de passages en basse).
// Départ sur la feuille (position, monde), arrivée sur l'étoile (aEnd, repère de la galaxie, ramené au monde
// par uTargetMatrix à chaque image : la galaxie tourne), courbe de Bézier quadratique par aCtrl.
// Particule k : départ à aDelay, voyage pendant uTravel (fractions de uProgress).
uniform float uProgress;
uniform float uTravel;
uniform float uScale;
uniform float uSize;
uniform float uPixelRatio;
uniform float uOpacity;
uniform float uTime;
uniform mat4 uTargetMatrix;

attribute vec3 aEnd;
attribute vec3 aCtrl;
attribute float aDelay;
attribute float aSeed;

varying float vAlpha;
varying float vHeat;

void main() {
  float local = clamp((uProgress - aDelay) / uTravel, 0.0, 1.0);
  float e = local * local * (3.0 - 2.0 * local);
  vec3 end = (uTargetMatrix * vec4(aEnd, 1.0)).xyz;
  float u = 1.0 - e;
  vec3 p = u * u * position + 2.0 * u * e * aCtrl + e * e * end;
  float flight = sin(3.14159 * e);
  p += sin(vec3(aSeed * 31.0, aSeed * 17.0, aSeed * 23.0) + uTime * 3.0) * 0.05 * flight;

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float depth = -mv.z;
  float px = uSize * (1.0 + 0.9 * flight) * uScale / max(depth, 0.1);
  gl_PointSize = clamp(px, 1.5 * uPixelRatio, 26.0 * uPixelRatio);
  gl_Position = projectionMatrix * mv;

  float appear = smoothstep(0.0, 0.05, uProgress);
  float arrive = 1.0 - smoothstep(0.88, 1.0, local);
  vAlpha = appear * arrive * uOpacity * (0.75 + 0.25 * fract(aSeed * 13.7));
  vHeat = flight;
}

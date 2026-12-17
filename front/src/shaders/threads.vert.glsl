// Fils de lumière (M5) : un ruban tourné vers l'écran par fil, tous dans un seul maillage. Trait fin et net
// (demi-largeur uWidth en pixels CSS, plus un pixel de marge pour le bord adouci), sur lequel des grains de
// lumière remontent de l'étoile vers la sonde (uTime : temps de mouvement, figé en mouvement réduit).
// La courbe (Bézier quadratique) est évaluée ici : départ uFrom (la sonde, monde), arrivée aEnd (repère de
// la galaxie, ramené au monde par uTargetMatrix à chaque image), contrôle soulevé par aLift.
// Le tracé d'un fil va de la sonde (aT = 0) à l'étoile (aT = 1) : visible jusqu'à uProgress[i] ;
// uRetract fait refluer la lumière vers la sonde (les fils convergent en capsule).
#define MAX_STRANDS 16

uniform vec3 uFrom;
uniform mat4 uTargetMatrix;
uniform float uProgress[MAX_STRANDS];
uniform float uGlow[MAX_STRANDS];
uniform float uPulse[MAX_STRANDS];   // position de l'impulsion le long du fil, < 0 : aucune
uniform float uRetract;
uniform float uWidth;                // demi-largeur en pixels CSS
uniform vec2 uHalfSize;              // demi-taille de l'image en pixels CSS
uniform float uOpacity;
uniform float uTime;

attribute float aT;
attribute float aSide;
attribute float aStrand;
attribute vec3 aEnd;
attribute vec3 aLift;
attribute vec3 aColor;

varying vec3 vColor;
varying float vAlpha;
varying float vSide;
varying float vHalf;
varying float vT;

void main() {
  int i = int(aStrand + 0.5);
  vec3 end = (uTargetMatrix * vec4(aEnd, 1.0)).xyz;
  vec3 ctrl = mix(uFrom, end, 0.5) + aLift;
  float u = 1.0 - aT;
  vec3 p = u * u * uFrom + 2.0 * u * aT * ctrl + aT * aT * end;
  vec3 tangent = 2.0 * u * (ctrl - uFrom) + 2.0 * aT * (end - ctrl);

  mat4 viewProjection = projectionMatrix * viewMatrix;
  vec4 c0 = viewProjection * vec4(p, 1.0);
  vec4 c1 = viewProjection * vec4(p + normalize(tangent + 1e-6) * 0.05, 1.0);
  vec2 s0 = c0.xy / c0.w * uHalfSize;
  vec2 s1 = c1.xy / c1.w * uHalfSize;
  vec2 dir = normalize(s1 - s0 + vec2(1e-5, 0.0));
  vec2 normal = vec2(-dir.y, dir.x);

  float visibleEnd = min(uProgress[i], 1.0 - uRetract);
  float drawn = step(0.0005, visibleEnd);
  float head = exp(-pow((aT - visibleEnd) / 0.035, 2.0)) * drawn;
  float pulse = uPulse[i];
  float pulseGlow = step(0.0, pulse) * exp(-pow((aT - pulse) / 0.06, 2.0));
  float width = uWidth * (1.0 + head * 1.2 + pulseGlow * 1.4 + uGlow[i] * 0.6);
  float margin = width + 1.0;

  c0.xy += normal * aSide * margin / uHalfSize * c0.w;
  gl_Position = c0;

  float visible = step(aT, visibleEnd + 0.002) * drawn;
  vAlpha = visible * uOpacity * (0.55 + 0.45 * smoothstep(0.0, 0.2, aT));
  vColor = aColor * (0.75 + head * 2.4 + pulseGlow * 2.6 + uGlow[i] * 1.2);
  vSide = aSide * margin;
  vHalf = width;
  vT = aT + float(i) * 0.37;
}

// Prisme de lumière (THE_PLAN §3.1) : des dizaines de milliers de grains fins autour d'un prisme aux arêtes
// arrondies, un faisceau intérieur ténu et quelques grains en suspension (prism-sampling.js).
//
// - La forme naît de la densité : les grains se concentrent dans un tube autour des arêtes et leur densité
//   décroît vers l'intérieur des faces. La lumière par grain reste faible (aucun trait saturé) et varie d'un
//   grain à l'autre : de près on voit le grain, de loin les arêtes se lisent par accumulation.
// - Éclairage (world/light.js, chunks/warm-light.glsl) : la lumière directionnelle commune ; la forme reste
//   dessinée par la densité (arêtes et silhouette vues de profil plus lumineuses), et la lumière décide de la
//   couleur et de l'éclat : côté éclairé crème et or, côté ombre ambre puis orange profond. Le prisme reste
//   lumineux même dans l'ombre (sa lumière propre). Les grains de la face arrière sont plus sombres
//   (profondeur). Étincelles : quelques grains épars de la silhouette prennent une teinte de feu (rouge
//   orangé à or), rappel de la décomposition de la lumière dans la palette chaude.
// - Respiration par un bruit lent (quelques pixels), plus ample pour le halo hors de la surface ; faisceau qui
//   monte, tourbillon de « thinking », bandes chaudes qui montent pour « answer », teinte rouge et
//   frémissement pour « alert ».
// - Panne (M9) : chaque éclat (cellule de Voronoï) tourne autour de son centre et s'écarte avec uShatter ;
//   à 0, il est exactement à sa place. Les grains proches d'une coupe portent la lueur rouge (uAlert, déjà
//   filtrée par le garde-fou des 3 clignements par seconde).
// - Pointeur : uPointer est le pointeur projeté dans le plan du prisme (face à la caméra) ; les grains
//   proches de la droite caméra-pointeur s'en écartent selon uPointerStrength (ressort calculé sur le
//   processeur ; 0 en mouvement réduit et en basse).
// - Entrée : à uReveal = 0 les grains sont dispersés autour du prisme et éteints ; ils convergent jusqu'à 1.
#include "./chunks/noise.glsl"
#include "./chunks/particle.glsl"
#include "./chunks/warm-light.glsl"

#define MAX_SHARDS 24

uniform float uTime;
uniform float uPixelRatio;
uniform float uSize;          // diamètre de base d'un grain (pixels CSS)
uniform float uGain;          // éclat par grain (réglé par niveau : plus de grains, moins d'éclat chacun)
uniform float uOpacity;
uniform float uReveal;
uniform float uGlow;          // éclat global (état + séquences + impulsion)
uniform float uHalfHeight;    // demi-hauteur du faisceau
uniform float uFlow;          // avance du faisceau (intégrée sur le processeur)
uniform float uBeam;          // éclat du faisceau
uniform float uBreath;        // amplitude de la respiration (unités du monde)
uniform float uPhase;         // horloge lente de la respiration (intégrée, figée en mouvement réduit)
uniform float uSwirl;         // amplitude du tourbillon (radians)
uniform float uSwirlPhase;
uniform float uSparkle;       // scintillement (thinking), 0 à 1
uniform float uWarm;          // lumière chaude qui monte (answer), 0 à 1
uniform float uRisePhase;
uniform float uRed;           // teinte d'alerte de l'état, 0 à 1
uniform float uShiver;        // frémissement de l'alerte, 0 à 1
uniform float uAlert;         // lueur rouge des coupes (panne), filtrée
uniform float uSpectral;      // dispersion spectrale à la silhouette, 0 à 1
uniform float uShatter;
uniform vec3 uShardCenter[MAX_SHARDS];
uniform vec4 uShardSpin[MAX_SHARDS];
uniform vec3 uShardDrift[MAX_SHARDS];
uniform vec3 uPointer;          // pointeur projeté dans le plan du prisme (monde)
uniform float uPointerStrength; // force (ressort : peut passer un peu sous 0 au retour)
uniform float uPointerRadius;
uniform float uSelfLight;     // lumière propre du prisme : part d'éclat gardée côté ombre
uniform vec3 uBeamColor;
uniform vec3 uWarmColor;
uniform vec3 uAlertColor;

attribute vec3 aNormal;
attribute float aRole;        // 0 surface, 1 arête, 2 faisceau, 3 grain en suspension
attribute float aSeed;
attribute float aEdge;        // proximité d'une arête : 1 sur l'arête, décroît vers l'intérieur des faces
attribute float aShard;
attribute float aCut;

varying vec3 vColor;
varying float vAlpha;
varying float vDiameter;

float hash11(float n) {
  return fract(sin(n * 91.3458) * 47453.5453);
}

vec3 rotateY(vec3 v, float a) {
  float c = cos(a);
  float s = sin(a);
  return vec3(c * v.x + s * v.z, v.y, -s * v.x + c * v.z);
}

// Rotation autour d'un axe unitaire (Rodrigues).
vec3 rotateAxis(vec3 v, vec3 axis, float angle) {
  float c = cos(angle);
  float s = sin(angle);
  return v * c + cross(axis, v) * s + axis * dot(axis, v) * (1.0 - c);
}

void main() {
  float isEdge = step(0.5, aRole) * (1.0 - step(1.5, aRole));
  float isBeam = step(1.5, aRole) * (1.0 - step(2.5, aRole));
  float isMote = step(2.5, aRole);
  float isShell = 1.0 - isBeam - isMote;

  vec3 p = position;
  vec3 n = aNormal;

  // Faisceau : les grains montent le long de l'axe et s'effacent aux deux bouts.
  float span = 2.0 * uHalfHeight;
  float beamY = mod(p.y + uHalfHeight + uFlow * (0.6 + aSeed * 0.8), span) - uHalfHeight;
  p.y = mix(p.y, beamY, isBeam);
  float beamEnds = 1.0 - smoothstep(0.7, 1.0, abs(p.y) / uHalfHeight);
  // Grains en suspension : lente dérive.
  p += isMote * 0.06 * vec3(
    sin(uPhase * 0.7 + aSeed * 40.0),
    sin(uPhase * 0.5 + aSeed * 17.0),
    cos(uPhase * 0.6 + aSeed * 29.0)
  );

  // Respiration : déplacement le long de la normale par un bruit lent ; le halo (grains d'arête hors de la
  // surface, aEdge < 1) respire plus amplement : le bord n'est jamais figé.
  float halo = isEdge * (1.0 - step(0.999, aEdge));
  float breath = valueNoise(p * 1.7 + vec3(0.0, uPhase * 0.3, uPhase * 0.17)) - 0.5;
  p += n * breath * uBreath * (1.0 + 1.8 * halo);

  // Réflexion : léger tourbillon autour de l'axe.
  float swirl = uSwirl * sin(p.y * 2.1 - uSwirlPhase);
  p = rotateY(p, swirl);
  n = rotateY(n, swirl);

  // Alerte : frémissement par grain (positions seulement, aucun éclat).
  float tick = floor(uTime * 18.0);
  vec3 jitter = vec3(
    hash11(aSeed * 13.1 + tick),
    hash11(aSeed * 7.7 + tick + 3.1),
    hash11(aSeed * 5.3 + tick + 7.9)
  ) - 0.5;
  p += jitter * uShiver * 0.009;

  // Panne : rotation de l'éclat autour de son centre, puis écartement.
  int s = int(aShard + 0.5);
  vec4 spin = uShardSpin[s];
  vec3 center = uShardCenter[s];
  float angle = spin.w * uShatter * (1.0 + 0.25 * sin(uTime * 0.7 + spin.w * 3.0));
  p = rotateAxis(p - center, spin.xyz, angle) + center
    + uShardDrift[s] * uShatter * (1.0 + 0.08 * sin(uTime * 0.9 + spin.w * 5.0));
  n = rotateAxis(n, spin.xyz, angle);

  // Entrée : convergence depuis un nuage plus large.
  float rk = clamp(uReveal * 1.45 - aSeed * 0.45, 0.0, 1.0);
  float reveal = 1.0 - (1.0 - rk) * (1.0 - rk) * (1.0 - rk);
  vec3 scatter = vec3(hash11(aSeed * 3.1), hash11(aSeed * 5.7), hash11(aSeed * 9.3)) - 0.5;
  p += (normalize(p + scatter * 1.6 + 1e-4) * (1.2 + aSeed * 2.4) + scatter) * (1.0 - reveal);

  vec4 world = modelMatrix * vec4(p, 1.0);

  // Pointeur : écart radial autour de la droite caméra-pointeur (tous les grains vus sous le pointeur).
  vec3 ray = normalize(uPointer - cameraPosition);
  vec3 rel = world.xyz - cameraPosition;
  vec3 perp = rel - dot(rel, ray) * ray;
  float dist = length(perp);
  float influence = exp(-(dist * dist) / (uPointerRadius * uPointerRadius));
  world.xyz += perp / max(dist, 1e-3) * influence * uPointerStrength * uPointerRadius * 0.55;

  gl_Position = projectionMatrix * viewMatrix * world;

  // Éclairage : forme dessinée par l'angle de vue (silhouette, arêtes), lumière directionnelle commune.
  vec3 nw = mat3(modelMatrix) * n;
  float nl = length(nw);
  float hasNormal = step(1e-4, nl);
  nw = nl > 1e-4 ? nw / nl : vec3(0.0, 0.0, 1.0);
  vec3 view = normalize(cameraPosition - world.xyz);
  float facing = dot(nw, view);
  float graze = 1.0 - abs(facing);
  float ndl = mix(0.35, dot(nw, uLightDir), hasNormal);
  float diffuse = wrapDiffuse(ndl, 0.3);
  float spec = pow(max(dot(nw, normalize(uLightDir + view)), 0.0), 16.0) * hasNormal;
  // Grain : la plupart des grains sont faibles, quelques-uns plus vifs (texture visible de près).
  float h = fract(aSeed * 91.73);
  float grain = 0.4 + 1.25 * h * h * h;
  // Silhouette : grains vus de profil (arêtes du contour, faces vues par la tranche).
  float rim = smoothstep(0.5, 1.0, graze);
  float edge = max(aEdge, isEdge);
  float form = 0.075 + 0.3 * edge * edge + 0.95 * rim * rim * (0.25 + 0.75 * edge);
  float lit = uSelfLight + (1.0 - uSelfLight) * diffuse;
  float light = isShell * grain * form * lit * (1.0 + 0.8 * spec);
  // Face arrière (vue à travers le prisme) : plus sombre, la profondeur se lit.
  light *= mix(1.0, 0.5, step(facing, 0.0) * hasNormal * isShell);
  // Couleur : rampe chaude selon la lumière ; arêtes et silhouette éclairées tirent vers le crème.
  float shade = clamp(0.1 + 0.85 * diffuse + 0.2 * edge * diffuse + 0.25 * spec, 0.0, 1.0);
  vec3 color = warmRamp(shade);

  // Étincelles : quelques grains épars de la silhouette prennent une teinte de feu (pas un liseré continu).
  float tinted = step(0.88, fract(aSeed * 53.17)) * isEdge * smoothstep(0.72, 0.95, graze);
  float hue = fract(aSeed * 7.31 + dot(world.xyz, vec3(0.21, 0.33, 0.17)));
  color = mix(color, mix(vec3(1.0, 0.22, 0.06), vec3(1.0, 0.78, 0.3), hue), uSpectral * tinted * 0.8);

  // Faisceau et grains en suspension.
  color = mix(color, uBeamColor, isBeam + isMote);
  light += isBeam * uBeam * beamEnds * grain * (1.6 + 0.6 * sin(uTime * 2.3 + aSeed * 31.0));
  light += isMote * 0.1 * grain;

  // Réponse : bandes chaudes qui montent de l'intérieur.
  float rise = 0.5 + 0.5 * sin(p.y * 3.4 - uRisePhase);
  color = mix(color, uWarmColor, uWarm * (0.3 + 0.55 * rise));
  light *= 1.0 + uWarm * (0.25 + 0.9 * rise) * (edge * 0.7 + (isShell - edge) * 0.2 + isBeam * 0.7 + isMote * 1.2);

  // Réflexion : scintillement de quelques grains.
  float sparkle = pow(hash11(aSeed * 61.7 + floor(uTime * 5.0 + aSeed * 5.0)), 14.0);
  light *= 1.0 + uSparkle * sparkle * 5.0;

  // Alerte : teinte rouge ; panne : lueur rouge le long des coupes.
  color = mix(color, uAlertColor, clamp(uRed * (0.45 + 0.4 * isEdge) + uAlert * aCut, 0.0, 1.0));
  light += uAlert * aCut * 0.8 * isShell;

  // Éclat global : surtout les arêtes, le faisceau et la suspension ; les faces restent un voile.
  light *= mix(1.0 + (uGlow - 1.0) * 0.35, uGlow, clamp(edge + isBeam + isMote, 0.0, 1.0));

  float alpha = reveal * uOpacity;
  float css = uSize * (0.8 + 0.4 * fract(aSeed * 7.13));
  vDiameter = particleDiameter(css, uPixelRatio, alpha);
  gl_PointSize = vDiameter + 1.0;
  vColor = color * light * uGain;
  vAlpha = alpha;
}

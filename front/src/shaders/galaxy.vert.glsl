// Étoiles de la galaxie : un seul Points pour tous les passages, les ancres de constellation et la poussière.
// Taille en pixels du tampon de dessin (le rapport de pixels est déjà dans uScale), plancher et plafond.
//
// M5 : une onde de choc (sphère de rayon uShockRadius autour de uShockOrigin, en coordonnées du monde)
// colore les étoiles qu'elle a dépassées selon leur distance réelle à la question (aDist) :
//   sous le seuil : chaud et brillant, d'autant plus que la distance est petite ;
//   au-delà du seuil : froid et terne ;
//   absente de `field` (aDist = 1, valeur par défaut) : terne.
// Le front de l'onde brille un instant en passant. Les K étoiles du top (aHit = rang 1..K) s'allument
// quand uIgnite dépasse leur rang ; uHighlight désigne le rang survolé.
// M4 : aBirth > 0 marque une étoile qui vient d'arriver ; elle n'apparaît que quand uBirth l'atteint,
// avec un éclat bref.
// M10 :
// - finale : les points désignés (aMorph = 1 + retard) migrent vers aTarget (coordonnées du monde, donc
//   insensibles à la rotation de la galaxie) quand uMorph va de 0 à 1 ; les autres s'estompent. À uMorph = 0,
//   chaque point est exactement à sa place ;
// - carte : uTypeMask (pdf, docx, txt) cache les types filtrés ; uFocus met en avant la constellation dont
//   les étoiles occupent les indices [uFocusRange.x, uFocusRange.y[ du tampon (contiguës par document) et
//   l'ancre d'indice uFocusRange.z (gl_VertexID, GLSL ES 3.00).
#include "./chunks/twinkle.glsl"

uniform float uTime;
uniform float uScale;      // pixels par unité du monde à distance 1 : hauteur du tampon / (2 tan(fov / 2))
uniform float uSize;       // taille de base d'une étoile, en unités du monde
uniform float uPixelRatio;
uniform float uTwinkle;    // 0 : immobile, 1 : scintillement
uniform float uOpacity;    // apparition globale
uniform float uBrightness;
uniform float uField;      // 0 : couleurs de type ; 1 : distances de la question (derrière l'onde)
uniform float uThreshold;  // seuil de distance (RAG_MAX_DISTANCE)
uniform vec3 uShockOrigin; // centre de l'onde (monde)
uniform float uShockRadius;
uniform float uShockWidth;
uniform float uShockGlow;  // éclat du front de l'onde
uniform float uHitBoost;   // éclat ajouté aux étoiles du top-K
uniform float uIgnite;     // rangs allumés (1 : le premier ; fractionnaire : allumage en cours)
uniform float uHighlight;  // rang survolé (0 : aucun)
uniform float uBirth;      // nouvelles étoiles : seuil d'apparition (0 : cachées, 1 : toutes là)
uniform float uMorph;      // finale : 0 à sa place, 1 sur le logo
uniform vec3 uTypeMask;    // types visibles (pdf, docx, txt), 0 à 1
uniform float uFocus;      // mise en avant d'une constellation, 0 à 1
uniform vec3 uFocusRange;  // [début, fin[ des étoiles du document, indice de son ancre
uniform vec3 uColors[4];   // pdf, docx, txt, poussière
uniform vec3 uFarColor;    // froid (au-delà du seuil)
uniform vec3 uNearColor;   // chaud (sous le seuil)

attribute float aType;
attribute float aSeed;
attribute float aSize;
attribute float aDist;
attribute float aHit;
attribute float aBirth;
attribute vec3 aTarget;    // finale : point du logo (monde)
attribute float aMorph;    // finale : 0 hors du logo, 1 + retard (0 à 1) sinon

varying vec3 vColor;
varying float vAlpha;

const float MORPH_SPREAD = 0.6;

void main() {
  vec4 worldPosition = modelMatrix * vec4(position, 1.0);

  // Finale : départ échelonné (aMorph - 1), trajet courbé par un écart semé qui s'annule aux deux bouts.
  float assigned = step(0.5, aMorph);
  float morph = clamp(uMorph * (1.0 + MORPH_SPREAD) - (aMorph - 1.0) * MORPH_SPREAD, 0.0, 1.0) * assigned;
  morph = morph * morph * (3.0 - 2.0 * morph);
  vec3 swirl = vec3(sin(aSeed * 41.0), cos(aSeed * 23.0), sin(aSeed * 67.0 + 1.3));
  worldPosition.xyz = mix(worldPosition.xyz, aTarget, morph) + swirl * (sin(morph * 3.14159265) * 1.4);

  vec4 mvPosition = viewMatrix * worldPosition;
  float depth = -mvPosition.z;

  vec3 color = uColors[int(aType + 0.5)];
  float dust = step(2.5, aType);
  float anchor = step(2.0, aSize);

  // Carte : types filtrés (la poussière reste), constellation mise en avant.
  vec3 typeOneHot = vec3(equal(vec3(floor(aType + 0.5)), vec3(0.0, 1.0, 2.0)));
  float shown = mix(dot(uTypeMask, typeOneHot), 1.0, dust);
  float vid = float(gl_VertexID);
  float inFocus = step(uFocusRange.x, vid) * (1.0 - step(uFocusRange.y, vid));
  inFocus = max(inFocus, 1.0 - step(0.5, abs(vid - uFocusRange.z)));

  float light = (0.55 + 0.45 * fract(aSeed * 7.31)) * twinkle(aSeed, uTime, uTwinkle);
  light *= mix(1.0, 0.45, dust) * mix(1.0, 0.6, anchor);

  // Onde : 1 derrière le front (déjà passée), 0 devant ; éclat gaussien sur le front.
  float r = distance(worldPosition.xyz, uShockOrigin);
  float width = max(uShockWidth, 0.001);
  float passed = 1.0 - smoothstep(uShockRadius - width, uShockRadius, r);
  float front = exp(-pow((r - uShockRadius) / width, 2.0)) * uShockGlow * (1.0 - dust * 0.7);

  // Classes de distance. heat : 1 sous le seuil (avec une marge de 0,06), environ 0,75 au seuil,
  // 0 au-delà de seuil + 0,12.
  float absent = step(0.999, aDist);
  float heat = 1.0 - smoothstep(uThreshold - 0.06, uThreshold + 0.12, aDist);
  vec3 warm = mix(color, uNearColor, 0.55);
  vec3 distColor = mix(uFarColor * 0.9, warm, heat);
  distColor = mix(distColor, uColors[3] * 0.7, absent);
  float distLight = mix(mix(0.3, 2.6, heat * heat), 0.12, absent);

  float field = uField * passed;
  color = mix(color, distColor, field);
  light *= mix(1.0, distLight, field);
  light += front * 2.2 * uField;
  color = mix(color, uNearColor, clamp(front, 0.0, 1.0) * 0.6);

  // Top-K : allumage par rang, survol.
  float hit = step(0.5, aHit) * clamp(uIgnite - aHit + 1.0, 0.0, 1.0);
  float highlight = hit * (1.0 - step(0.5, abs(aHit - uHighlight)));
  light += hit * uHitBoost + highlight * 1.4;
  color = mix(color, uNearColor, highlight * 0.5);

  // Nouvelles étoiles (M4) : cachées tant que uBirth ne les a pas atteintes, éclat à l'arrivée.
  float born = step(0.0001, aBirth);
  float visible = 1.0 - born * (1.0 - step(aBirth, uBirth));
  float flash = born * visible * (1.0 - smoothstep(0.0, 0.08, uBirth - aBirth));
  light = light * visible + flash * 2.2;

  // Carte : filtre et mise en avant ; finale : points du logo plus chauds, les autres s'estompent.
  light *= shown * mix(1.0, mix(0.3, 1.8, inFocus), uFocus * (1.0 - dust));
  light *= (1.0 - uMorph * (1.0 - assigned) * 0.92) * (1.0 + morph * 0.35);
  color = mix(color, uNearColor, morph * 0.45);

  float px = uSize * aSize * (1.0 + hit * 0.8 + highlight * 0.7 + flash * 1.2) * uScale / max(depth, 0.1);
  px *= mix(0.35, 1.0, shown) * (1.0 + uFocus * inFocus * (1.0 - dust) * 0.4);
  float minPx = 1.5 * uPixelRatio;
  float fade = clamp(px / minPx, 0.0, 1.0);
  px = clamp(px, minPx, 40.0 * uPixelRatio) * visible;

  vColor = color * uBrightness;
  vAlpha = light * fade * smoothstep(0.8, 3.0, depth) * uOpacity;
  gl_PointSize = px;
  gl_Position = projectionMatrix * mvPosition;
}

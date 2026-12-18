// Galaxie : un seul Points pour les étoiles (une par passage), les ancres des documents (non dessinées), les
// nébuleuses des documents, la poussière qui les relie et l'orbe qui englobe la scène. Particules fines et
// nettes : diamètre en pixels CSS (rapport de pixels compris), légère perspective.
//
// Règle « tout ce qui est montré est vrai » : seules les étoiles (aKind = 0) portent la teinte du type et la
// coloration par distance ; le décor (nébuleuses, poussière, orbe) reste dans la palette neutre du prisme.
// Même facture que le prisme : les grains d'une surface (nébuleuse, orbe) vus de profil brillent et sont
// blancs, vus de face ils s'éteignent et virent au bleu-vert, donc la silhouette est dessinée par la densité
// et l'intérieur reste presque vide. Le voile intérieur (grains sans normale) et la poussière ont une lumière
// faible et égale. Respiration : bruit lent le long de la normale (bord jamais figé, jamais parfaitement net).
// Fondu atmosphérique : le décor plus loin que le centre de la galaxie (le prisme) faiblit et refroidit.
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
// - carte : uTypeMask (pdf, docx, txt) cache les types filtrés ; uFocus met en avant le document d'indice
//   uFocusDoc (aDoc : indice du document de l'étoile, de l'ancre ou du grain de nébuleuse).
// Entrée : à uReveal = 0 les points sont dispersés plus loin et éteints ; ils convergent jusqu'à 1.
// Voile de lecture (page « side » en grand écran) : le décor et les étoiles au repos s'atténuent
// progressivement à gauche du bord de la zone de la scène (uVeilEdge), sous la colonne de l'interface.
#include "./chunks/twinkle.glsl"
#include "./chunks/noise.glsl"
#include "./chunks/particle.glsl"

uniform float uTime;
uniform float uPhase;      // horloge lente de la respiration du décor (figée en mouvement réduit)
uniform float uSize;       // multiplicateur des diamètres (niveau)
uniform float uRefDepth;   // profondeur où le diamètre vaut aSize
uniform float uPixelRatio;
uniform float uTwinkle;    // 0 : immobile, 1 : scintillement
uniform float uOpacity;    // apparition globale
uniform float uBrightness;
uniform float uDecor;      // éclat des nébuleuses, de la poussière et de l'orbe (niveau)
uniform vec2 uFade;        // fondu atmosphérique : profondeur depuis le centre de la galaxie (début, fin)
uniform float uReveal;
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
uniform float uFocus;      // mise en avant d'un document, 0 à 1
uniform float uFocusDoc;   // indice du document mis en avant (-10 : aucun)
uniform float uVeil;       // voile de lecture : force, 0 à 1 (0 : aucun voile)
uniform float uVeilEdge;   // bord gauche de la zone de la scène (x de l'image, -1 à 1)
uniform vec3 uColors[3];   // pdf, docx, txt
uniform vec3 uStarColor;   // lumière d'une étoile, avant la teinte du type
uniform vec3 uDustColor;   // gris bleuté terne d'une étoile absente de `field`
uniform vec3 uFaceColor;   // décor : bleu-vert de l'intérieur (comme les faces du prisme)
uniform vec3 uRimColor;    // décor : blanc de la silhouette (comme les arêtes du prisme)
uniform vec3 uDeepColor;   // décor lointain : bleu-vert profond
uniform vec3 uFarColor;    // froid (au-delà du seuil)
uniform vec3 uNearColor;   // chaud (sous le seuil)

attribute float aType;     // 0 pdf, 1 docx, 2 txt (étoiles, ancres, nébuleuses) ; 3 poussière et orbe
attribute float aKind;     // 0 étoile, 1 ancre, 2 nébuleuse, 3 poussière, 4 orbe
attribute float aDoc;      // indice du document (-1 : poussière et orbe)
attribute float aSeed;
attribute float aSize;     // diamètre (pixels CSS) à uRefDepth
attribute vec3 aNormal;    // nébuleuse et orbe : normale de la surface (nulle pour le voile intérieur)
attribute float aDist;
attribute float aHit;
attribute float aBirth;
attribute vec3 aTarget;    // finale : point du logo (monde)
attribute float aMorph;    // finale : 0 hors du logo, 1 + retard (0 à 1) sinon

varying vec3 vColor;
varying float vAlpha;
varying float vDiameter;
varying float vSprite;
varying float vHalo;

const float MORPH_SPREAD = 0.6;

void main() {
  float isStar = 1.0 - step(0.5, aKind);
  float isAnchor = step(0.5, aKind) * (1.0 - step(1.5, aKind));
  float isNebula = step(1.5, aKind) * (1.0 - step(2.5, aKind));
  float isDust = step(2.5, aKind) * (1.0 - step(3.5, aKind));
  float isOrb = step(3.5, aKind);
  float ambient = isDust + isOrb;   // décor sans document : toujours visible, jamais mis en avant
  float decor = isNebula + ambient;

  // Respiration du décor : bruit lent le long de la normale (surfaces seulement), plus ample et plus lent pour
  // l'orbe. Quelques pixels à l'écran.
  float surface = step(0.25, dot(aNormal, aNormal));
  vec3 noiseAt = position * mix(1.4, 0.3, isOrb) + vec3(0.0, uPhase * 0.2, uPhase * 0.13);
  float breath = valueNoise(noiseAt) - 0.5;
  vec3 local = position + aNormal * breath * mix(0.07, 0.16, isOrb) * surface;
  vec4 worldPosition = modelMatrix * vec4(local, 1.0);

  // Entrée : convergence depuis plus loin.
  float rk = clamp(uReveal * 1.4 - aSeed * 0.4, 0.0, 1.0);
  float reveal = 1.0 - (1.0 - rk) * (1.0 - rk) * (1.0 - rk);
  worldPosition.xyz *= 1.0 + (1.0 - reveal) * (0.35 + aSeed * 0.5);

  // Finale : départ échelonné (aMorph - 1), trajet courbé par un écart semé qui s'annule aux deux bouts.
  float assigned = step(0.5, aMorph);
  float morph = clamp(uMorph * (1.0 + MORPH_SPREAD) - (aMorph - 1.0) * MORPH_SPREAD, 0.0, 1.0) * assigned;
  morph = morph * morph * (3.0 - 2.0 * morph);
  vec3 swirl = vec3(sin(aSeed * 41.0), cos(aSeed * 23.0), sin(aSeed * 67.0 + 1.3));
  worldPosition.xyz = mix(worldPosition.xyz, aTarget, morph) + swirl * (sin(morph * 3.14159265) * 1.4);

  vec4 mvPosition = viewMatrix * worldPosition;
  float depth = -mvPosition.z;

  // Carte : types filtrés (poussière et orbe restent), document mis en avant.
  vec3 typeOneHot = vec3(equal(vec3(floor(aType + 0.5)), vec3(0.0, 1.0, 2.0)));
  float shown = mix(dot(uTypeMask, typeOneHot), 1.0, ambient);
  float inFocus = 1.0 - step(0.5, abs(aDoc - uFocusDoc));

  // Décor : grains d'une surface vus de profil (silhouette) blancs et lumineux, vus de face bleu-vert et presque
  // éteints. Quelques grains plus vifs que les autres (texture visible de près, comme le prisme).
  vec3 nw = mat3(modelMatrix) * aNormal;
  vec3 view = normalize(cameraPosition - worldPosition.xyz);
  float graze = 1.0 - abs(dot(nw, view));
  float rim = pow(graze, 1.7) * surface;
  float h = fract(aSeed * 91.73);
  float grain = 0.6 + 0.8 * h * h * h;
  float nebulaLight = grain * mix(0.012, 0.006 + 0.25 * rim, surface);
  float dustLight = grain * 0.095;
  float orbEdge = smoothstep(0.55, 1.0, graze);
  float orbLight = grain * (0.0008 + 0.038 * orbEdge * orbEdge * orbEdge);
  float whiten = mix(0.12, smoothstep(0.5, 0.95, graze), surface);
  vec3 decorColor = mix(uFaceColor, uRimColor, whiten);

  // Couleur : étoiles teintées légèrement par leur type ; décor dans la palette du prisme.
  vec3 typeColor = uColors[int(clamp(aType, 0.0, 2.0) + 0.5)];
  vec3 color = mix(decorColor, mix(uStarColor, typeColor, 0.55), isStar);
  float light = isStar * (0.42 + 0.5 * fract(aSeed * 7.31)) * twinkle(aSeed, uTime, uTwinkle)
    + (isNebula * nebulaLight + isDust * dustLight + isOrb * orbLight) * uDecor;

  // Fondu atmosphérique : profondeur comptée depuis le centre de la galaxie (le prisme). Le décor lointain
  // faiblit et vire au bleu-vert profond ; les étoiles lointaines faiblissent un peu (elles restent lisibles).
  float center = length(cameraPosition - modelMatrix[3].xyz);
  float atmos = smoothstep(uFade.x, uFade.y, depth - center);
  color = mix(color, uDeepColor, atmos * 0.7 * decor);
  light *= mix(1.0, mix(0.5, 0.28, decor), atmos);

  // Onde : 1 derrière le front (déjà passée), 0 devant ; éclat gaussien sur le front.
  float r = distance(worldPosition.xyz, uShockOrigin);
  float width = max(uShockWidth, 0.001);
  float passed = 1.0 - smoothstep(uShockRadius - width, uShockRadius, r);
  // Le décor ne reçoit qu'un reflet du front (des dizaines de milliers de grains : il deviendrait un voile).
  float front = exp(-pow((r - uShockRadius) / width, 2.0)) * uShockGlow * mix(1.0, mix(0.035, 0.006, isOrb), decor);

  // Classes de distance (étoiles seulement). heat : 1 sous le seuil (avec une marge de 0,06), environ 0,75
  // au seuil, 0 au-delà de seuil + 0,12.
  float absent = step(0.999, aDist);
  float heat = 1.0 - smoothstep(uThreshold - 0.06, uThreshold + 0.12, aDist);
  vec3 warm = mix(typeColor, uNearColor, 0.6);
  vec3 distColor = mix(uFarColor * 0.85, warm, heat);
  distColor = mix(distColor, uDustColor, absent);
  float distLight = mix(mix(0.32, 2.4, heat * heat), 0.16, absent);

  float field = uField * passed;
  color = mix(color, distColor, field * isStar);
  light *= mix(1.0, distLight, field * isStar);
  // Pendant la question, le décor recule : les étoiles portent l'information.
  light *= 1.0 - 0.55 * field * decor;
  light += front * 1.6 * uField;
  color = mix(color, uNearColor, clamp(front, 0.0, 1.0) * 0.5);

  // Top-K : allumage par rang, survol.
  float hit = step(0.5, aHit) * clamp(uIgnite - aHit + 1.0, 0.0, 1.0);
  float highlight = hit * (1.0 - step(0.5, abs(aHit - uHighlight)));
  light += hit * uHitBoost + highlight * 1.4;
  color = mix(color, uNearColor, highlight * 0.5);

  // Nouvelles étoiles (M4) : cachées tant que uBirth ne les a pas atteintes, éclat à l'arrivée.
  float born = step(0.0001, aBirth);
  float visible = 1.0 - born * (1.0 - step(aBirth, uBirth));
  float flash = born * visible * (1.0 - smoothstep(0.0, 0.08, uBirth - aBirth));
  light = light * visible + flash * 2.0;

  // Carte : filtre et mise en avant ; finale : points du logo plus chauds, les autres s'estompent.
  light *= shown * mix(1.0, mix(0.25, 1.8, inFocus), uFocus * (1.0 - ambient));
  light *= (1.0 - uMorph * (1.0 - assigned) * 0.92) * (1.0 + morph * 0.6);
  color = mix(color, uNearColor, morph * 0.45);

  // Points qui frôlent la caméra : effacés (le décor plus tôt : une nébuleuse trop proche ne devient pas une
  // tache devant l'interface).
  float fade = smoothstep(0.6, 2.6, depth) * mix(1.0, smoothstep(2.0, 5.5, depth), decor);

  // Diamètre : constant à l'écran, légère perspective ; les étoiles allumées grandissent.
  float css = aSize * uSize * clamp(uRefDepth / max(depth, 0.1), 0.8, 1.12);
  css *= 1.0 + hit * 0.9 + highlight * 0.6 + flash * 1.1;
  css *= mix(0.4, 1.0, shown) * (1.0 + uFocus * inFocus * isStar * 0.35);
  float alpha = fade * uOpacity * reveal * visible * (1.0 - isAnchor);
  float diameter = particleDiameter(css, uPixelRatio, alpha);
  // Halo doux autour des étoiles allumées, survolées ou qui arrivent (pas de flou ailleurs).
  float halo = clamp(hit * 0.8 + highlight + flash, 0.0, 1.0) * isStar;

  // Voile de lecture : rampe en x de l'image, de uVeilEdge - 0,26 (voile plein, sous la colonne) à
  // uVeilEdge (aucun voile : la zone de la scène reste entière). Le décor s'efface davantage que les étoiles.
  vec4 clip = projectionMatrix * mvPosition;
  float ndcX = clip.x / max(clip.w, 1e-4);
  float side = 1.0 - smoothstep(uVeilEdge - 0.26, uVeilEdge, ndcX);
  float keep = clamp(hit + highlight + flash, 0.0, 1.0);
  // Force du voile : suit le cadrage (fondu, aucun saut en passant d'une page « side » à une autre).
  float veil = uVeil * side * mix(0.92, 0.55 * (1.0 - 0.5 * uField), isStar) * (1.0 - keep);

  vColor = color * light * uBrightness * (1.0 - veil);
  vAlpha = alpha;
  vDiameter = diameter;
  vHalo = halo;
  vSprite = diameter * (1.0 + 3.0 * halo) + 1.0;
  gl_PointSize = vSprite;
  // Ancres : jamais dessinées (hors du volume de vue).
  gl_Position = isAnchor > 0.5 ? vec4(0.0, 0.0, 2.0, 1.0) : clip;
}

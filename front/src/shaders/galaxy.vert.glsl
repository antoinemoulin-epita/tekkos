// Galaxie : un seul Points pour les étoiles (une par passage), les ancres des documents (non dessinées), les
// grains de la ceinture (courant de l'anneau, posé sur la surface de l'orbe), le halo et l'orbe héros.
// Particules fines et nettes : diamètre en pixels CSS (rapport de pixels compris), légère perspective.
//
// Éclairage (world/light.js, chunks/warm-light.glsl) : une lumière directionnelle unique ; la normale d'un
// point est la direction depuis le centre de l'orbe. Diffus à peine enveloppé et franc, rehaut étroit sur le
// bord éclairé (un liseré crème fin), léger reflet large ; la couleur suit la rampe chaude (crème, or, ambre,
// orange profond, braise). Côté ombre : noir, à part quelques grains de braise épars. Orbe : face arrière
// presque éteinte (il paraît plein), face avant légère, silhouette éclairée dense et nette. Ce qui passe
// derrière l'orbe (moitié arrière de la ceinture, halo) est voilé par lui.
//
// Règle « tout ce qui est montré est vrai » : seules les étoiles (aKind = 0) portent la teinte du type et la
// coloration par distance ; le décor (bande, halo, orbe) reste dans la rampe chaude neutre.
//
// M5 : une onde de choc (sphère de rayon uShockRadius autour de uShockOrigin, en coordonnées du monde)
// colore les étoiles qu'elle a dépassées selon leur distance réelle à la question (aDist) :
//   sous le seuil : chaud et brillant, d'autant plus que la distance est petite ;
//   au-delà du seuil : gris ardoise terne ;
//   absente de `field` (aDist = 1, valeur par défaut) : terne.
// Le front de l'onde brille un instant en passant et allume la bande (l'onde court le long de l'anneau). Les
// K étoiles du top (aHit = rang 1..K) s'allument en blanc chaud quand uIgnite dépasse leur rang ; uHighlight
// désigne le rang survolé.
// M4 : aBirth > 0 marque une étoile qui vient d'arriver ; elle n'apparaît que quand uBirth l'atteint,
// avec un éclat bref. Relayout : les étoiles glissent le long de l'anneau, de aFrom à leur place, quand
// uRelayout va de 0 à 1.
// M10 :
// - finale : les points désignés (aMorph = 1 + retard) migrent vers aTarget (coordonnées du monde, donc
//   insensibles à la rotation de la galaxie) quand uMorph va de 0 à 1 ; les autres s'estompent. À uMorph = 0,
//   chaque point est exactement à sa place ;
// - carte : uTypeMask (pdf, docx, txt) cache les types filtrés ; uFocus met en avant le document d'indice
//   uFocusDoc (aDoc : indice du document de l'étoile ou de l'ancre).
// Entrée : à uReveal = 0 les points sont dispersés plus loin et éteints ; ils convergent jusqu'à 1.
// Pointeur : les grains de décor proches de la droite caméra-pointeur s'en écartent (uPointerStrength, ressort
// calculé sur le processeur) ; jamais les étoiles.
// Voile de lecture (page « side » en grand écran) : le décor et les étoiles au repos s'atténuent
// progressivement à gauche du bord de la zone de la scène (uVeilEdge), sous la colonne de l'interface.
#include "./chunks/twinkle.glsl"
#include "./chunks/noise.glsl"
#include "./chunks/particle.glsl"
#include "./chunks/warm-light.glsl"

uniform float uTime;
uniform float uPhase;      // horloge lente (respiration, courant de la bande ; figée en mouvement réduit)
uniform float uSize;       // multiplicateur des diamètres (niveau)
uniform float uRefDepth;   // profondeur où le diamètre vaut aSize
uniform float uPixelRatio;
uniform float uTwinkle;    // 0 : immobile, 1 : scintillement
uniform float uOpacity;    // apparition globale
uniform float uBrightness;
uniform float uDecor;      // éclat de l'orbe, de la bande et du halo (niveau)
uniform float uReveal;
uniform float uRelayout;   // glissement des étoiles : 0 à leur ancienne place (aFrom), 1 en place
uniform float uOrbRadius;  // rayon de l'orbe (monde)
uniform vec3 uRingAxis;    // axe de l'anneau (repère de la galaxie)
uniform vec3 uRingX;       // axes du plan de l'anneau (angle 0 et π/2)
uniform vec3 uRingZ;
uniform vec3 uWave;        // ondulation de la ceinture : amplitude, ondulations par tour, phase
uniform vec3 uPointer;          // pointeur projeté dans le plan de l'orbe (monde)
uniform float uPointerStrength; // force (ressort : peut passer un peu sous 0 au retour)
uniform float uPointerRadius;
uniform float uField;      // 0 : couleurs de type ; 1 : distances de la question (derrière l'onde)
uniform float uThreshold;  // seuil de distance (RAG_MAX_DISTANCE)
uniform vec3 uShockOrigin; // centre de l'onde (monde)
uniform float uShockRadius;
uniform float uShockWidth;
uniform float uShockGlow;  // éclat du front de l'onde
uniform float uShockLight; // lumière propre du front, sans coloration par distance (M4 : ondulation)
uniform float uHitBoost;   // éclat ajouté aux étoiles du top-K
uniform float uStarGain;   // éclat par étoile selon leur nombre (grande galaxie : moins par étoile)
uniform float uIgnite;     // rangs allumés (1 : le premier ; fractionnaire : allumage en cours)
uniform float uHighlight;  // rang survolé (0 : aucun)
uniform float uBirth;      // nouvelles étoiles : seuil d'apparition (0 : cachées, 1 : toutes là)
uniform float uMorph;      // finale : 0 à sa place, 1 sur le logo
uniform vec3 uTypeMask;    // types visibles (pdf, docx, txt), 0 à 1
uniform float uFocus;      // mise en avant d'un document, 0 à 1
uniform float uFocusDoc;   // indice du document mis en avant (-10 : aucun)
uniform float uVeil;       // voile de lecture : force, 0 à 1 (0 : aucun voile)
uniform float uVeilEdge;   // bord gauche de la zone de la scène (x de l'image, -1 à 1)
uniform vec3 uColors[3];   // teintes de type : pdf, docx, txt
uniform vec3 uFarColor;    // terne (au-delà du seuil)
uniform vec3 uNearColor;   // blanc chaud (sous le seuil, top-K)

attribute float aType;     // 0 pdf, 1 docx, 2 txt (étoiles, ancres) ; 3 décor
attribute float aKind;     // 0 étoile, 1 ancre, 2 bande, 3 halo, 4 orbe
attribute float aDoc;      // indice du document (-1 : décor)
attribute float aSeed;
attribute float aSize;     // diamètre (pixels CSS) à uRefDepth
attribute float aDist;
attribute float aHit;
attribute float aBirth;
attribute vec3 aFrom;      // relayout : ancienne place (repère de la galaxie)
attribute vec3 aTarget;    // finale : point du logo (monde)
attribute float aMorph;    // finale : 0 hors du logo, 1 + retard (0 à 1) sinon

varying vec3 vColor;
varying float vAlpha;
varying float vDiameter;
varying float vSprite;
varying float vHalo;

const float MORPH_SPREAD = 0.6;

// Rotation autour d'un axe unitaire (Rodrigues).
vec3 rotateAxis(vec3 v, vec3 axis, float angle) {
  float c = cos(angle);
  float s = sin(angle);
  return v * c + cross(axis, v) * s + axis * dot(axis, v) * (1.0 - c);
}

// Hauteur de la ligne médiane de la ceinture à l'angle du point (layout.js, waveLift).
float beltWave(vec3 p) {
  return uWave.x * sin(uWave.y * atan(dot(p, uRingZ), dot(p, uRingX)) + uWave.z);
}

// Glissement le long de l'anneau (relayout) : de `a` à `b` en tournant autour de l'axe de l'anneau (pas en
// ligne droite, qui traverserait l'orbe), rayon et hauteur interpolés. a = b : point inchangé.
vec3 arcBlend(vec3 a, vec3 b, float k) {
  vec3 ax = uRingAxis;
  float ha = dot(a, ax);
  float hb = dot(b, ax);
  vec3 pa = a - ax * ha;
  vec3 pb = b - ax * hb;
  float angle = atan(dot(cross(pa, pb), ax), dot(pa, pb) + 1e-9);
  vec3 dir = rotateAxis(pa, ax, angle * k);
  float ra = length(pa);
  float rb = length(pb);
  return dir * (mix(ra, rb, k) / max(ra, 1e-5)) + ax * mix(ha, hb, k);
}

void main() {
  float isStar = 1.0 - step(0.5, aKind);
  float isAnchor = step(0.5, aKind) * (1.0 - step(1.5, aKind));
  float isBand = step(1.5, aKind) * (1.0 - step(2.5, aKind));
  float isHalo = step(2.5, aKind) * (1.0 - step(3.5, aKind));
  float isOrb = step(3.5, aKind);
  float decor = isBand + isHalo + isOrb;

  // Étoiles : glissement vers la nouvelle disposition. Ceinture : les grains coulent lentement le long de
  // l'anneau, chacun à sa vitesse, en suivant l'ondulation de la ligne médiane. Respiration : bruit lent le
  // long du rayon (orbe : un pixel ; halo : plus ample).
  vec3 local = arcBlend(aFrom, position, uRelayout);
  float flow = uPhase * (0.018 + 0.03 * fract(aSeed * 13.7));
  vec3 flowed = rotateAxis(local, uRingAxis, flow);
  flowed += uRingAxis * (beltWave(flowed) - beltWave(local));
  local = mix(local, flowed, isBand);
  vec3 radial = normalize(local + vec3(1e-5));
  float breath = valueNoise(local * 0.8 + vec3(0.0, uPhase * 0.11, uPhase * 0.07)) - 0.5;
  local += radial * breath * (isOrb * 0.016 + isHalo * 0.24 + isBand * 0.03);
  vec4 worldPosition = modelMatrix * vec4(local, 1.0);
  vec3 center = modelMatrix[3].xyz;

  // Entrée : convergence depuis plus loin.
  float rk = clamp(uReveal * 1.4 - aSeed * 0.4, 0.0, 1.0);
  float reveal = 1.0 - (1.0 - rk) * (1.0 - rk) * (1.0 - rk);
  worldPosition.xyz = center + (worldPosition.xyz - center) * (1.0 + (1.0 - reveal) * (0.35 + aSeed * 0.5));

  // Pointeur : écart radial autour de la droite caméra-pointeur (décor seulement).
  vec3 ray = normalize(uPointer - cameraPosition);
  vec3 rel = worldPosition.xyz - cameraPosition;
  vec3 perp = rel - dot(rel, ray) * ray;
  float pd = length(perp);
  float influence = exp(-(pd * pd) / (uPointerRadius * uPointerRadius)) * decor;
  worldPosition.xyz += perp / max(pd, 1e-3) * influence * uPointerStrength * uPointerRadius * 0.5;

  // Éclairage (avant la finale : la lumière reste celle de la place d'origine).
  vec3 n = normalize(worldPosition.xyz - center + vec3(1e-5));
  vec3 view = normalize(cameraPosition - worldPosition.xyz);
  float ndl = dot(n, uLightDir);
  float facing = dot(n, view);
  float graze = 1.0 - abs(facing);
  // Diffus à peine enveloppé, puis resserré : le terminateur est franc, l'ombre tombe au noir.
  float diffuse = wrapDiffuse(ndl, 0.12);
  float lit = pow(diffuse, 1.4);
  // Liseré : seulement les derniers pour cent du rayon à l'écran (|facing| < 0,17), du côté éclairé.
  float limb = smoothstep(0.83, 1.0, graze);
  float rim = limb * limb * smoothstep(0.0, 0.45, ndl);
  float spec = pow(max(dot(n, normalize(uLightDir + view)), 0.0), 8.0);
  // Grain : la plupart des grains sont faibles, quelques-uns plus vifs (texture visible de près).
  float h = fract(aSeed * 91.73);
  float grain = 0.55 + 0.9 * h * h * h;
  // Braises : quelques grains épars gardent une lueur sombre dans l'ombre et au terminateur.
  float ember = step(0.95, fract(aSeed * 37.13)) * (1.0 - smoothstep(0.0, 0.3, ndl)) * smoothstep(-0.8, -0.15, ndl);

  // Orbe : face arrière presque éteinte, face avant légère, liseré éclairé dense et fin.
  float back = mix(0.04, 1.0, smoothstep(-0.15, 0.04, facing));
  float face = smoothstep(0.1, 0.95, graze);
  float faceOn = mix(0.24, 1.0, face * face);
  float orbLight = grain * back * (faceOn * (0.38 * lit + 0.08 * spec) + 1.15 * rim) + ember * 0.09 * back;
  // Crème au liseré, or sur la face éclairée, ambre puis orange vers le terminateur, braise dans l'ombre.
  vec3 emberColor = warmRamp(0.2);
  vec3 orbColor = warmRamp(clamp(0.06 + diffuse * mix(0.7, 0.88, graze) + 0.55 * rim + 0.1 * spec, 0.0, 1.0));
  orbColor = mix(orbColor, emberColor, ember * (1.0 - smoothstep(0.0, 0.3, diffuse)));
  // Ceinture : grains plus brillants et plus épars que l'orbe ; éteinte dans l'ombre comme lui.
  float bandLight = grain * (0.004 + 1.25 * pow(diffuse, 1.3) + 0.3 * spec) + ember * 0.08;
  vec3 bandColor = warmRamp(clamp(0.1 + 0.95 * diffuse + 0.1 * spec, 0.0, 1.0));
  bandColor = mix(bandColor, emberColor, ember * (1.0 - smoothstep(0.0, 0.3, diffuse)));
  // Halo : très faible, respire lentement (éclat semé) ; éteint dans l'ombre.
  float haloBreath = 0.65 + 0.35 * sin(uPhase * 0.5 + aSeed * 40.0);
  float haloLight = grain * haloBreath * (0.0008 + 0.065 * lit);
  vec3 haloColor = warmRamp(clamp(0.1 + 0.85 * diffuse, 0.0, 1.0));
  // Étoiles : plus brillantes que le décor, légère teinte de type ; côté ombre, plus sombres mais visibles.
  vec3 typeColor = uColors[int(clamp(aType, 0.0, 2.0) + 0.5)];
  // Teinte plus discrète dans une grande galaxie (uStarGain bas) : la ceinture reste dans la palette chaude.
  vec3 starColor = mix(warmRamp(0.25 + 0.75 * diffuse), typeColor, mix(0.26, 0.38, uStarGain));
  float starLight = (0.36 + 0.4 * fract(aSeed * 7.31)) * twinkle(aSeed, uTime, uTwinkle) * mix(0.14, 1.0, diffuse) * uStarGain;

  vec3 color = starColor * isStar + bandColor * isBand + haloColor * isHalo + orbColor * isOrb;
  float light = isStar * starLight + (isBand * bandLight + isHalo * haloLight + isOrb * orbLight) * uDecor;

  // Derrière l'orbe (vu de la caméra) : la droite caméra-point passe dans l'orbe avant d'atteindre le point.
  vec3 toPoint = worldPosition.xyz - cameraPosition;
  float lenPoint = length(toPoint);
  vec3 dirPoint = toPoint / max(lenPoint, 1e-4);
  vec3 oc = center - cameraPosition;
  float tc = dot(oc, dirPoint);
  float dc = length(oc - dirPoint * tc);
  float behind = step(tc, lenPoint) * (1.0 - smoothstep(uOrbRadius * 0.9, uOrbRadius * 1.01, dc)) * (1.0 - isOrb);

  // Finale : départ échelonné (aMorph - 1), trajet courbé par un écart semé qui s'annule aux deux bouts.
  float assigned = step(0.5, aMorph);
  float morph = clamp(uMorph * (1.0 + MORPH_SPREAD) - (aMorph - 1.0) * MORPH_SPREAD, 0.0, 1.0) * assigned;
  morph = morph * morph * (3.0 - 2.0 * morph);
  vec3 swirl = vec3(sin(aSeed * 41.0), cos(aSeed * 23.0), sin(aSeed * 67.0 + 1.3));
  worldPosition.xyz = mix(worldPosition.xyz, aTarget, morph) + swirl * (sin(morph * 3.14159265) * 1.4);

  vec4 mvPosition = viewMatrix * worldPosition;
  float depth = -mvPosition.z;

  // Carte : types filtrés (le décor reste), document mis en avant.
  vec3 typeOneHot = vec3(equal(vec3(floor(aType + 0.5)), vec3(0.0, 1.0, 2.0)));
  float shown = mix(dot(uTypeMask, typeOneHot), 1.0, decor);
  float inFocus = 1.0 - step(0.5, abs(aDoc - uFocusDoc));

  // Onde : 1 derrière le front (déjà passée), 0 devant ; éclat gaussien sur le front.
  float r = distance(worldPosition.xyz, uShockOrigin);
  float width = max(uShockWidth, 0.001);
  float passed = 1.0 - smoothstep(uShockRadius - width, uShockRadius, r);
  // Le décor ne reçoit qu'un reflet du front (des dizaines de milliers de grains : il deviendrait un voile),
  // sauf la bande, qui porte l'onde le long de l'anneau.
  float front = exp(-pow((r - uShockRadius) / width, 2.0)) * uShockGlow
    * (isStar + isBand * 0.4 + isHalo * 0.04 + isOrb * 0.012);

  // Classes de distance (étoiles seulement). heat : 1 sous le seuil (avec une marge de 0,06), environ 0,75
  // au seuil, 0 au-delà de seuil + 0,12.
  float absent = step(0.999, aDist);
  float heat = 1.0 - smoothstep(uThreshold - 0.06, uThreshold + 0.12, aDist);
  vec3 warm = mix(typeColor, uNearColor, 0.6);
  vec3 distColor = mix(uFarColor * 0.85, warm, heat);
  distColor = mix(distColor, uFarColor * 0.7, absent);
  float distLight = mix(mix(0.3, 2.4, heat * heat), 0.14, absent);

  float field = uField * passed;
  color = mix(color, distColor, field * isStar);
  light *= mix(1.0, distLight, field * isStar);
  // Pendant la question, le décor recule : les étoiles portent l'information.
  light *= 1.0 - 0.5 * field * decor;
  light += front * 1.6 * uField;
  // Ondulation (M4) : le front éclaire l'orbe sur son passage, même sans distances (grains d'orbe compris).
  float ripple = exp(-pow((r - uShockRadius) / width, 2.0)) * uShockGlow * uShockLight
    * (isStar * 1.2 + isBand * 0.9 + isOrb * 1.0 + isHalo * 0.3);
  light += ripple * 1.4;
  color = mix(color, uNearColor, clamp(ripple, 0.0, 1.0) * 0.5);
  color = mix(color, uNearColor, clamp(front, 0.0, 1.0) * 0.6);

  // Top-K : allumage par rang, en blanc chaud ; survol.
  float hit = step(0.5, aHit) * clamp(uIgnite - aHit + 1.0, 0.0, 1.0);
  float highlight = hit * (1.0 - step(0.5, abs(aHit - uHighlight)));
  light += hit * uHitBoost + highlight * 1.4;
  color = mix(color, uNearColor, clamp(hit * 0.7 + highlight * 0.3, 0.0, 1.0));

  // Nouvelles étoiles (M4) : cachées tant que uBirth ne les a pas atteintes, éclat à l'arrivée.
  float born = step(0.0001, aBirth);
  float visible = 1.0 - born * (1.0 - step(aBirth, uBirth));
  float flash = born * visible * (1.0 - smoothstep(0.0, 0.08, uBirth - aBirth));
  light = light * visible + flash * 2.0;

  // Profondeur : voilé derrière l'orbe (les étoiles allumées, survolées ou qui arrivent restent entières).
  float keep = clamp(hit + highlight + flash, 0.0, 1.0);
  // Moitié arrière de la ceinture : plus sombre, mais lisible (elle continue le courant).
  light *= 1.0 - behind * mix(mix(0.82, 0.62, isBand), 0.55, isStar) * (1.0 - keep) * (1.0 - morph);

  // Carte : filtre et mise en avant ; finale : points du logo plus chauds, les autres s'estompent.
  light *= shown * mix(1.0, mix(0.25, 1.8, inFocus), uFocus * (1.0 - decor));
  light *= (1.0 - uMorph * (1.0 - assigned) * 0.92) * (1.0 + morph * 0.6);
  color = mix(color, uNearColor, morph * 0.45);

  // Points qui frôlent la caméra : effacés (le décor plus tôt).
  float fade = smoothstep(0.6, 2.6, depth) * mix(1.0, smoothstep(1.6, 4.0, depth), decor);

  // Diamètre : constant à l'écran, légère perspective ; les étoiles allumées grandissent.
  float css = aSize * uSize * clamp(uRefDepth / max(depth, 0.1), 0.8, 1.12);
  css *= 1.0 + hit * 1.2 + highlight * 0.6 + flash * 1.1;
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

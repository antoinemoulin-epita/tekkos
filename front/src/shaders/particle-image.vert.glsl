// ParticleImage : une image faite de particules, une par case de la grille (ordre de lecture). Chaque
// particule a deux places : sa case dans l'image (position, plan local de largeur 1 posé par uImageMatrix)
// et sa cible (aTarget, repère des cibles posé par uTargetMatrix : globe, orbe, étoiles d'un document).
//
// Morph : une seule valeur, celle d'un ressort (0 : image, 1 : cible ; elle dépasse un peu 1 ou 0 pendant
// l'élan). uHistory garde ses valeurs passées (pas fixe uHistoryStep) : chaque particule lit le ressort avec
// son propre retard (vague depuis uWave.xy, plus une part semée), donc toutes ont le même élan et le même
// dépassement, mais la matière coule à travers l'image au lieu de bouger d'un bloc.
// En vol, chaque particule s'écarte d'une trajectoire droite (écart semé qui s'annule aux deux bouts) ; sur
// la cible, elle oscille avec sa phase et sa vitesse (uTurbulence). Pointeur : les particules proches de la
// droite caméra-pointeur s'écartent (ressort calculé sur le processeur, comme l'orbe).
// Couleur : chunks/page-ink.glsl (même lecture que la page nette) ; sur la cible, grains plus uniformes et,
// si uTargetLight, éclairés par la lumière du monde comme l'orbe (normale depuis uTargetCenter).
// Papier posé (uRest = 1, pages) : en vol, la particule est de la lumière (mélange additif) ; sur la fin de
// son trajet (uLandSpan, en part du morph), elle devient papier : couleur posée (restColor), opaque (vOcclude :
// alpha du mélange prémultiplié, qui masque l'orbe derrière), carrée et à la taille de sa case (vSquare) :
// les cases se touchent, le papier n'a pas de jour. Une page posée est donc une image pleine et opaque.
// Une boucle fixe de 8 tours (zones surlignées) ; pas de branche coûteuse.
#include "./chunks/particle.glsl"
#include "./chunks/warm-light.glsl"
#include "./chunks/page-ink.glsl"

#define HISTORY_LEN 64
#define MAX_RECTS 8

uniform mat4 uImageMatrix;
uniform mat4 uTargetMatrix;
uniform vec4 uHistory[16];
uniform float uHistoryStep;
uniform float uAspect;        // hauteur / largeur de l'image
uniform vec4 uWave;           // origine (u, v), durée de la vague (s), part du délai tirée au hasard
uniform float uWaveReach;     // distance de l'origine au coin le plus loin (largeurs d'image)
uniform float uTime;
uniform float uTurbulence;    // 0 à 1
uniform float uTurbulenceAmp; // amplitude sur la cible (monde)
uniform float uSwirl;         // écart en vol, en part de la distance parcourue
uniform float uOpacity;
uniform float uParticleAlpha; // 1 moins la part de la page nette
uniform float uCellWorld;     // côté d'une case (monde)
uniform float uCellFill;      // diamètre d'une particule posée, en part de la case
uniform float uMaxCell;       // diamètre maximal d'une particule posée (px CSS)
uniform float uTargetSize;    // diamètre sur la cible (px CSS)
uniform float uPointScale;    // pixels du tampon par unité du monde à distance 1
uniform float uPixelRatio;
uniform float uGain;
uniform float uTargetGlow;    // éclat du papier sur la cible (l'encre garde 1)
uniform float uTargetGain;    // éclat de tous les grains posés (beaucoup de grains sur une petite cible : moins)
uniform float uTargetLight;   // 0 à 1 : éclairage de la cible comme l'orbe
uniform vec3 uTargetCenter;   // centre de la cible (monde)
uniform float uArrivalFade;   // 0 à 1 : s'éteindre en arrivant (les étoiles prennent le relais)
uniform vec3 uPointer;
uniform float uPointerStrength;
uniform float uPointerAngle;  // rayon angulaire d'influence (radians)
uniform vec4 uRects[MAX_RECTS]; // zones surlignées (u0, v0, u1, v1), origine en haut à gauche
uniform float uRectCount;
uniform float uHighlight;
uniform vec3 uHighlightColor;
uniform float uAlert;         // 0 à 1 : erreur (M4) : la page rougit et se froisse
uniform vec3 uAlertColor;
uniform float uLandSpan;      // fin du trajet (part du morph) sur laquelle une particule se révèle en papier
uniform float uDevelop;       // retard de la révélation sur l'arrivée (s) : la page se forme en lumière
uniform float uDepart;        // 1 : la page part (ressort vers les cibles) ; 0 : elle se forme ou repose
uniform float uLiftSpan;      // début du trajet sur lequel une particule qui part redevient lumière
uniform float uFlash;         // surcroît d'éclat du papier qui part (papier posé seulement)
uniform float uOcclusion;     // opacité du papier posé (1 : masque tout ce qui est derrière)
uniform float uMaxLand;       // côté maximal d'une case de papier posée (px CSS)

attribute vec4 aColor;
attribute vec3 aTarget;
attribute float aSeed;

varying vec3 vColor;
varying float vAlpha;
varying float vDiameter;
varying float vOcclude;
varying float vSquare;

// Valeur du ressort il y a `delay` secondes.
float springAt(float delay) {
  float k = clamp(delay / uHistoryStep, 0.0, float(HISTORY_LEN) - 1.001);
  int i = int(k);
  int j = i + 1;
  return mix(uHistory[i / 4][i % 4], uHistory[j / 4][j % 4], k - float(i));
}

float inRects(vec2 uv) {
  float hit = 0.0;
  for (int r = 0; r < MAX_RECTS; r++) {
    vec4 b = uRects[r];
    float inside = step(b.x, uv.x) * step(uv.x, b.z) * step(b.y, uv.y) * step(uv.y, b.w);
    hit = max(hit, inside * step(float(r) + 0.5, uRectCount));
  }
  return hit;
}

void main() {
  vec2 uv = vec2(position.x + 0.5, (0.5 * uAspect - position.y) / uAspect);
  float r1 = fract(aSeed * 13.17);
  float r2 = fract(aSeed * 71.31);
  float r3 = fract(aSeed * 37.93);

  // Vague : délai selon la distance à l'origine (le coin le plus loin part en dernier), plus une part semée.
  float along = clamp(length((uv - uWave.xy) * vec2(1.0, uAspect)) / max(uWaveReach, 1e-3), 0.0, 1.0);
  float m = springAt(uWave.z * mix(along, r1, uWave.w));
  float mt = clamp(m, 0.0, 1.0);

  vec3 imagePos = (uImageMatrix * vec4(position, 1.0)).xyz;
  vec3 targetPos = (uTargetMatrix * vec4(aTarget, 1.0)).xyz;
  // Près de l'image, chaque particule part vers sa propre cible : un rebond du ressort de 0,2 % autour de 0
  // la décalerait de plusieurs pixels dans une direction qui lui est propre (la page « grésille »). La
  // position suit donc le ressort au-delà de 8 %, et s'aplatit en deçà.
  float mp = mt * smoothstep(0.0, 0.08, mt);
  // Dépassement du ressort : vers l'image, la page s'avance un peu au-delà de son plan (vers la caméra) ;
  // sur la cible, le globe se gonfle depuis son centre puis se pose.
  vec3 p = mix(imagePos, targetPos, mp);
  float travel = distance(imagePos, targetPos);
  vec3 outward = normalize(targetPos - uTargetCenter + vec3(1e-5));
  p += outward * max(m - 1.0, 0.0) * travel * 0.25;
  p += normalize(cameraPosition - imagePos) * max(-m, 0.0) * travel * 0.25;
  vec3 swirl = normalize(vec3(r1 - 0.5, r2 - 0.5, r3 - 0.5) + vec3(1e-4));
  p += swirl * sin(3.14159265 * mp) * uSwirl * travel;
  float speed = 0.55 + 1.3 * r2;
  float phase = aSeed * 6.2831853;
  vec3 wobble = vec3(
    sin(uTime * speed + phase),
    sin(uTime * speed * 1.31 + phase * 2.1),
    sin(uTime * speed * 0.73 + phase * 3.7)
  );
  p += wobble * uTurbulence * uTurbulenceAmp * smoothstep(0.55, 1.0, mt);
  // Erreur : froissement (plis continus sur la page, quelques facettes), sans bouger dans le temps.
  vec2 fold = sin(uv * vec2(9.0, 13.0) + uv.yx * vec2(4.0, 3.0)) * cos(uv.yx * vec2(7.0, 5.0));
  p += (vec3(fold, 0.0) + swirl * 0.12) * uAlert * uCellWorld * 4.0 * (1.0 - mt);

  // Pointeur : écart radial autour de la droite caméra-pointeur, d'un rayon angulaire constant (même
  // emprise à l'écran pour une page proche et pour l'orbe).
  vec3 toP = p - cameraPosition;
  float dist = length(toP);
  vec3 ray = normalize(uPointer - cameraPosition);
  vec3 perp = toP - dot(toP, ray) * ray;
  float pd = length(perp);
  float ang = pd / max(dist, 1e-3);
  float influence = exp(-(ang * ang) / (uPointerAngle * uPointerAngle)) * step(0.0, dot(toP, ray));
  p += perp / max(pd, 1e-4) * influence * uPointerStrength * uPointerAngle * dist * 0.55;

  // Couleur de la page (image, en vol) et des grains (cible).
  vec3 srgb = aColor.rgb;
  float ink = pageInk(srgb);
  // Départ : le papier se change en lumière vive qui s'apaise en chemin, au lieu de laisser des trous
  // sombres dans la page.
  float flash = uFlash * uDepart * (1.0 - smoothstep(0.0, 0.3, mt));
  vec3 imageColor = flightColor(srgb, ink, flash);
  float marked = inRects(uv) * uHighlight;
  imageColor += uHighlightColor * marked * (0.09 + 0.55 * ink);

  vec3 n = normalize(targetPos - uTargetCenter + vec3(1e-5));
  vec3 view = normalize(cameraPosition - targetPos);
  float ndl = dot(n, uLightDir);
  float facing = dot(n, view);
  float diffuse = wrapDiffuse(ndl, 0.12);
  float limb = smoothstep(0.83, 1.0, 1.0 - abs(facing));
  float rim = limb * limb * smoothstep(0.0, 0.45, ndl);
  float back = mix(0.03, 1.0, smoothstep(-0.15, 0.05, facing));
  float shade = back * (0.012 + 1.1 * pow(diffuse, 1.3) + 0.9 * rim);
  vec3 litColor = warmRamp(clamp(0.08 + 0.85 * diffuse + 0.45 * rim, 0.0, 1.0));
  float grain = mix(uTargetGlow, 1.0, ink);
  vec3 plainColor = warmRamp(0.4 + 0.55 * ink) * grain;
  float lit = uTargetLight;
  vec3 targetColor = mix(plainColor, litColor * grain * 1.35, lit * 0.7) * mix(1.0, shade, lit) * uTargetGain;
  targetColor += uHighlightColor * marked * 0.6;
  vec3 color = mix(imageColor, targetColor, mt);
  // Erreur : même éclat, teinte rouge de panne (le papier reste sombre, l'encre rougit).
  float bright = max(max(color.r, color.g), color.b);
  color = mix(color, uAlertColor * bright * 1.15, uAlert * 0.9);
  color *= uGain;
  // Papier : la particule arrive en lumière, puis devient la page posée (opaque) : la page se forme en
  // lumière et se révèle en papier, par une vague nette (délai de la vague sans sa part semée, majoré de
  // cette part : toutes les voisines sont arrivées) uDevelop secondes après l'arrivée. Bande étroite et
  // décalée de la fin du ressort (sa traîne est lente) : une case est papier entier dès que le ressort est
  // à 1 % de l'arrivée, jamais une trame à moitié transparente qui traîne. Au départ, la conversion est
  // presque immédiate (uLiftSpan, avant que la particule ne bouge à l'écran) : aucun carré de papier ne
  // vole. Sous l'erreur, le papier brunit et se déchire en partie.
  float mOld = clamp(springAt(uWave.z * (along + uWave.w) + uDevelop), 0.0, 1.0);
  float land = uRest * (1.0 - smoothstep(0.2 * uLandSpan, uLandSpan, mOld)) *
    (1.0 - uDepart * smoothstep(0.0, uLiftSpan, mt));
  color = mix(color, restColor(ink, marked, uAlert, uAlertColor), land);

  float alpha = uOpacity * uParticleAlpha * aColor.a;
  alpha *= 1.0 - uArrivalFade * smoothstep(0.8, 1.0, mt);

  vec4 mv = viewMatrix * vec4(p, 1.0);
  float depth = max(-mv.z, 0.05);
  // Posée : une particule couvre sa case (l'image se lit comme une trame) ; sur la cible : grain fin.
  // Papier posé : un carré plein (la sprite entière, diamètre + 1 px) d'un demi-pixel de plus que sa case :
  // les cases se touchent sans jour, et le bord de la page ne déborde que d'un quart de pixel.
  float cellPx = uCellWorld * uPointScale / depth / max(uPixelRatio, 0.5);
  float cellCss = min(cellPx * uCellFill, uMaxCell);
  float css = mix(cellCss, uTargetSize, mt) * (1.0 + 0.6 * marked * (1.0 - mt));
  // Le carré atteint sa case à mi-révélation : pas de jour entre les cases pendant que l'opacité monte.
  css = mix(css, min(max(cellPx - 0.5 / max(uPixelRatio, 0.5), 0.5), uMaxLand), smoothstep(0.0, 0.5, land));
  alpha *= smoothstep(0.25, 1.0, depth);
  float diameter = particleDiameter(css, uPixelRatio, alpha);

  vColor = color;
  vAlpha = alpha;
  vDiameter = diameter;
  vOcclude = land * uOcclusion * (1.0 - 0.45 * uAlert);
  vSquare = smoothstep(0.0, 0.5, land);
  gl_PointSize = diameter + 1.0;
  gl_Position = projectionMatrix * mv;
}

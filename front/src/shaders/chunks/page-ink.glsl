// Lecture d'une page (ParticleImage) : commune aux particules et à la page nette, pour que le passage de
// l'une à l'autre se fasse sans saut. Requiert warm-light.glsl (uRamp, warmRamp).
//
// Deux rendus en vol (uLook) :
// - 0, lumière : l'encre devient lumière chaude (rampe du monde : ambre pour l'encre légère, or puis crème
//   pour l'encre franche) et le papier presque noir ; aucune teinte froide, même pour une page en couleurs ;
// - 1, papier : les couleurs réelles de la page, assombries (uPaperDim).
// Deux états posés (uRest) :
// - 0, lumière : la page posée garde ses couleurs de vol (lettres d'une question : lumière pure) ;
// - 1, papier : la page posée devient un vrai document, opaque : papier crème, encre sombre (bichromie
//   chaude d'après la quantité d'encre : un tableau, une figure en couleurs se lisent en sépia), surlignage
//   en ambre de surligneur. En vol, la lumière du papier (crème pâle) et celle de l'encre (or) se
//   distinguent ; l'encre devient sombre en se posant.
// Pas de boucle, pas de branche.
uniform float uLook;
uniform float uInkFloor;  // encre sous laquelle un pixel compte comme papier (grain du papier, compression)
uniform float uInkFull;   // encre au-delà de laquelle un pixel est plein (traits fins moyennés par la grille)
uniform float uPaperGlow; // éclat du papier (rendu lumière)
uniform float uPaperDim;  // luminosité de la page (rendu papier)
uniform float uRest;      // 0 : posée en lumière ; 1 : posée en papier
uniform vec3 uPaperColor; // papier posé (linéaire)
uniform vec3 uInkColor;   // encre posée (linéaire)
uniform vec3 uMarkColor;  // surligneur sur le papier posé (linéaire)
uniform vec3 uFlightPaper; // lumière du papier en vol (linéaire, éclat compris)
uniform vec3 uFlightInk;   // lumière de l'encre en vol (linéaire, éclat compris)

const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

vec3 srgbToLinear(vec3 c) {
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
}

// Quantité d'encre d'un pixel sRGB, 0 (papier) à 1 (noir).
float pageInk(vec3 srgb) {
  return smoothstep(uInkFloor, uInkFull, 1.0 - dot(srgb, LUMA));
}

// Couleur (linéaire, éclat compris) d'un pixel de la page, rendu lumière ou papier réel.
vec3 pageColor(vec3 srgb, float ink) {
  float glow = mix(uPaperGlow, 1.0, pow(ink, 0.75));
  vec3 light = warmRamp(0.38 + 0.6 * ink) * glow;
  vec3 paper = srgbToLinear(srgb) * uPaperDim;
  return mix(light, paper, uLook);
}

// Lumière d'une case en vol : rendu papier (crème pâle pour le papier, or pour l'encre) ou pageColor().
// flash : surcroît d'éclat du papier (0 : aucun), quand la page posée se change en lumière.
vec3 flightColor(vec3 srgb, float ink, float flash) {
  return mix(pageColor(srgb, ink), mix(uFlightPaper * (1.0 + flash), uFlightInk, ink), uRest);
}

// Page posée en papier : papier crème (ambre de surligneur dans un passage marqué), encre sombre.
// marked : 0 à 1 (zones surlignées × intensité) ; alert : 0 à 1 (le papier brunit, l'encre rougit).
vec3 restColor(float ink, float marked, float alert, vec3 alertColor) {
  vec3 paper = mix(uPaperColor, uMarkColor, marked);
  vec3 color = mix(paper, uInkColor, ink);
  vec3 burnt = mix(alertColor * 0.06, alertColor * 0.95, ink);
  return mix(color, burnt, smoothstep(0.0, 0.6, alert));
}

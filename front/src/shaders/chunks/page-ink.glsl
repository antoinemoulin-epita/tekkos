// Lecture d'une page (ParticleImage) : commune aux particules et à la page nette, pour que le passage de
// l'une à l'autre se fasse sans saut. Requiert warm-light.glsl (uRamp, warmRamp).
//
// Deux rendus (uLook) :
// - 0, lumière : l'encre devient lumière chaude (rampe du monde : ambre pour l'encre légère, or puis crème
//   pour l'encre franche) et le papier presque noir ; aucune teinte froide, même pour une page en couleurs ;
// - 1, papier : les couleurs réelles de la page, assombries (uPaperDim).
// Pas de boucle, pas de branche.
uniform float uLook;
uniform float uInkFloor;  // encre sous laquelle un pixel compte comme papier (grain du papier, compression)
uniform float uInkFull;   // encre au-delà de laquelle un pixel est plein (traits fins moyennés par la grille)
uniform float uPaperGlow; // éclat du papier (rendu lumière)
uniform float uPaperDim;  // luminosité de la page (rendu papier)

const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

vec3 srgbToLinear(vec3 c) {
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
}

// Quantité d'encre d'un pixel sRGB, 0 (papier) à 1 (noir).
float pageInk(vec3 srgb) {
  return smoothstep(uInkFloor, uInkFull, 1.0 - dot(srgb, LUMA));
}

// Couleur (linéaire, éclat compris) d'un pixel de la page.
vec3 pageColor(vec3 srgb, float ink) {
  float glow = mix(uPaperGlow, 1.0, pow(ink, 0.75));
  vec3 light = warmRamp(0.38 + 0.6 * ink) * glow;
  vec3 paper = srgbToLinear(srgb) * uPaperDim;
  return mix(light, paper, uLook);
}

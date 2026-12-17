// Feuille : verre teinté sombre, cadre fin à la couleur du type, lignes de « texte » qui s'allument de haut
// en bas avec la progression réelle de l'envoi (uProgress), balayage pendant le traitement (uScan),
// rougeur d'erreur (uRed), dissolution bruitée (uDissolve). Pas de boucle.
#include "./chunks/noise.glsl"

uniform vec3 uColor;
uniform vec3 uAlert;
uniform float uOpacity;
uniform float uProgress;
uniform float uScan;
uniform float uScanPos;
uniform float uRed;
uniform float uDissolve;
uniform float uAspect;

varying vec2 vUv;
varying float vShade;

const float LINES = 24.0;
const float TOP = 0.88;
const float BOTTOM = 0.1;

float hash11(float n) {
  return fract(sin(n * 127.1 + 11.7) * 43758.5453);
}

void main() {
  vec2 uv = vUv;
  float edge = min(min(uv.x, 1.0 - uv.x) * uAspect, min(uv.y, 1.0 - uv.y));
  float frame = 1.0 - smoothstep(0.004, 0.014, edge);

  // Lignes de texte : un paragraphe toutes les 6 lignes (dernière ligne plus courte).
  float ly = (TOP - uv.y) / (TOP - BOTTOM);
  float body = step(0.0, ly) * step(ly, 1.0);
  float row = floor(ly * LINES);
  float fy = fract(ly * LINES);
  float stroke = smoothstep(0.32, 0.44, fy) * (1.0 - smoothstep(0.56, 0.68, fy));
  float last = step(5.0, mod(row, 6.0));
  float len = mix(0.72 + 0.26 * hash11(row), 0.25 + 0.3 * hash11(row + 7.0), last);
  float lx = (uv.x - 0.11) / 0.78;
  float inLine = step(0.0, lx) * step(lx, len);
  float text = body * stroke * inLine;

  float fill = clamp(uProgress * LINES - row, 0.0, 1.0);
  float lit = text * step(lx, fill * len);
  // Tête d'écriture : point chaud au bout de la ligne en cours.
  float head = text * (1.0 - step(1.0, fill)) * step(0.001, fill) * exp(-pow((lx - fill * len) / 0.02, 2.0));

  vec3 base = vec3(0.016, 0.02, 0.034) + uColor * 0.035;
  vec3 col = base;
  col += uColor * (text * 0.08 + lit * 1.15 + head * 1.6);
  col += uColor * frame * 0.85;

  float scan = exp(-pow((uv.y - uScanPos) / 0.04, 2.0)) * uScan;
  col += (uColor * 0.7 + vec3(0.25)) * scan * (0.25 + text * 1.4);

  col = mix(col, uAlert * (0.25 + lit * 1.2 + frame), uRed * 0.85);
  col *= vShade;

  // Dissolution : la feuille se troue (bruit), un liseré lumineux borde les trous.
  float n = valueNoise(vec3(uv * vec2(uAspect, 1.0) * 9.0, 3.1)) * 0.75 + valueNoise(vec3(uv * 31.0, 8.3)) * 0.25;
  float cut = uDissolve * 1.25;
  float keep = smoothstep(cut - 0.02, cut + 0.02, n);
  float rim = (1.0 - smoothstep(0.0, 0.07, abs(n - cut))) * step(0.001, uDissolve);
  col += uColor * rim * 2.0;

  float alpha = (0.82 + frame * 0.18) * keep * uOpacity;
  if (alpha < 0.003) discard;
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}

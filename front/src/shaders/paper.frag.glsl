// Feuille de lumière (M4) : voile presque transparent, cadre d'un pixel à la couleur du type, lignes de
// « texte » faites de grains fins qui s'allument de haut en bas avec la progression réelle de l'envoi
// (uProgress), trait de balayage pendant le traitement (uScan), rougeur d'erreur (uRed), dissolution bruitée
// (uDissolve). Largeurs en pixels grâce à fwidth : le trait reste net à toute distance. Pas de boucle.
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
/** Grains par ligne de texte pleine. */
const float DOTS = 64.0;

float hash11(float n) {
  return fract(sin(n * 127.1 + 11.7) * 43758.5453);
}

void main() {
  vec2 uv = vUv;
  // Cadre : trait d'un pixel le long du bord.
  float edge = min(min(uv.x, 1.0 - uv.x) * uAspect, min(uv.y, 1.0 - uv.y));
  float fw = max(fwidth(edge), 1e-5);
  float frame = clamp(1.5 - edge / fw, 0.0, 1.0);

  // Lignes de texte : un paragraphe toutes les 6 lignes (dernière ligne plus courte).
  float ly = (TOP - uv.y) / (TOP - BOTTOM);
  float body = step(0.0, ly) * step(ly, 1.0);
  float row = floor(ly * LINES);
  float fy = fract(ly * LINES) - 0.5;
  float last = step(5.0, mod(row, 6.0));
  float len = mix(0.72 + 0.26 * hash11(row), 0.25 + 0.3 * hash11(row + 7.0), last);
  float lx = (uv.x - 0.11) / 0.78;
  float inLine = step(0.0, lx) * step(lx, len);
  // Grains de la ligne : disques d'environ 1,5 pixel, bord adouci sur un pixel.
  vec2 cell = vec2(fract(lx * DOTS) - 0.5, fy * (0.78 * DOTS / LINES) / (TOP - BOTTOM) / uAspect);
  float cellPx = max(fwidth(lx * DOTS), 1e-5);
  float grain = clamp(0.75 - length(cell) / cellPx, 0.0, 1.0);
  float text = body * inLine * grain;

  float fill = clamp(uProgress * LINES - row, 0.0, 1.0);
  float lit = text * step(lx, fill * len);
  // Tête d'écriture : grains chauds au bout de la ligne en cours.
  float head = text * (1.0 - step(1.0, fill)) * step(0.001, fill) * exp(-pow((lx - fill * len) / 0.02, 2.0));

  vec3 col = uColor * (0.012 + text * 0.12 + lit * 1.3 + head * 1.8 + frame * 0.9);

  // Balayage : trait fin qui descend, les grains qu'il croise s'allument.
  float scanDist = abs(uv.y - uScanPos) / max(fwidth(uv.y), 1e-5);
  float scanLine = clamp(1.2 - scanDist, 0.0, 1.0) * uScan;
  float scanGlow = exp(-pow((uv.y - uScanPos) / 0.03, 2.0)) * uScan;
  col += (uColor * 0.6 + vec3(0.3)) * (scanLine * 0.9 + scanGlow * text * 1.5);

  col = mix(col, uAlert * (0.012 + lit * 1.2 + text * 0.3 + frame), uRed * 0.85);
  col *= vShade;

  // Dissolution : la feuille se troue (bruit), un liseré fin borde les trous.
  float n = valueNoise(vec3(uv * vec2(uAspect, 1.0) * 9.0, 3.1)) * 0.75 + valueNoise(vec3(uv * 31.0, 8.3)) * 0.25;
  float cut = uDissolve * 1.25;
  float keep = smoothstep(cut - 0.01, cut + 0.01, n);
  float rim = (1.0 - smoothstep(0.0, 0.025, abs(n - cut))) * step(0.001, uDissolve);
  col += uColor * rim * 1.6;

  float alpha = keep * uOpacity;
  if (alpha < 0.003) discard;
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}

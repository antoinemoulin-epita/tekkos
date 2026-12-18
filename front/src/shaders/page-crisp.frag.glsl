// Page nette de ParticleImage : la source elle-même (canvas, octets sRGB bruts), lue comme les particules
// (chunks/page-ink.glsl) pour que le fondu de l'une à l'autre ne change que la netteté.
// Papier posé (uRest = 1) : page opaque (papier crème, encre sombre), bord net (adouci sur un pixel), ombre
// portée douce qui détache la page de l'orbe derrière elle et halo chaud très léger autour. Rendu lumière
// (uRest = 0) : lumière seule, mélange additif. Zones surlignées : surligneur ambre sur le papier, lueur ambre
// en rendu lumière. Mélange prémultiplié (ONE, ONE_MINUS_SRC_ALPHA). Boucle fixe de 8 tours.
#include "./chunks/warm-light.glsl"
#include "./chunks/page-ink.glsl"

#define MAX_RECTS 8

uniform sampler2D uMap;
uniform float uAspect;        // hauteur / largeur de la page
uniform float uOpacity;
uniform float uOcclusion;
uniform float uGain;
uniform vec4 uRects[MAX_RECTS];
uniform float uRectCount;
uniform float uHighlight;
uniform vec3 uHighlightColor;
uniform vec4 uShadow;         // décalage (x, y, largeurs de page), étendue, opacité
uniform vec3 uHaloColor;      // halo chaud autour de la page (linéaire, éclat compris)
uniform float uHaloSize;      // étendue du halo (largeurs de page)

varying vec2 vPos;

float inRects(vec2 uv) {
  float hit = 0.0;
  for (int r = 0; r < MAX_RECTS; r++) {
    vec4 b = uRects[r];
    // Bords adoucis d'un demi-millième de page : pas d'escalier sur le surlignage.
    vec2 lo = smoothstep(b.xy - 0.002, b.xy + 0.002, uv);
    vec2 hi = 1.0 - smoothstep(b.zw - 0.002, b.zw + 0.002, uv);
    hit = max(hit, lo.x * lo.y * hi.x * hi.y * step(float(r) + 0.5, uRectCount));
  }
  return hit;
}

// Distance (largeurs de page) d'un point au rectangle de demi-côtés `halfSize` ; négative à l'intérieur.
float boxDistance(vec2 p, vec2 halfSize) {
  vec2 q = abs(p) - halfSize;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
}

void main() {
  vec2 halfSize = vec2(0.5, 0.5 * uAspect);
  float sd = boxDistance(vPos, halfSize);
  // Bord net : un pixel de transition, quelle que soit la taille de la page à l'écran, posé un demi-pixel
  // au-delà de la page (il couvre le léger débord des particules posées dessous).
  float px = max(fwidth(sd), 1e-6);
  float inside = clamp(1.0 - sd / px, 0.0, 1.0);

  vec2 uv = vec2(vPos.x + 0.5, vPos.y / uAspect + 0.5);
  vec4 texel = texture2D(uMap, clamp(uv, 0.0, 1.0));
  vec2 page = vec2(uv.x, 1.0 - uv.y);
  float ink = pageInk(texel.rgb);
  float marked = inRects(page) * uHighlight;
  vec3 light = (pageColor(texel.rgb, ink) + uHighlightColor * marked * (0.09 + 0.55 * ink)) * uGain;
  vec3 color = mix(light, restColor(ink, marked, 0.0, vec3(0.0)), uRest);

  // Autour de la page (papier seulement) : ombre portée (masque l'orbe) et halo chaud (lumière ajoutée).
  float outside = 1.0 - inside;
  float ds = max(boxDistance(vPos - uShadow.xy, halfSize), 0.0);
  float shadow = 1.0 - smoothstep(0.0, uShadow.z, ds);
  shadow *= shadow * uShadow.w;
  float halo = 1.0 - smoothstep(0.0, uHaloSize, max(sd, 0.0));
  halo *= halo;

  float alpha = uOpacity * texel.a;
  gl_FragColor = vec4(color * inside + uHaloColor * halo * outside * uRest, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  float occlude = (inside + shadow * outside) * uRest * uOcclusion;
  if (alpha * max(inside + halo * outside, occlude) < 0.002) discard;
  gl_FragColor = vec4(gl_FragColor.rgb * alpha, occlude * alpha);
}

// Page nette de ParticleImage : la source elle-même (canvas, octets sRGB bruts), lue comme les particules
// (chunks/page-ink.glsl) pour que le fondu de l'une à l'autre ne change que la netteté. Zones surlignées :
// lueur ambre sous le passage cité, encre plus claire. Mélange additif. Boucle fixe de 8 tours.
#include "./chunks/warm-light.glsl"
#include "./chunks/page-ink.glsl"

#define MAX_RECTS 8

uniform sampler2D uMap;
uniform float uOpacity;
uniform float uGain;
uniform vec4 uRects[MAX_RECTS];
uniform float uRectCount;
uniform float uHighlight;
uniform vec3 uHighlightColor;

varying vec2 vUv;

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

void main() {
  vec4 texel = texture2D(uMap, vUv);
  vec2 uv = vec2(vUv.x, 1.0 - vUv.y);
  float ink = pageInk(texel.rgb);
  vec3 color = pageColor(texel.rgb, ink);
  float marked = inRects(uv) * uHighlight;
  color += uHighlightColor * marked * (0.09 + 0.55 * ink);
  float alpha = uOpacity * texel.a;
  if (alpha < 0.002) discard;
  gl_FragColor = vec4(color * uGain, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}

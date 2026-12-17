// Page : texture de la page (PDF rendu ou page typographiée), assombrie sous le seuil du bloom pour que le
// texte reste net, liseré chaud pendant le dépliage.
// Surlignage du passage : masque à part (uMask, rectangles blancs sur noir), teinte ambrée multipliée par
// uHighlight (0 à 1, animable) et légère lueur chaude.
uniform sampler2D uMap;
uniform sampler2D uMask;
uniform float uOpacity;
uniform float uBrightness;
uniform float uHighlight;
uniform vec3 uHighlightColor;
uniform vec3 uEdgeColor;

varying vec2 vUv;
varying float vFold;

void main() {
  vec4 page = texture2D(uMap, vUv);
  float mark = texture2D(uMask, vUv).r * uHighlight;
  vec3 ink = page.rgb * mix(vec3(1.0), uHighlightColor, mark);
  float edge = 1.0 - smoothstep(0.0, 0.012, min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y)));
  vec3 color = ink * uBrightness + uEdgeColor * (edge * (0.12 + vFold * 1.5) + mark * 0.04);
  float alpha = uOpacity;
  if (alpha < 0.003) discard;
  gl_FragColor = vec4(color, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}

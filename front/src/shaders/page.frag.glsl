// Page : texture de la page (PDF rendu ou page typographiée), assombrie sous le seuil du bloom pour que le
// texte reste net, liseré chaud pendant le dépliage.
uniform sampler2D uMap;
uniform float uOpacity;
uniform float uBrightness;
uniform vec3 uEdgeColor;

varying vec2 vUv;
varying float vFold;

void main() {
  vec4 page = texture2D(uMap, vUv);
  float edge = 1.0 - smoothstep(0.0, 0.012, min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y)));
  vec3 color = page.rgb * uBrightness + uEdgeColor * edge * (0.12 + vFold * 1.5);
  float alpha = uOpacity;
  if (alpha < 0.003) discard;
  gl_FragColor = vec4(color, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}

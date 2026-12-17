// Point lumineux coloré par le sommet (vColor, vAlpha), mélange additif.
#include "./chunks/point.glsl"

varying vec3 vColor;
varying float vAlpha;

void main() {
  float core;
  float shape = pointDisc(gl_PointCoord, core);
  float alpha = shape * vAlpha;
  if (alpha < 0.003) discard;
  gl_FragColor = vec4(vColor * (1.0 + core * 0.7), alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}

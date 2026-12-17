#include "./chunks/point.glsl"

uniform vec3 uColor;
uniform vec3 uHot;

varying float vAlpha;
varying float vHeat;

void main() {
  float core;
  float shape = pointDisc(gl_PointCoord, core);
  float alpha = shape * vAlpha;
  if (alpha < 0.003) discard;
  vec3 color = mix(uColor, uHot, core * 0.5 + vHeat * 0.3) * (1.2 + core);
  gl_FragColor = vec4(color, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}

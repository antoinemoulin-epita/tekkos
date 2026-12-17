// Particules de la dissolution (M4) : disque net (bord adouci sur un pixel), plus chaud en vol.
#include "./chunks/particle-disc.glsl"

uniform vec3 uColor;
uniform vec3 uHot;

varying float vAlpha;
varying float vHeat;
varying float vDiameter;

void main() {
  float alpha = particleDisc(gl_PointCoord, vDiameter) * vAlpha;
  if (alpha < 0.003) discard;
  vec3 color = mix(uColor, uHot, 0.25 + vHeat * 0.35) * 1.4;
  gl_FragColor = vec4(color, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}

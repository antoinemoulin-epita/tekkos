// Particule fine : disque net (bord adouci sur un pixel), couleur et alpha calculés par sommet, mélange additif.
#include "./chunks/particle-disc.glsl"

varying vec3 vColor;
varying float vAlpha;
varying float vDiameter;

void main() {
  float alpha = particleDisc(gl_PointCoord, vDiameter) * vAlpha;
  if (alpha < 0.002) discard;
  gl_FragColor = vec4(vColor, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}

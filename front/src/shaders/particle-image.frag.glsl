// ParticleImage : disque net en vol (bord adouci sur un pixel), carré plein une fois posé en papier (vSquare).
// Mélange prémultiplié (ONE, ONE_MINUS_SRC_ALPHA) : la couleur s'ajoute toujours (lumière), l'alpha masque
// ce qui est derrière. vOcclude = 0 : mélange additif, comme les autres particules ; vOcclude = 1 : papier
// opaque. La conversion de l'espace de couleur se fait sur la couleur seule, avant la prémultiplication.
#include "./chunks/particle-disc.glsl"

varying vec3 vColor;
varying float vAlpha;
varying float vDiameter;
varying float vOcclude;
varying float vSquare;

void main() {
  float cover = mix(particleDisc(gl_PointCoord, vDiameter), 1.0, vSquare);
  float alpha = cover * vAlpha;
  if (alpha < 0.002) discard;
  gl_FragColor = vec4(vColor, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * alpha, alpha * vOcclude);
}

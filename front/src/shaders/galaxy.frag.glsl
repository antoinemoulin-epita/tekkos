// Points de la galaxie : disque net (bord adouci sur un pixel) ; les étoiles allumées, survolées ou qui
// arrivent portent en plus un halo doux et court. Mélange additif. Pas de boucle ni de branche.
varying vec3 vColor;
varying float vAlpha;
varying float vDiameter;
varying float vSprite;
varying float vHalo;

void main() {
  float r = length(gl_PointCoord - 0.5) * vSprite;
  float core = clamp(vDiameter * 0.5 + 0.5 - r, 0.0, 1.0);
  float halo = vHalo * exp(-(r * r) / (vDiameter * vDiameter * 1.1)) * 0.3;
  float alpha = (core + halo) * vAlpha;
  if (alpha < 0.002) discard;
  gl_FragColor = vec4(vColor, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}

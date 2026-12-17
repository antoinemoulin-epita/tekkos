// Fil de lumière : trait net (bord adouci sur un pixel) et grains de lumière qui remontent vers la sonde.
uniform float uTime;

varying vec3 vColor;
varying float vAlpha;
varying float vSide;   // distance signée au centre du trait (pixels CSS)
varying float vHalf;   // demi-largeur du trait (pixels CSS)
varying float vT;      // position le long du fil (décalée par fil)

void main() {
  float d = abs(vSide);
  float line = clamp(vHalf + 0.5 - d, 0.0, 1.0);
  float bead = pow(0.5 + 0.5 * sin(vT * 70.0 + uTime * 5.0), 24.0);
  float alpha = line * vAlpha * (0.5 + bead * 0.9);
  if (alpha < 0.003) discard;
  gl_FragColor = vec4(vColor * (1.0 + bead * 0.8), alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}

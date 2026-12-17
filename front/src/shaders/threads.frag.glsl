varying vec3 vColor;
varying float vAlpha;
varying float vSide;

void main() {
  float edge = 1.0 - abs(vSide);
  float alpha = pow(edge, 1.6) * vAlpha;
  if (alpha < 0.003) discard;
  gl_FragColor = vec4(vColor * (0.8 + edge * 0.6), alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}

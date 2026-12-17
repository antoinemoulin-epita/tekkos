// Disque lumineux d'une étoile : cœur net et halo doux, en mélange additif.
varying vec3 vColor;
varying float vAlpha;

void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float core = 1.0 - smoothstep(0.0, 0.32, d);
  float halo = pow(max(1.0 - d, 0.0), 3.0);
  float alpha = (core + halo * 0.55) * vAlpha;
  if (alpha < 0.002) discard;
  gl_FragColor = vec4(vColor * (1.0 + core * 0.6), alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}

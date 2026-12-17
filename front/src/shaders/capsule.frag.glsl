uniform vec3 uColor;
uniform float uGlow;
uniform float uOpacity;

varying vec3 vNormal;
varying vec3 vView;

void main() {
  float facing = clamp(dot(normalize(vNormal), normalize(vView)), 0.0, 1.0);
  float rim = pow(1.0 - facing, 2.2);
  float core = pow(facing, 3.0);
  vec3 color = uColor * (0.35 + core * 1.1 * uGlow + rim * (1.4 + uGlow));
  float alpha = clamp((0.35 + rim * 0.9 + core * 0.5) * uOpacity, 0.0, 1.0);
  gl_FragColor = vec4(color, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}

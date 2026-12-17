// Page de source (M6) : elle se déplie depuis l'étoile. uUnfold 0 : bande fine et courbée ; 1 : page à plat.
uniform float uUnfold;

varying vec2 vUv;
varying float vFold;

void main() {
  vUv = uv;
  float e = uUnfold;
  vec3 p = position;
  p.y *= mix(0.03, 1.0, e);
  // Courbure qui s'efface en se dépliant (comme une feuille qui se déroule).
  p.z += sin(uv.y * 3.14159) * (1.0 - e) * 0.18;
  vFold = 1.0 - e;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}

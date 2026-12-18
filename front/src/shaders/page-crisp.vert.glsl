// Page nette de ParticleImage : un plan posé comme l'image des particules (matrice de l'objet).
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}

// Page nette de ParticleImage : un plan posé comme l'image des particules (matrice de l'objet), un peu plus
// grand que la page (marge de l'ombre et du halo). vPos : position dans le plan de l'image (largeur 1).
varying vec2 vPos;

void main() {
  vPos = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}

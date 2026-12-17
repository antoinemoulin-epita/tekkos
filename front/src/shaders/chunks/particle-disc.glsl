// Disque net d'une particule : diamètre `diameter` (pixels du tampon) dans une sprite de diameter + 1 px,
// bord adouci sur un seul pixel. Renvoie la couverture, 0 à 1. Pas de boucle ni de branche.
float particleDisc(vec2 coord, float diameter) {
  float r = length(coord - 0.5) * (diameter + 1.0);
  return clamp(diameter * 0.5 + 0.5 - r, 0.0, 1.0);
}

// Particules fines et nettes (direction artistique, THE_PLAN §3.1) : un diamètre voulu en pixels CSS devient
// un diamètre en pixels du tampon (rapport de pixels compris). Sous un pixel du tampon, le point garde 1 px et
// son éclat baisse d'autant : pas de scintillement de sous-pixel, même énergie à l'écran.
// La sprite fait un pixel de plus que le disque : marge du bord adouci (particle-disc.glsl).
float particleDiameter(float cssPx, float pixelRatio, inout float alpha) {
  float d = cssPx * pixelRatio;
  alpha *= clamp(d, 0.0, 1.0);
  return max(d, 1.0);
}

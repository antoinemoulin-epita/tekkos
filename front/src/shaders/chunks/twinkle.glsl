// Scintillement semé : chaque étoile a sa fréquence et sa phase, tirées de aSeed.
// amount = 0 : lumière fixe (mouvement réduit, captures figées). Pas de boucle ni de branche.
float twinkle(float seed, float time, float amount) {
  float speed = 0.6 + seed * 1.9;
  float wave = sin(time * speed + seed * 6.2831853);
  float wave2 = sin(time * speed * 2.7 + seed * 17.0);
  return 1.0 + amount * (0.22 * wave + 0.1 * wave2);
}

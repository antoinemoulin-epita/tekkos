// Lumière chaude commune (world/light.js) : une lumière directionnelle (uLightDir, repère du monde, vers la
// lumière) et une rampe de cinq couleurs (uRamp : braise, orange profond, ambre, or, crème). Pas de boucle,
// pas de branche.
uniform vec3 uLightDir;
uniform vec3 uRamp[5];

// Couleur de la rampe pour un éclairement s (0 : ombre, 1 : pleine lumière).
vec3 warmRamp(float s) {
  vec3 c = mix(uRamp[0], uRamp[1], smoothstep(0.0, 0.22, s));
  c = mix(c, uRamp[2], smoothstep(0.16, 0.42, s));
  c = mix(c, uRamp[3], smoothstep(0.36, 0.66, s));
  return mix(c, uRamp[4], smoothstep(0.6, 0.92, s));
}

// Diffus enveloppé (« wrap ») : la lumière déborde un peu au-delà du terminateur, sans jamais remplir l'ombre.
float wrapDiffuse(float ndl, float wrap) {
  return clamp((ndl + wrap) / (1.0 + wrap), 0.0, 1.0);
}

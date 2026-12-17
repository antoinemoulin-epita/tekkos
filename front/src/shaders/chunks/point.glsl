// Disque lumineux d'un point (gl_PointCoord) : cœur net et halo doux. Renvoie l'alpha de forme.
float pointDisc(vec2 coord, out float core) {
  float d = length(coord - 0.5) * 2.0;
  core = 1.0 - smoothstep(0.0, 0.34, d);
  float halo = pow(max(1.0 - d, 0.0), 3.0);
  return core + halo * 0.55;
}

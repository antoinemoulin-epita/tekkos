// Éclats du prisme (M9) : déclarations injectées dans le shader de sommets du verre (MeshPhysicalMaterial,
// onBeforeCompile dans Prism.js). Chaque éclat tourne autour de son centre et s'écarte selon uShatter ;
// à uShatter = 0, les éclats reforment exactement le prisme. Le léger flottement (uTime) s'annule avec lui.
uniform float uShatter;
uniform float uTime;

attribute vec3 aCenter;   // centre de l'éclat (repère du prisme)
attribute vec4 aSpin;     // axe de rotation (xyz, unitaire), angle maximal (w, radians)
attribute vec3 aDrift;    // déplacement de l'éclat à uShatter = 1
attribute float aInner;   // 1 : face de coupe

varying float vInner;

// Rotation de v autour d'un axe unitaire (formule de Rodrigues).
vec3 shardRotate(vec3 v, vec3 axis, float angle) {
  float c = cos(angle);
  float s = sin(angle);
  return v * c + cross(axis, v) * s + axis * dot(axis, v) * (1.0 - c);
}

float shardAngle() {
  return aSpin.w * uShatter * (1.0 + 0.25 * sin(uTime * 0.7 + aSpin.w * 3.0));
}

vec3 shardOffset() {
  return aCenter + aDrift * uShatter * (1.0 + 0.08 * sin(uTime * 0.9 + aSpin.w * 5.0));
}

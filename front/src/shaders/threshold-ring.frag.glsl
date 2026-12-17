// Anneau du seuil : le rayon de l'image est la distance cosinus (0 au centre, uRange au bord).
// Anneau du seuil en pointillé (comme le cadran HTML), anneaux de repère à 0,2 / 0,4 / 0,6 / 0,8,
// et un écho par passage du top qui tombe du bord vers sa distance réelle : dedans (chaud) ou dehors (froid).
#define MAX_ECHOES 16

uniform float uThreshold;
uniform float uRange;
uniform float uEchoes[MAX_ECHOES];  // distances ; < 0 : pas d'écho
uniform float uAngles[MAX_ECHOES];
uniform float uFall;                // 0 à 1 : chute des échos (décalés par rang)
uniform float uOpacity;
uniform float uRingGlow;
uniform vec3 uWarm;
uniform vec3 uCold;
uniform vec3 uLine;

varying vec2 vUv;

void main() {
  float r = length(vUv) * uRange;
  float aa = max(fwidth(r), 1e-4);
  float angle = atan(vUv.y, vUv.x);

  float ringLine = 1.0 - smoothstep(aa * 0.8, aa * 2.4, abs(r - uThreshold));
  float dash = step(0.45, fract(angle / 6.2831853 * 56.0));
  float threshold = ringLine * dash * (1.0 + uRingGlow);

  float g = abs(fract(r / 0.2 + 0.5) - 0.5) * 0.2;
  float grid = (1.0 - smoothstep(aa * 0.4, aa * 1.4, g)) * step(0.1, r) * (1.0 - smoothstep(0.78, 0.84, r));

  vec3 color = uLine * (threshold * 1.1 + grid * 0.18);
  float alpha = threshold * 0.85 + grid * 0.22;

  for (int i = 0; i < MAX_ECHOES; i++) {
    float d = uEchoes[i];
    if (d < 0.0) continue;
    float local = clamp((uFall - float(i) * 0.06) / 0.5, 0.0, 1.0);
    float eased = 1.0 - pow(1.0 - local, 3.0);
    float radius = mix(uRange * 0.98, min(d, uRange * 0.98), eased) / uRange;
    vec2 pos = vec2(cos(uAngles[i]), sin(uAngles[i])) * radius;
    float dd = length(vUv - pos);
    float dotShape = 1.0 - smoothstep(0.012, 0.02, dd);
    float halo = exp(-dd * dd / 0.0012) * 0.45;
    float inside = step(d, uThreshold);
    vec3 echoColor = mix(uCold, uWarm, inside);
    float strength = (dotShape + halo) * step(0.001, local);
    color += echoColor * strength * (1.2 + inside * 0.6);
    alpha += strength;
  }

  alpha = clamp(alpha, 0.0, 1.0) * uOpacity * (1.0 - smoothstep(0.96, 1.0, length(vUv)));
  if (alpha < 0.003) discard;
  gl_FragColor = vec4(color, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}

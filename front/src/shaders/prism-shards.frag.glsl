// Éclats du prisme (M9) : déclarations injectées dans le shader de fragments du verre. La lueur rouge
// d'alerte (uAlert, déjà filtrée par le garde-fou des 3 clignements par seconde) souligne les bords des
// éclats et teinte légèrement les faces de coupe (vInner), l'intérieur du verre brisé.
uniform vec3 uAlertColor;
uniform float uAlert;

varying float vInner;

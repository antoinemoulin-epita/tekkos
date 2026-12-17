/**
 * État partagé des étoiles d'exemple (M2, M3) : vrai tant que la galaxie montre le jeu de démonstration
 * de la page d'accueil. Règle (THE_PLAN §6 M3) : jamais d'étoiles d'exemple mélangées aux vraies, ni
 * d'étoiles d'exemple sur une page d'utilisateur connecté.
 *
 * M2 le passe à vrai en posant les données d'exemple ; toute donnée réelle (tekkos:galaxy, écouté par le
 * régisseur) le repasse à faux ; le régisseur et M3 vident la galaxie si l'exemple est encore là quand un
 * utilisateur connecté arrive.
 */
export const sample = { shown: false };

/** Galaxie vide (mêmes clés que bridge/data.js EMPTY_GALAXY). */
export const EMPTY_SAMPLE = Object.freeze({ version: 1, layout: 'constellations', documents: [], stars: [] });

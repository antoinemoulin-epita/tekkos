/**
 * GSAP des séquences : enregistrement unique des plugins utilisés par les moments (THE_PLAN §6).
 *
 * eases.js enregistre déjà CustomEase et crée les courbes nommées (il est importé par le monde, pour la
 * caméra) ; ce module y ajoute SplitText (M5) et ScrollTrigger (récit de l'accueil, M2), une seule fois.
 * Les plugins du palier 4 (Flip, MorphSVG, DrawSVG) s'ajouteront ici.
 *
 * Importé seulement par les séquences et le régisseur (morceau chargé avec le monde) : ces plugins ne
 * pèsent pas sur le JS de l'interface. Exception : l'ouverture (m01-ouverture.js), jouée avant le monde,
 * n'importe que gsap et eases.js (aucun plugin) pour rester légère.
 */
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import { EASES } from './eases.js';

gsap.registerPlugin(SplitText, ScrollTrigger);

export { gsap, ScrollTrigger, SplitText, EASES };

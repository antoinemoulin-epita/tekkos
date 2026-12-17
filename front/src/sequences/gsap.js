/**
 * GSAP des séquences : enregistrement unique des plugins utilisés par les moments (THE_PLAN §6).
 *
 * eases.js enregistre déjà CustomEase et crée les courbes nommées (il est importé par le monde, pour la
 * caméra) ; ce module y ajoute SplitText, seul autre plugin dont les séquences M4 à M7 ont besoin. Les
 * plugins des paliers 3 et 4 (ScrollTrigger, Flip, MorphSVG, DrawSVG) s'ajouteront ici, une seule fois.
 *
 * Importé seulement par les séquences et le régisseur (morceau chargé avec le monde) : SplitText ne pèse
 * pas sur le JS de l'interface.
 */
import { gsap } from 'gsap';
import { SplitText } from 'gsap/SplitText';
import { EASES } from './eases.js';

gsap.registerPlugin(SplitText);

export { gsap, SplitText, EASES };

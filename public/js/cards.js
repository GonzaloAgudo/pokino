// Cartas españolas: imágenes de la baraja «Naipes libres» recortadas en public/cards/.
import { rankOf, suitOf, cardName, DECK } from './rules.js';

const src = (c) => `cards/${c}.webp`;

/** Carta para el cartón, el historial y la mesa (con el número bien visible). */
export function cardHtml(c, extra = '') {
  const name = cardName(c, false);
  return `<div class="card s-${suitOf(c)} ${extra}" data-c="${c}" title="${name}">
    <img src="${src(c)}" alt="${name}" draggable="false"><span class="rk">${rankOf(c)}</span></div>`;
}

/** Carta grande (la última cantada). */
export function bigCardHtml(c) {
  return `<div class="bigcard" data-c="${c}"><img src="${src(c)}" alt="${cardName(c, false)}" draggable="false"></div>`;
}

/** Dorso de la baraja. */
export const backHtml = (txt = '') =>
  `<div class="bigcard back"><img src="cards/dorso.webp" alt="" draggable="false">${txt ? `<span>${txt}</span>` : ''}</div>`;

/** Descarga todas las cartas al principio para que no parpadeen al cantarlas. */
export function preloadCards() {
  [...DECK, 'dorso'].forEach((c) => { const i = new Image(); i.src = src(c); });
}

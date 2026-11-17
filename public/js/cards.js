// Dibujo de las cartas españolas (SVG propio, sin imágenes externas).
import { rankOf, suitOf, RANK_LABEL, cardName } from './rules.js';

const SUIT_SVG = {
  // Oros: moneda dorada
  o: `<circle cx="20" cy="20" r="15" fill="#f0c33c" stroke="#a8740c" stroke-width="2.2"/>
      <circle cx="20" cy="20" r="9.5" fill="none" stroke="#a8740c" stroke-width="1.6"/>
      <circle cx="20" cy="20" r="3.4" fill="#c8322b"/>
      <path d="M20 5.5v4M20 30.5v4M5.5 20h4M30.5 20h4" stroke="#a8740c" stroke-width="1.6"/>`,
  // Copas: cáliz rojo
  c: `<path d="M8.5 6h23c0 11-4 15.5-8.6 17v5.5h5.3v5H11.8v-5h5.3V23C12.5 21.5 8.5 17 8.5 6z"
        fill="#d23a2f" stroke="#7d1f16" stroke-width="1.8" stroke-linejoin="round"/>
      <path d="M12 9.5h16" stroke="#f6c64a" stroke-width="2.2"/>`,
  // Espadas: espada azul
  e: `<path d="M20 2.5l3.4 6.3v18h-6.8v-18z" fill="#5d8fd6" stroke="#23497f" stroke-width="1.6" stroke-linejoin="round"/>
      <path d="M20 9v16" stroke="#cfe0f7" stroke-width="1.2"/>
      <rect x="9.5" y="26.5" width="21" height="3.8" rx="1.9" fill="#23497f"/>
      <rect x="18" y="30.3" width="4" height="5" fill="#8a5a2b"/>
      <circle cx="20" cy="36.6" r="2.3" fill="#23497f"/>`,
  // Bastos: garrote verde
  b: `<path d="M16 37L13.6 11C13 4.5 16 2.5 20 2.5s7 2 6.4 8.5L24 37c-2.6 1.6-5.4 1.6-8 0z"
        fill="#3f9a45" stroke="#1f5a24" stroke-width="1.8" stroke-linejoin="round"/>
      <circle cx="17.4" cy="13" r="2" fill="#8fd67f"/><circle cx="22.8" cy="20" r="2" fill="#8fd67f"/>
      <circle cx="18" cy="27.5" r="1.8" fill="#8fd67f"/>`,
};

export const suitSvg = (s, cls = '') => `<svg class="suit ${cls}" viewBox="0 0 40 40" aria-hidden="true">${SUIT_SVG[s]}</svg>`;

const FIG = { 10: 'Sota', 11: 'Caballo', 12: 'Rey' };

/** Carta compacta para el cartón y el historial. */
export function cardHtml(c, extra = '') {
  const s = suitOf(c), n = rankOf(c);
  return `<div class="card s-${s} ${n >= 10 ? 'fig' : ''} ${extra}" data-c="${c}" title="${cardName(c, false)}">
    <span class="rk">${RANK_LABEL[n]}</span>${suitSvg(s)}</div>`;
}

/** Carta grande (la última cantada). */
export function bigCardHtml(c) {
  const s = suitOf(c), n = rankOf(c);
  const name = cardName(c, false);
  return `<div class="bigcard s-${s}">
    <span class="rk tl">${RANK_LABEL[n]}</span>
    ${suitSvg(s, 'mid')}
    ${n >= 10 ? `<span class="fig">${FIG[n]}</span>` : ''}
    <span class="rk br">${RANK_LABEL[n]}</span>
    <span class="sr">${name}</span></div>`;
}

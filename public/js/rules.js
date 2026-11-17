// Reglas del Pokino: baraja española de 40 cartas, cartones 5×5 y los 6 premios.
// Las casillas del cartón se numeran de 0 a 24 por filas (fila*5 + columna).

export const SUITS = ['o', 'c', 'e', 'b'];
export const RANKS = [1, 2, 3, 4, 5, 6, 7, 10, 11, 12];
export const DECK = SUITS.flatMap((s) => RANKS.map((n) => s + n));

export const SUIT_NAME = { o: 'oros', c: 'copas', e: 'espadas', b: 'bastos' };
const RANK_NAME = { 1: 'as', 2: 'dos', 3: 'tres', 4: 'cuatro', 5: 'cinco', 6: 'seis', 7: 'siete', 10: 'sota', 11: 'caballo', 12: 'rey' };
export const RANK_LABEL = { 1: '1', 2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 10: 'S', 11: 'C', 12: 'R' };

export const suitOf = (c) => c[0];
export const rankOf = (c) => Number(c.slice(1));

/** «el as de oros», «la sota de copas»… */
export function cardName(c, withArticle = true) {
  const n = rankOf(c);
  const art = n === 10 ? 'la ' : 'el ';
  return (withArticle ? art : '') + RANK_NAME[n] + ' de ' + SUIT_NAME[suitOf(c)];
}

export const PRIZES = ['centro', 'full', 'poker', 'esquina', 'estampa', 'pokino'];
export const PRIZE_NAME = { centro: 'Centro', full: 'Full', poker: 'Póker', esquina: 'Esquina', estampa: 'Estampa', pokino: 'POKINO' };
const FEM = { esquina: true, estampa: true };
/** «el Centro», «la Estampa» */
export const elP = (p) => (FEM[p] ? 'la ' : 'el ') + PRIZE_NAME[p];
/** «del Centro», «de la Estampa» */
export const delP = (p) => (FEM[p] ? 'de la ' : 'del ') + PRIZE_NAME[p];

export const PRIZE_DESC = {
  centro: 'La carta del centro del cartón',
  full: 'Las 5 cartas de la 2ª fila',
  poker: 'Las 4 cartas del mismo número de la 1ª fila',
  esquina: 'Las 4 esquinas del cartón',
  estampa: 'Las 4 cartas de una de las esquinas (bloque 2×2)',
  pokino: '5 en línea (horizontal, vertical o diagonal), salvo la fila del Full',
};

const row = (r) => [0, 1, 2, 3, 4].map((c) => r * 5 + c);
const col = (c) => [0, 1, 2, 3, 4].map((r) => r * 5 + c);
export const FULL_ROW = row(1);
const POKINO_LINES = [
  row(0), row(2), row(3), row(4),
  col(0), col(1), col(2), col(3), col(4),
  [0, 6, 12, 18, 24], [4, 8, 12, 16, 20],
];
const ESTAMPAS = [[0, 1, 5, 6], [3, 4, 8, 9], [15, 16, 20, 21], [18, 19, 23, 24]];

export function shuffle(a) {
  const out = a.slice();
  const rnd = new Uint32Array(out.length);
  crypto.getRandomValues(rnd);
  for (let i = out.length - 1; i > 0; i--) {
    const j = rnd[i] % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Cartón de 25 cartas distintas; la 1ª fila lleva los 4 palos de un número más otra carta. */
export function makeBoard() {
  const rank = shuffle(RANKS)[0];
  const four = SUITS.map((s) => s + rank);
  const rest = shuffle(DECK.filter((c) => rankOf(c) !== rank));
  const first = shuffle([...four, rest[0]]);
  return [...first, ...rest.slice(1, 21)];
}

/** Grupos de casillas que dan cada premio (varias alternativas para Estampa y Pokino). */
export function patterns(prize, board) {
  switch (prize) {
    case 'centro': return [[12]];
    case 'full': return [FULL_ROW];
    case 'poker': {
      const cnt = {};
      row(0).forEach((i) => { const n = rankOf(board[i]); cnt[n] = (cnt[n] || 0) + 1; });
      const n = Number(Object.keys(cnt).find((k) => cnt[k] === 4));
      return [row(0).filter((i) => rankOf(board[i]) === n)];
    }
    case 'esquina': return [[0, 4, 20, 24]];
    case 'estampa': return ESTAMPAS;
    case 'pokino': return POKINO_LINES;
    default: return [];
  }
}

/** Casillas del Póker (para resaltarlas en el cartón). */
export const pokerCells = (board) => patterns('poker', board)[0];

/**
 * ¿Está completo el premio con las cartas cantadas?
 * calledIdx: { carta: orden en que salió }. Devuelve la alternativa que se completó
 * antes: { cells, at (orden de la carta que lo completó), last (casilla de esa carta) } o null.
 */
export function check(prize, board, calledIdx) {
  let best = null;
  for (const cells of patterns(prize, board)) {
    let at = -1, last = null, ok = true;
    for (const i of cells) {
      const k = calledIdx[board[i]];
      if (k === undefined) { ok = false; break; }
      if (k > at) { at = k; last = i; }
    }
    if (ok && (!best || at < best.at)) best = { cells, at, last };
  }
  return best;
}

/** Cartas cantadas (objeto o array de RTDB) → { carta: orden }. */
export function calledIndex(called) {
  const out = {};
  const arr = toArray(called);
  arr.forEach((c, i) => { if (c) out[c] = i; });
  return out;
}

export function toArray(v) {
  if (!v) return [];
  if (Array.isArray(v)) return v;
  const out = [];
  Object.keys(v).forEach((k) => { out[Number(k)] = v[k]; });
  return out;
}

// Árbitro de la sala: lo ejecuta solo el anfitrión (meta.host). Canta las cartas,
// comprueba los cantes, reparte los vasos y prepara cada jugada. Si el anfitrión se
// desconecta, otro jugador pasa a ser anfitrión y su dispositivo toma el relevo.
import { r, D, now } from './fb.js';
import { DECK, PRIZES, PRIZE_NAME, elP, delP, makeBoard, shuffle, check, calledIndex, toArray } from './rules.js';

export const CHECK_MS = 3500;          // pausa para «comprobar la jugada» tras un cante
export const STAKE = PRIZES.length;    // 1 ficha en cada vaso

const cap = (s) => s[0].toUpperCase() + s.slice(1);
const byOrder = (players) => (a, b) => (players[a]?.order || 0) - (players[b]?.order || 0);

export function createReferee(code, me, getS) {
  const base = `rooms/${code}`;
  const ref = (p = '') => r(base + (p ? '/' + p : ''));
  let timer = null, offClaims = null, busy = false, lastBeat = 0;
  const queue = [];

  const name = (id) => getS()?.players?.[id]?.name || 'Alguien';
  const log = (txt, kind = 'info', to = null) =>
    D.push(ref('log'), { t: D.serverTimestamp(), txt, kind, ...(to ? { to } : {}) });

  function start() {
    offClaims = D.onChildAdded(ref('claims'), (s) => { queue.push([s.key, s.val()]); pump(); });
    timer = setInterval(() => { if (!busy) pump(); }, 300);
  }
  function stop() {
    if (offClaims) offClaims();
    clearInterval(timer);
    offClaims = null; timer = null;
  }

  // Todo se hace en serie para que el estado local esté al día entre escritura y escritura.
  async function pump() {
    if (busy) return;
    busy = true;
    try {
      while (queue.length) {
        const [key, c] = queue.shift();
        await D.remove(ref('claims/' + key));
        await processClaim(c);
      }
      await tick();
    } catch (e) {
      console.error('árbitro', e);
    } finally {
      busy = false;
    }
  }

  async function processClaim(c) {
    const S = getS();
    const R = S?.round;
    if (!c || !R || R.n !== c.n || R.status !== 'playing' || S.meta?.status !== 'playing') return;
    const P = PRIZE_NAME[c.prize];
    if (!P) return;
    const steal = c.target !== c.by;
    const won = R.results?.[c.prize];
    if (won) {
      log(`${cap(elP(c.prize))} ya se lo llevó ${won.winners.map(name).join(' y ')}`, 'bad', c.by);
      return;
    }
    const board = R.boards?.[c.target];
    if (!board) return;
    const res = check(c.prize, board, calledIndex(R.called));
    if (!res) {
      log(steal ? `${name(c.by)} cantó ${P} por ${name(c.target)}… ¡pero no lo tiene!`
                : `${name(c.by)} cantó ${P}… ¡pero no lo tiene!`, 'bad');
      return;
    }
    const pend = R.pending?.[c.prize];
    if (steal) {
      if (pend?.winners?.[c.target]) { log(`${name(c.target)} ya había cantado ${elP(c.prize)}`, 'bad', c.by); return; }
      const called = toArray(R.called).length;
      const marked = !!R.marks?.[c.target]?.[res.last];
      if (!marked && called - 1 <= res.at) {
        log(`Todavía no: ${name(c.target)} tiene que poner su ficha o debe salir otra carta`, 'bad', c.by);
        return;
      }
    }
    if (pend?.winners?.[c.by]) return;
    const val = steal ? c.target : true;
    if (pend) {
      await D.set(ref(`round/pending/${c.prize}/winners/${c.by}`), val);
      log(`${name(c.by)} también canta ${P}`, 'sing');
    } else {
      await D.set(ref(`round/pending/${c.prize}`), { until: now() + CHECK_MS, first: c.by, winners: { [c.by]: val } });
      log(steal ? `¡${name(c.by)} canta ${P} por ${name(c.target)}, que se ha despistado!`
                : `¡${name(c.by)} canta ${P}!`, 'sing');
    }
  }

  async function tick() {
    const S = getS();
    if (!S?.meta || S.meta.status !== 'playing' || S.meta.host !== me) return;
    // Latido: si el anfitrión deja de darlo (móvil bloqueado), otro jugador toma el relevo.
    if (now() - lastBeat > 3000) { lastBeat = now(); D.set(ref('beat'), now()); }
    const R = S.round;
    if (!R) return;
    const pending = R.pending || {};
    const due = Object.keys(pending).filter((p) => now() >= (pending[p].until || 0));
    if (due.length) {
      // Si sale el POKINO se cierra la jugada (salvo en la última): se resuelven también los demás cantes en curso.
      await settle(due.includes('pokino') && !S.meta.ending ? Object.keys(pending) : due);
      return;
    }
    if (R.status !== 'playing' || Object.keys(pending).length || S.meta.paused) return;
    const called = toArray(R.called);
    if (called.length >= DECK.length) return;
    if (now() >= (R.nextAt || 0)) {
      const k = called.length;
      await D.update(ref('round'), { [`called/${k}`]: R.deck[k], nextAt: now() + (S.meta.speed || 5000) });
    }
  }

  async function settle(prizes) {
    const S = getS();
    const R = S.round;
    const chips = {};
    const upd = {};
    let pots = { ...(S.pots || {}) };
    for (const p of prizes) {
      const pend = R.pending[p];
      const ids = Object.keys(pend.winners || {}).sort((a, b) => (a === pend.first ? -1 : b === pend.first ? 1 : 0));
      if (!ids.length) { upd[`round/pending/${p}`] = null; continue; }
      const pot = pots[p] || 0;
      const each = Math.floor(pot / ids.length);
      const rem = pot - each * ids.length;
      ids.forEach((id, i) => {
        const base0 = chips[id] ?? (S.players?.[id]?.chips || 0);
        chips[id] = base0 + each + (i === 0 ? rem : 0);
      });
      const stolen = {};
      ids.forEach((id) => { if (typeof pend.winners[id] === 'string') stolen[id] = pend.winners[id]; });
      pots[p] = 0;
      upd[`pots/${p}`] = 0;
      upd[`round/pending/${p}`] = null;
      upd[`round/results/${p}`] = { winners: ids, each, rem, pot, stolen };
      log(`💰 ${ids.map(name).join(' y ')} ${ids.length > 1 ? 'se reparten' : 'se lleva'} ${pot} ficha${pot === 1 ? '' : 's'} ${delP(p)}`, 'win');
    }
    const results = { ...(R.results || {}) };
    prizes.forEach((p) => { if (upd[`round/results/${p}`]) results[p] = true; });
    // Jugada normal: termina con el POKINO. Última jugada: sigue hasta cantar los 6 premios.
    const allSung = PRIZES.every((p) => results[p]);
    const over = S.meta.ending ? allSung : !!results.pokino;
    Object.entries(chips).forEach(([id, v]) => { upd[`players/${id}/chips`] = v; });
    upd['round/nextAt'] = now() + (S.meta.speed || 5000);
    if (over) {
      upd['round/status'] = 'over';
      upd['round/endedAt'] = now();
      if (S.meta.ending) upd['meta/status'] = 'final';
    }
    await D.update(ref(), upd);
  }

  return { start, stop };
}

/** Prepara una jugada nueva: cada jugador pone 1 ficha en cada vaso y recibe un cartón. */
export async function startRound(code, S) {
  const players = S.players || {};
  const ids = Object.keys(players).filter((id) => players[id].online !== false && players[id].name).sort(byOrder(players));
  const active = ids.filter((id) => (players[id].chips || 0) >= STAKE);
  if (!active.length) { await D.update(r(`rooms/${code}/meta`), { status: 'final' }); return; }
  const upd = {};
  active.forEach((id) => { upd[`players/${id}/chips`] = players[id].chips - STAKE; });
  PRIZES.forEach((p) => { upd[`pots/${p}`] = (S.pots?.[p] || 0) + active.length; });
  const boards = {}, act = {};
  active.forEach((id) => { boards[id] = makeBoard(); act[id] = true; });
  // Baraja y canta el jugador situado a la derecha del anterior.
  const prev = S.round?.dealer;
  const pi = active.indexOf(prev);
  const dealer = prev && pi >= 0 ? active[(pi + 1) % active.length]
    : prev ? (active.find((id) => (players[id].order || 0) > (players[prev]?.order || 0)) || active[0])
    : active[0];
  upd.round = {
    n: (S.round?.n || 0) + 1,
    status: 'playing',
    deck: shuffle(DECK),
    boards, active: act, dealer,
    nextAt: now() + 4500,
    started: now(),
  };
  upd.claims = null;
  upd.beat = now();
  upd['meta/status'] = 'playing';
  await D.update(r(`rooms/${code}`), upd);
}

/** Empieza una partida desde la sala de espera: fichas iniciales y vasos vacíos. */
export async function startGame(code, S) {
  const players = S.players || {};
  const chips0 = S.meta.chips0 || 100;
  const fresh = { ...S, players: {}, pots: {}, round: null, meta: { ...S.meta, ending: false } };
  const upd = { pots: null, round: null, 'meta/ending': false, 'meta/paused': false, log: null };
  Object.keys(players).forEach((id) => {
    if (!players[id].name) return;
    upd[`players/${id}/chips`] = chips0;
    fresh.players[id] = { ...players[id], chips: chips0 };
  });
  await D.update(r(`rooms/${code}`), upd);
  await startRound(code, fresh);
}

/** El anfitrión decide terminar: se juega una última jugada que no acaba hasta cantar los 6 premios. */
export async function endGame(code, S) {
  await D.update(r(`rooms/${code}/meta`), { ending: true });
  await startRound(code, { ...S, meta: { ...S.meta, ending: true } });
}

/** Volver a la sala de espera para otra partida. */
export async function backToLobby(code, S) {
  const upd = { pots: null, round: null, claims: null, 'meta/status': 'lobby', 'meta/ending': false, 'meta/paused': false };
  Object.keys(S.players || {}).forEach((id) => { upd[`players/${id}/chips`] = S.meta.chips0 || 100; });
  await D.update(r(`rooms/${code}`), upd);
}

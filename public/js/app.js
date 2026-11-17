// Pokino online: interfaz del jugador (inicio, sala, partida y final).
import { r, D, now } from './fb.js';
import {
  DECK, SUITS, RANKS, PRIZES, PRIZE_NAME, PRIZE_DESC, FULL_ROW,
  cardName, calledIndex, toArray, check, pokerCells,
} from './rules.js';
import { cardHtml, bigCardHtml, backHtml, preloadCards } from './cards.js';
preloadCards();
import { createReferee, startRound, startGame, endGame, backToLobby, STAKE, CHECK_MS } from './referee.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* sin almacenamiento */ } },
};

let me = store.get('pk_pid');
if (!me) { me = 'p' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-3); store.set('pk_pid', me); }

let code = null;          // sala actual
let S = null;             // estado completo de la sala
let unsubs = [];
let referee = null;
let joinedAt = 0;
let soundOn = store.get('pk_sound') !== '0';
let sheetKind = null;     // qué hoja inferior está abierta (para refrescarla)
let sheetArg = null;

// ---------- utilidades de interfaz ----------
function show(id) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('on', s.id === id));
}

function toast(txt, kind = 'info', ms = 3200) {
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.textContent = txt;
  $('#toasts').appendChild(el);
  requestAnimationFrame(() => el.classList.add('in'));
  setTimeout(() => { el.classList.remove('in'); setTimeout(() => el.remove(), 400); }, ms);
}

const pname = (id) => S?.players?.[id]?.name || '¿?';
const isHost = () => S?.meta?.host === me;
const sortedPlayers = () => Object.entries(S?.players || {})
  .filter(([, p]) => p && p.name)
  .sort((a, b) => (a[1].order || 0) - (b[1].order || 0));

// ---------- sonido y voz ----------
let actx = null;
function beep(freqs, dur = 0.12, type = 'triangle', vol = 0.12) {
  if (!soundOn) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    let t = actx.currentTime;
    freqs.forEach((f) => {
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = type; o.frequency.value = f;
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g).connect(actx.destination);
      o.start(t); o.stop(t + dur);
      t += dur * 0.8;
    });
  } catch { /* sin audio */ }
}
let voice = null;
function pickVoice() {
  if (!('speechSynthesis' in window)) return;
  const vs = speechSynthesis.getVoices();
  voice = vs.find((v) => v.lang === 'es-ES') || vs.find((v) => (v.lang || '').startsWith('es')) || null;
}
if ('speechSynthesis' in window) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
function say(txt) {
  if (!soundOn || !('speechSynthesis' in window)) return;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(txt);
    u.lang = 'es-ES'; u.rate = 1.05;
    if (voice) u.voice = voice;
    speechSynthesis.speak(u);
  } catch { /* sin voz */ }
}
// iOS solo deja hablar/sonar tras un toque del usuario.
let unlocked = false;
document.addEventListener('pointerdown', () => {
  if (unlocked) return;
  unlocked = true;
  try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); actx.resume(); } catch { /* */ }
  try { if ('speechSynthesis' in window) speechSynthesis.speak(new SpeechSynthesisUtterance('')); } catch { /* */ }
}, { capture: true });

// ---------- inicio ----------
$('#name').value = store.get('pk_name') || '';
const urlCode = (new URLSearchParams(location.search).get('c') || '').toUpperCase();
if (urlCode) $('#code').value = urlCode;
$('#code').addEventListener('input', (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z]/g, ''); });

// abanico decorativo de cartas
$('#fan').innerHTML = ['o1', 'c12', 'e7', 'b11', 'o10'].map((c, i) => `<div class="fc" style="--i:${i - 2}">${cardHtml(c)}</div>`).join('');

function getName() {
  const n = $('#name').value.trim().replace(/\s+/g, ' ').slice(0, 14);
  if (!n) { toast('Escribe tu nombre primero', 'bad'); $('#name').focus(); return null; }
  store.set('pk_name', n);
  return n;
}

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const randCode = () => Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('');

$('#create').addEventListener('click', async () => {
  const name = getName();
  if (!name) return;
  $('#create').disabled = true;
  try {
    let c = randCode();
    for (let i = 0; i < 8; i++) {
      if (!(await D.get(r(`rooms/${c}/meta`))).exists()) break;
      c = randCode();
    }
    await D.set(r(`rooms/${c}`), {
      meta: { host: me, created: D.serverTimestamp(), status: 'lobby', chips0: 100, speed: 5500 },
      players: { [me]: { name, chips: 100, order: Date.now(), online: true } },
    });
    enter(c);
  } catch (e) {
    console.error(e);
    toast('No se pudo crear la sala. ¿Tienes conexión?', 'bad');
  } finally {
    $('#create').disabled = false;
  }
});

async function joinRoom(c) {
  const name = getName();
  if (!name) return;
  c = (c || '').toUpperCase();
  if (!/^[A-Z]{4}$/.test(c)) { toast('El código tiene 4 letras', 'bad'); return; }
  try {
    const meta = (await D.get(r(`rooms/${c}/meta`))).val();
    if (!meta) { toast('No existe ninguna sala con ese código', 'bad'); return; }
    const mine = (await D.get(r(`rooms/${c}/players/${me}`))).val();
    if (mine && mine.name) await D.update(r(`rooms/${c}/players/${me}`), { name, online: true });
    else await D.set(r(`rooms/${c}/players/${me}`), { name, chips: meta.chips0 || 100, order: Date.now(), online: true });
    enter(c);
  } catch (e) {
    console.error(e);
    toast('No se pudo entrar. ¿Tienes conexión?', 'bad');
  }
}
$('#join').addEventListener('click', () => joinRoom($('#code').value));
$('#code').addEventListener('keydown', (e) => { if (e.key === 'Enter') joinRoom($('#code').value); });

// ---------- entrar / salir ----------
function enter(c) {
  code = c;
  store.set('pk_room', c);
  history.replaceState(null, '', '?c=' + c);
  joinedAt = now();
  lastSpoken = null;
  boardKey = null;
  lastCardKey = '';
  lastRecentKey = null;
  const onlineRef = r(`rooms/${c}/players/${me}/online`);
  unsubs.push(D.onValue(r('.info/connected'), (s) => {
    if (!s.val() || code !== c) return;
    D.onDisconnect(r(`rooms/${c}/players/${me}`)).update({ online: false, offAt: D.serverTimestamp() });
    D.get(r(`rooms/${c}/players/${me}/name`)).then((n) => { if (n.exists() && code === c) D.set(onlineRef, true); });
  }));
  unsubs.push(D.onValue(r(`rooms/${c}`), (snap) => {
    S = snap.val();
    if (!S || !S.meta) { leave(true); toast('La sala ya no existe', 'bad'); return; }
    if (!S.players?.[me]?.name) { leave(true); toast('Ya no estás en la sala', 'bad'); return; }
    render();
  }));
  unsubs.push(D.onChildAdded(D.query(r(`rooms/${c}/log`), D.limitToLast(1)), (s) => onLog(s.val())));
}

async function leave(silent = false) {
  const c = code;
  unsubs.forEach((u) => { try { u(); } catch { /* */ } });
  unsubs = [];
  if (referee) { referee.stop(); referee = null; }
  code = null;
  const st = S?.meta?.status;
  S = null;
  store.del('pk_room');
  history.replaceState(null, '', location.pathname);
  closeSheet();
  show('home');
  if (!c || silent) return;
  const pref = r(`rooms/${c}/players/${me}`);
  try {
    await D.onDisconnect(pref).cancel();
    if (st === 'lobby') await D.remove(pref);
    else await D.update(pref, { online: false, offAt: 0 });
  } catch { /* */ }
}

// ---------- registro de eventos (avisos) ----------
function onLog(e) {
  if (!e || (e.t && e.t < joinedAt - 1500)) return;
  if (e.to && e.to !== me) return;
  if (e.kind === 'sing') { beep([660, 880], 0.14, 'square', 0.08); toast(e.txt, 'sing', CHECK_MS); return; }
  if (e.kind === 'win') { beep([523, 659, 784, 1047], 0.13); toast(e.txt, 'win', 4500); return; }
  if (e.kind === 'bad') { beep([220, 160], 0.16, 'sawtooth', 0.06); toast(e.txt, 'bad'); return; }
  toast(e.txt);
}

// ---------- render principal ----------
function render() {
  syncHost();
  const st = S.meta.status;
  if (st === 'lobby') renderLobby();
  else if (st === 'playing') renderGame();
  else if (st === 'final') renderFinal();
  if (sheetKind) refreshSheet();
}

const HOST_GRACE_MS = 8000;
setInterval(() => { if (code && S?.meta) syncHost(); }, 2000);

// El anfitrión se da por perdido si lleva 8 s desconectado (margen para recargas) o si,
// en plena partida, su dispositivo lleva 12 s sin dar señales (pantalla bloqueada).
function hostGone(host) {
  const hp = S?.players?.[host];
  if (!hp) return true;
  if (hp.online === false && now() - (hp.offAt || 0) > HOST_GRACE_MS) return true;
  return S.meta.status === 'playing' && now() - (S.beat || 0) > HOST_STALE_MS;
}
const HOST_STALE_MS = 12000;

function syncHost() {
  const host = S.meta.host;
  if (host !== me && hostGone(host)) {
    const cands = sortedPlayers().filter(([id, p]) => p.online !== false && id !== host);
    if (cands[0]?.[0] === me) {
      D.runTransaction(r(`rooms/${code}/meta/host`), (cur) => {
        return hostGone(cur) ? me : undefined;
      }).catch(() => {});
    }
  }
  if (host === me && !referee) { referee = createReferee(code, me, () => S); referee.start(); }
  else if (host !== me && referee) { referee.stop(); referee = null; }
}

// ---------- sala de espera ----------
function renderLobby() {
  show('lobby');
  $('#lcode').textContent = code;
  const ps = sortedPlayers();
  $('#lcount').textContent = `(${ps.length})`;
  $('#lplayers').innerHTML = ps.map(([id, p]) => `
    <li class="${p.online === false ? 'off' : ''}">
      <span class="av" style="--h:${hue(id)}">${esc(p.name[0]).toUpperCase()}</span>
      <span class="nm">${esc(p.name)}${id === me ? ' <em>(tú)</em>' : ''}</span>
      ${id === S.meta.host ? '<span class="tag">anfitrión</span>' : ''}
    </li>`).join('');
  const host = isHost();
  $('#schips').value = String(S.meta.chips0 || 100);
  $('#sspeed').value = String(S.meta.speed || 5500);
  $('#schips').disabled = !host;
  $('#sspeed').disabled = !host;
  $('#start').hidden = !host;
  $('#lwait').textContent = host
    ? (ps.length < 2 ? 'Comparte el código con tus amigos. Puedes empezar tú solo para probar.' : '')
    : `Esperando a que ${pname(S.meta.host)} empiece la partida…`;
}
$('#schips').addEventListener('change', (e) => {
  const v = Number(e.target.value);
  const upd = { 'meta/chips0': v };
  Object.keys(S.players || {}).forEach((id) => { upd[`players/${id}/chips`] = v; });
  D.update(r(`rooms/${code}`), upd);
});
$('#sspeed').addEventListener('change', (e) => D.update(r(`rooms/${code}/meta`), { speed: Number(e.target.value) }));
$('#start').addEventListener('click', async () => {
  $('#start').disabled = true;
  try { await startGame(code, S); } finally { $('#start').disabled = false; }
});
$('#share').addEventListener('click', async () => {
  const url = `${location.origin}${location.pathname}?c=${code}`;
  const text = `¡Vente a jugar al Pokino! Código de sala: ${code}`;
  if (navigator.share) { try { await navigator.share({ title: 'Pokino', text, url }); return; } catch { /* cancelado */ } }
  try { await navigator.clipboard.writeText(`${text}\n${url}`); toast('Enlace copiado: pégalo en el grupo'); } catch { toast(url); }
});

function hue(id) { let h = 0; for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) % 360; return h; }

// ---------- partida ----------
let boardKey = null;
let lastSpoken = null;
let lastPendingKey = '';
let lastCardKey = '';
let lastRecentKey = null;

function renderGame() {
  show('game');
  const R = S.round || {};
  const called = toArray(R.called);
  const idx = calledIndex(R.called);
  const myBoard = R.boards?.[me];

  $('#gcode').textContent = code;
  $('#gnround').textContent = R.n ? (S.meta.ending ? ` · Última jugada` : ` · Jugada ${R.n}`) : '';
  const myChips = S.players?.[me]?.chips ?? 0;
  $('#mychips').innerHTML = `<span class="coin"></span>${myChips}`;

  // última carta y recientes
  const last = called[called.length - 1];
  const lastKey = `${R.n}:${last || R.status}`;
  if (lastKey !== lastCardKey) {
    lastCardKey = lastKey;
    $('#last').innerHTML = last ? bigCardHtml(last) : backHtml(R.status === 'playing' ? 'Barajando…' : '');
  }
  const recentKey = called.slice(-6).join();
  if (recentKey !== lastRecentKey) {
    lastRecentKey = recentKey;
    $('#recent').innerHTML = called.slice(-6, -1).reverse().map((c) => cardHtml(c, 'mini')).join('');
  }
  $('#count').textContent = called.length;
  $('#dealer').innerHTML = (R.dealer ? `Baraja y canta: <b>${esc(pname(R.dealer))}</b>${S.meta.paused ? ' · <b class="pa">en pausa</b>' : ''}` : '')
    + (S.meta.ending ? '<div class="lastr">🏁 Última jugada: sigue hasta cantar todos los premios</div>' : '');

  // voz: cantar la carta nueva
  const sk = `${R.n}:${called.length}`;
  if (lastSpoken === null) lastSpoken = sk;
  else if (sk !== lastSpoken) {
    lastSpoken = sk;
    if (last && R.status === 'playing') { say(cardName(last) + '.'); beep([880], 0.06, 'sine', 0.05); }
  }

  // vasos
  $('#pots').innerHTML = PRIZES.map((p) => {
    const res = R.results?.[p];
    const pend = R.pending?.[p];
    const amount = S.pots?.[p] || 0;
    const cls = res ? 'won' : pend ? 'pend' : '';
    const sub = res ? `${esc(res.winners.map(pname).join(' y '))}` : pend ? 'comprobando…' : '';
    return `<button class="pot ${p} ${cls}" data-act="potinfo" data-p="${p}">
      <span class="pn">${PRIZE_NAME[p]}</span>
      <span class="pa"><span class="coin"></span>${res ? res.pot : amount}</span>
      ${sub ? `<span class="ps">${sub}</span>` : ''}
    </button>`;
  }).join('');

  // cartón
  const key = `${R.n}|${myBoard ? 1 : 0}`;
  if (key !== boardKey) {
    boardKey = key;
    buildBoard(myBoard);
  }
  if (myBoard) {
    const marks = R.marks?.[me] || {};
    const won = new Set();
    PRIZES.forEach((p) => {
      const res = R.results?.[p];
      if (res?.winners.includes(me) && !res.stolen?.[me]) {
        const c = check(p, myBoard, idx);
        if (c) c.cells.forEach((i) => won.add(i));
      }
    });
    document.querySelectorAll('#board .cell').forEach((el) => {
      const i = Number(el.dataset.i);
      el.classList.toggle('marked', !!marks[i]);
      el.classList.toggle('win', won.has(i));
    });
  }

  // botón cantar
  $('#sing').disabled = !myBoard || R.status !== 'playing';

  // aviso de cantes en comprobación
  const pend = Object.entries(R.pending || {});
  const pk = pend.map(([p, v]) => p + Object.keys(v.winners || {}).join()).join('|');
  if (pend.length) {
    $('#banner').innerHTML = pend.map(([p, v]) => `<div class="bn">
      <span class="bell">🔔</span>
      <div><b>${esc(Object.keys(v.winners || {}).map(pname).join(' y '))}</b> canta <b class="pz">${PRIZE_NAME[p]}</b>
      <small>Comprobando la jugada…</small></div></div>`).join('');
    $('#banner').classList.add('on');
  } else {
    $('#banner').classList.remove('on');
  }
  if (pk !== lastPendingKey && pend.length) {
    const newest = pend[pend.length - 1];
    say(`¡${Object.keys(newest[1].winners || {}).map(pname).join(' y ')} canta ${PRIZE_NAME[newest[0]]}!`);
  }
  lastPendingKey = pk;

  renderOver(R);
}

function buildBoard(board) {
  const wrap = $('#boardwrap');
  if (!board) {
    wrap.innerHTML = `<div class="spect">
      <div class="big">👀</div>
      <p>${(S.players?.[me]?.chips || 0) < STAKE
        ? 'No te quedan fichas suficientes para esta jugada.'
        : 'Has llegado con la jugada empezada: entras en la siguiente.'}</p>
      <p class="small">Mientras, puedes mirar la mesa y cantar los premios de los despistados.</p>
      <button class="btn" data-act="mesa">Ver la mesa</button></div>`;
    return;
  }
  const poker = new Set(pokerCells(board));
  wrap.innerHTML = `<div id="board" class="board">${board.map((c, i) => `
    <button class="cell ${FULL_ROW.includes(i) ? 'fullrow' : ''} ${i === 12 ? 'center' : ''} ${poker.has(i) ? 'pk' : ''}" data-i="${i}" data-act="mark">
      ${cardHtml(c)}<span class="ficha"></span>
    </button>`).join('')}</div>
    <div class="legend"><span class="lg-full">Fila del Full</span><span class="lg-pk">Póker</span><span class="lg-c">Centro</span></div>`;
}

function markCell(el) {
  const R = S.round;
  const board = R?.boards?.[me];
  if (!board || R.status !== 'playing') return;
  const i = Number(el.dataset.i);
  const c = board[i];
  const idx = calledIndex(R.called);
  if (idx[c] === undefined) {
    el.classList.remove('nope'); void el.offsetWidth; el.classList.add('nope');
    return;
  }
  const on = !el.classList.contains('marked');
  el.classList.toggle('marked', on);
  if (on) beep([1200], 0.04, 'sine', 0.05);
  D.set(r(`rooms/${code}/round/marks/${me}/${i}`), on ? true : null);
}

// ---------- cantar ----------
const recentClaims = {};
function claim(prize, target = me) {
  const R = S.round;
  if (!R || R.status !== 'playing') return;
  const k = `${R.n}:${prize}:${target}`;
  if (recentClaims[k] && Date.now() - recentClaims[k] < 2500) return;
  recentClaims[k] = Date.now();
  D.push(r(`rooms/${code}/claims`), { by: me, target, prize, n: R.n, at: D.serverTimestamp() });
  closeSheet();
  beep([700], 0.08, 'square', 0.06);
}

function singSheet(target = me) {
  const R = S.round || {};
  const steal = target !== me;
  return `<h2>${steal ? `Cantar por <span class="hl">${esc(pname(target))}</span>` : '¿Qué cantas?'}</h2>
    <p class="sub">${steal
      ? 'Si se ha despistado y ya ha puesto la ficha (o ha salido otra carta), el premio es para ti.'
      : 'Elige el premio que has completado. Si no lo tienes, todos lo verán…'}</p>
    <div class="prizes">${PRIZES.map((p) => {
      const res = R.results?.[p];
      return `<button class="prize ${p}" data-act="claim" data-p="${p}" data-t="${target}" ${res ? 'disabled' : ''}>
        <span class="pn">${PRIZE_NAME[p]}</span>
        <span class="pd">${res ? 'Se lo llevó ' + esc(res.winners.map(pname).join(' y ')) : PRIZE_DESC[p]}</span>
        <span class="pa"><span class="coin"></span>${res ? res.pot : (S.pots?.[p] || 0)}</span>
      </button>`;
    }).join('')}</div>`;
}

// ---------- mesa: cartones de los demás ----------
function mesaSheet() {
  const R = S.round || {};
  const ids = sortedPlayers().map(([id]) => id).filter((id) => id !== me && R.boards?.[id]);
  if (!ids.length) return '<h2>La mesa</h2><p class="sub">No hay más cartones en juego en esta jugada.</p>';
  return `<h2>La mesa</h2>
    <p class="sub">Toca el cartón de alguien para cantar un premio que se le haya pasado.</p>
    <div class="rivals">${ids.map((id) => {
      const b = R.boards[id];
      const m = R.marks?.[id] || {};
      return `<button class="rival" data-act="steal" data-t="${id}">
        <div class="rn"><span class="av" style="--h:${hue(id)}">${esc(pname(id)[0]).toUpperCase()}</span>${esc(pname(id))}
          <span class="rc"><span class="coin"></span>${S.players?.[id]?.chips ?? 0}</span>${S.players?.[id]?.online === false ? '<em>desconectado</em>' : ''}</div>
        <div class="mboard">${b.map((c, i) => `<span class="mc ${m[i] ? 'on' : ''} ${FULL_ROW.includes(i) ? 'fr' : ''}">${cardHtml(c, 'mini')}</span>`).join('')}</div>
      </button>`;
    }).join('')}</div>`;
}

// ---------- historial de cartas salidas ----------
function histSheet() {
  const R = S.round || {};
  const called = toArray(R.called);
  const idx = calledIndex(R.called);
  return `<h2>Cartas que han salido <small>${called.length}/40</small></h2>
    <div class="hgrid">${SUITS.map((s) => RANKS.map((n) => {
      const c = s + n;
      const k = idx[c];
      return `<div class="hc ${k !== undefined ? 'on' : ''}">${cardHtml(c, 'mini')}${k !== undefined ? `<i>${k + 1}</i>` : ''}</div>`;
    }).join('')).join('')}</div>
    <h3>En orden</h3>
    <div class="horder">${called.slice().reverse().map((c) => cardHtml(c, 'mini')).join('') || '<p class="sub">Todavía no ha salido ninguna.</p>'}</div>`;
}

// ---------- fin de jugada ----------
function renderOver(R) {
  const el = $('#over');
  if (R.status !== 'over') { el.classList.remove('on'); el.innerHTML = ''; return; }
  const ps = sortedPlayers();
  const host = isHost();
  const pokinoWinners = R.results?.pokino?.winners || [];
  el.innerHTML = `<div class="over-card">
    <div class="ovt">¡POKINO!</div>
    <p class="ovw">${esc(pokinoWinners.map(pname).join(' y '))}</p>
    <ul class="ovres">${PRIZES.map((p) => {
      const res = R.results?.[p];
      return `<li class="${res ? '' : 'acc'}"><span class="pn">${PRIZE_NAME[p]}</span>
        <span>${res
          ? res.winners.map((w, i) => `${esc(pname(w))}${res.stolen?.[w] ? ` <em>(por ${esc(pname(res.stolen[w]))})</em>` : ''} <b>+${res.each + (i === 0 ? res.rem : 0)}</b>`).join(' · ')
          : `se acumula <b>${S.pots?.[p] || 0}</b>`}</span></li>`;
    }).join('')}</ul>
    <h3>Fichas</h3>
    <ol class="rank">${ps.slice().sort((a, b) => (b[1].chips || 0) - (a[1].chips || 0)).map(([id, p]) =>
      `<li class="${id === me ? 'me' : ''}"><span>${esc(p.name)}</span><b><span class="coin"></span>${p.chips || 0}</b></li>`).join('')}</ol>
    ${host ? `<div class="ovbtns">
        <button class="btn gold big" data-act="next">Siguiente jugada</button>
        <button class="btn ghost" data-act="end">🏁 Jugar la última jugada</button>
      </div>`
      : `<p class="sub">Esperando a que ${esc(pname(S.meta.host))} reparta la siguiente jugada…</p>`}
  </div>`;
  el.classList.add('on');
}

// ---------- final ----------
function renderFinal() {
  show('final');
  const ps = sortedPlayers().sort((a, b) => (b[1].chips || 0) - (a[1].chips || 0));
  const medals = ['🥇', '🥈', '🥉'];
  $('#finalin').innerHTML = `
    <div class="logo sm"><span>POKINO</span></div>
    <h2>Fin de la partida</h2>
    <p class="champ">${ps[0] ? `🏆 <b>${esc(ps[0][1].name)}</b> gana con ${ps[0][1].chips || 0} fichas` : ''}</p>
    <ol class="rank big">${ps.map(([id, p], i) => `<li class="${id === me ? 'me' : ''}">
      <span>${medals[i] || (i + 1) + '.'} ${esc(p.name)}</span><b><span class="coin"></span>${p.chips || 0}</b></li>`).join('')}</ol>
    ${isHost() ? '<button class="btn gold big" data-act="again">Nueva partida</button>'
      : `<p class="sub">${esc(pname(S.meta.host))} puede empezar otra partida.</p>`}
    <button class="link dim" data-act="leave">Salir de la sala</button>`;
}

// ---------- menú y ayuda ----------
function menuSheet() {
  const host = isHost();
  const st = S?.meta?.status;
  return `<h2>Menú</h2>
    <div class="menu">
      <button class="mi" data-act="sound">${soundOn ? '🔊 Voz y sonido: activados' : '🔇 Voz y sonido: desactivados'}</button>
      ${host && st === 'playing' ? `<button class="mi" data-act="pause">${S.meta.paused ? '▶️ Reanudar el cante' : '⏸️ Pausar el cante'}</button>
        <label class="mi row">⏱️ Velocidad
          <select id="mspeed">${[[8000, 'Tranquila'], [5500, 'Normal'], [3500, 'Rápida']].map(([v, t]) =>
            `<option value="${v}" ${Number(S.meta.speed) === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        ${!S.meta.ending ? '<button class="mi" data-act="endafter">🏁 Que esta sea la última jugada</button>' : '<p class="sub">Esta es la última jugada.</p>'}` : ''}
      <button class="mi" data-act="howto">📖 Cómo se juega</button>
      <button class="mi" data-act="invite">📨 Invitar (código ${code})</button>
      <button class="mi danger" data-act="leave">🚪 Salir de la sala</button>
    </div>`;
}

function howtoSheet() {
  return `<h2>Cómo se juega</h2>
    <div class="howto">
      <p>Es como el bingo, pero con la <b>baraja española de 40 cartas</b> y seis premios.</p>
      <ol>
        <li>Cada jugada, todos ponen <b>1 ficha en cada uno de los 6 vasos</b> y reciben un cartón de 25 cartas.</li>
        <li>Se van cantando las cartas una a una. Si la tienes en tu cartón, <b>tócala para poner tu ficha</b>.</li>
        <li>Cuando completes un premio, pulsa <b>¡CANTAR!</b> y elige cuál. Se comprueba y te llevas las fichas de ese vaso.</li>
        <li>Cuando alguien canta <b>POKINO</b> se acaba la jugada. Los vasos que nadie ha ganado <b>se acumulan</b> para la siguiente.</li>
      </ol>
      <h3>Premios</h3>
      <ul class="plist2">${PRIZES.map((p) => `<li><b>${PRIZE_NAME[p]}</b> ${PRIZE_DESC[p]}</li>`).join('')}</ul>
      <h3>Notas</h3>
      <ul>
        <li>Con una misma carta puedes completar varios premios a la vez.</li>
        <li>La fila del Full no vale para el POKINO.</li>
        <li>Si varios cantan el mismo premio a la vez, se reparte.</li>
        <li><b>¡Ojo con los despistados!</b> Si alguien completa un premio y no lo canta, en <b>👀 Mesa</b> puedes cantarlo por él y quedártelo. Eso sí: solo cuando ya haya puesto la ficha en esa carta o haya salido la siguiente.</li>
        <li>Cuando el anfitrión decide terminar se juega la <b>última jugada</b>: esa no acaba con el POKINO, sino cuando se han cantado los 6 premios.</li>
      </ul>
      <p class="sub">Cartas: baraja «Naipes libres» (Wikimedia Commons, licencia libre).</p>
    </div>`;
}

function potInfoSheet(p) {
  const R = S.round || {};
  const res = R.results?.[p];
  return `<h2>${PRIZE_NAME[p]}</h2><p class="sub">${PRIZE_DESC[p]}</p>
    <p>${res ? `Se lo llevó <b>${esc(res.winners.map(pname).join(' y '))}</b> (${res.pot} fichas).`
      : `En el vaso hay <b>${S.pots?.[p] || 0}</b> fichas.`}</p>
    ${R.boards?.[me] && !res && R.status === 'playing' ? `<button class="btn gold" data-act="claim" data-p="${p}" data-t="${me}">¡Cantar ${PRIZE_NAME[p]}!</button>` : ''}`;
}

// ---------- hoja inferior ----------
function openSheet(kind, arg = null) {
  sheetKind = kind; sheetArg = arg;
  refreshSheet();
  $('#sheet').classList.add('on');
}
function refreshSheet() {
  if (!sheetKind) return;
  const body = $('#sheetbody');
  const html = {
    sing: () => singSheet(sheetArg || me),
    mesa: mesaSheet,
    hist: histSheet,
    menu: menuSheet,
    howto: howtoSheet,
    potinfo: () => potInfoSheet(sheetArg),
  }[sheetKind];
  if (!html) return;
  if (!S && sheetKind !== 'howto') { closeSheet(); return; }
  const st = body.scrollTop;
  body.innerHTML = `<div class="grab"></div>${html()}<button class="btn ghost close" data-act="close">Cerrar</button>`;
  body.scrollTop = st;
  const ms = $('#mspeed');
  if (ms) ms.addEventListener('change', (e) => D.update(r(`rooms/${code}/meta`), { speed: Number(e.target.value) }));
}
function closeSheet() {
  sheetKind = null; sheetArg = null;
  $('#sheet').classList.remove('on');
}

// ---------- acciones (delegación de eventos) ----------
document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const act = el.dataset.act;
  switch (act) {
    case 'mark': markCell(el); break;
    case 'sing': openSheet('sing', me); break;
    case 'claim': claim(el.dataset.p, el.dataset.t || me); break;
    case 'steal': openSheet('sing', el.dataset.t); break;
    case 'mesa': openSheet('mesa'); break;
    case 'hist': openSheet('hist'); break;
    case 'menu': openSheet('menu'); break;
    case 'howto': openSheet('howto'); break;
    case 'potinfo': openSheet('potinfo', el.dataset.p); break;
    case 'close': closeSheet(); break;
    case 'leave':
      closeSheet();
      if (S?.meta?.status === 'playing' && !confirm('¿Salir de la sala? Conservarás tus fichas si vuelves a entrar con el mismo código.')) return;
      leave();
      break;
    case 'sound':
      soundOn = !soundOn; store.set('pk_sound', soundOn ? '1' : '0');
      if (!soundOn && 'speechSynthesis' in window) speechSynthesis.cancel();
      refreshSheet();
      break;
    case 'pause': D.update(r(`rooms/${code}/meta`), { paused: !S.meta.paused }); break;
    case 'endafter': D.update(r(`rooms/${code}/meta`), { ending: true }); closeSheet(); toast('Esta será la última jugada'); break;
    case 'invite': $('#share').click(); break;
    case 'next': el.disabled = true; await startRound(code, S); break;
    case 'end':
      if (!confirm('¿Jugar la última jugada? No se acabará con el POKINO: se seguirá hasta cantar los 6 premios y luego termina la partida.')) return;
      el.disabled = true; await endGame(code, S); break;
    case 'again': el.disabled = true; await backToLobby(code, S); break;
    default: break;
  }
});

// ---------- arranque: volver a la sala si se recargó la página ----------
(async () => {
  const saved = urlCode || store.get('pk_room');
  if (!saved || !store.get('pk_name')) return;
  try {
    const p = (await D.get(r(`rooms/${saved}/players/${me}`))).val();
    if (p && p.name) { $('#name').value = p.name; enter(saved); }
  } catch { /* sin conexión */ }
})();

if ('serviceWorker' in navigator && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

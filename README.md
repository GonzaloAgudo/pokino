# Pokino

El Pokino (bingo con baraja española de 40 cartas y 6 premios) online con amigos.
Web app (PWA instalable en Android e iOS) con Firebase Realtime Database + Hosting.

- Web: https://pokino-gav.web.app
- Local: `python tools/devserver.py 5180` (sin caché)
- Publicar: `firebase deploy --only hosting,database --project pokino-gav`

## Estructura
- `public/js/rules.js` — baraja, cartones 5×5 y comprobación de los 6 premios.
- `public/js/referee.js` — árbitro (corre en el dispositivo del anfitrión): canta cartas, valida cantes, reparte vasos.
- `public/js/app.js` — interfaz: inicio, sala, partida, fin de jugada y final.
- `public/js/cards.js` — dibujo SVG de las cartas.

El anfitrión da un «latido» cada 3 s; si se desconecta 8 s o deja de latir 12 s, otro jugador pasa a ser anfitrión.

## Cartas
Imágenes de la baraja libre «Naipes libres» (Wikimedia Commons). La imagen original está en
`tools/src/baraja.webp` y `python tools/cut_cards.py` la recorta en `public/cards/`.

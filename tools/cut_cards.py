"""Recorta las cartas de tools/src/baraja.webp (baraja «Naipes libres», cuadrícula 12×4 + dorso)
en public/cards/<palo><número>.webp. Se omiten ochos y nueves (baraja de 40)."""
import pathlib
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / 'tools' / 'src' / 'baraja.webp'
OUT = ROOT / 'public' / 'cards'
OUT.mkdir(exist_ok=True)
CW, CH = 160, 245
ROWS_Y = [0, 245, 490, 736, 981]
SUITS = ['o', 'c', 'e', 'b']

im = Image.open(SRC).convert('RGB')


def cut(col, row, name):
    x, y = col * CW, ROWS_Y[row]
    im.crop((x + 1, y + 1, x + CW - 1, y + CH - 1)).save(OUT / f'{name}.webp', quality=88, method=6)


for r, s in enumerate(SUITS):
    for n in [1, 2, 3, 4, 5, 6, 7, 10, 11, 12]:
        cut(n - 1, r, f'{s}{n}')
cut(1, 4, 'dorso')
print('ok', len(list(OUT.glob('*.webp'))))

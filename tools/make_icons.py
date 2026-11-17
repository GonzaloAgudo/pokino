"""Genera los iconos PNG de la app (192 y 512) imitando icons/icon.svg."""
import pathlib
from PIL import Image, ImageDraw

OUT = pathlib.Path(__file__).resolve().parent.parent / 'public' / 'icons'
S = 2048  # se dibuja grande y se reduce para suavizar bordes
k = S / 512


def card(angle, x, y, fill, stroke, coin=False):
    layer = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    d.rounded_rectangle([x * k, y * k, (x + 200) * k, (y + 290) * k], radius=26 * k, fill=fill, outline=stroke, width=int(10 * k))
    if coin:
        cx, cy = (x + 100) * k, (y + 145) * k
        for r, f, o, w in [(64, '#f0c33c', '#a8740c', 10), (38, None, '#a8740c', 7), (14, '#c8322b', None, 0)]:
            d.ellipse([cx - r * k, cy - r * k, cx + r * k, cy + r * k], fill=f, outline=o, width=int(w * k))
    return layer.rotate(-angle, resample=Image.BICUBIC, center=(256 * k, 280 * k))


img = Image.new('RGBA', (S, S), (0, 0, 0, 0))
ImageDraw.Draw(img).rounded_rectangle([0, 0, S - 1, S - 1], radius=110 * k, fill='#0f3d2e')
img.alpha_composite(card(-12, 110, 96, '#efe3c3', '#8f1f1a'))
img.alpha_composite(card(10, 200, 110, '#fbf4e2', '#c8322b', coin=True))
for size in (192, 512):
    full = Image.new('RGB', (S, S), '#0f3d2e')
    full.paste(img, mask=img)
    full.resize((size, size), Image.LANCZOS).save(OUT / f'icon-{size}.png')
print('ok')

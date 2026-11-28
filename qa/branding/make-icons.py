"""Regenerate PLP favicon/PWA icons from the original logo (qa/branding/plp-logo-source-1254.png).
Run from repo root: python3 qa/branding/make-icons.py"""
import base64, io
from PIL import Image

SRC = Image.open("qa/branding/plp-logo-source-1254.png").convert("RGBA")
SRC = SRC.crop(SRC.getbbox())  # trim transparent border; the badge is the whole mark
YELLOW = (255, 222, 80, 255)  # PLP brand yellow #FFDE50 (landing footer, member accent)

def logo(size):
    return SRC.resize((size, size), Image.LANCZOS)

def on_canvas(size, logo_ratio, bg):
    canvas = Image.new("RGBA", (size, size), bg)
    d = round(size * logo_ratio)
    mark = logo(d)
    canvas.alpha_composite(mark, ((size - d) // 2, (size - d) // 2))
    return canvas

out = {
    "public/favicon-16x16-v4.png": on_canvas(16, 1.0, (0, 0, 0, 0)),
    "public/favicon-32x32-v4.png": on_canvas(32, 1.0, (0, 0, 0, 0)),
    "public/favicon.png": on_canvas(32, 1.0, (0, 0, 0, 0)),
    "public/apple-touch-icon-v4.png": on_canvas(180, 0.78, YELLOW).convert("RGB"),  # iOS: opaque
    "public/icons/plp-icon-192-v4.png": on_canvas(192, 0.94, (0, 0, 0, 0)),
    "public/icons/plp-icon-512-v4.png": on_canvas(512, 0.94, (0, 0, 0, 0)),
    # Maskable: keep the badge inside the 80% safe circle (logo 66% of the edge).
    "public/icons/plp-maskable-192-v4.png": on_canvas(192, 0.66, YELLOW).convert("RGB"),
    "public/icons/plp-maskable-512-v4.png": on_canvas(512, 0.66, YELLOW).convert("RGB"),
}
for path, im in out.items():
    im.save(path, optimize=True)
on_canvas(48, 1.0, (0, 0, 0, 0)).save("public/favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])
buf = io.BytesIO()
on_canvas(128, 1.0, (0, 0, 0, 0)).save(buf, "PNG", optimize=True)
b64 = base64.b64encode(buf.getvalue()).decode()
open("public/favicon.svg", "w").write(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">'
    f'<image width="64" height="64" href="data:image/png;base64,{b64}"/></svg>\n'
)
print("ok")

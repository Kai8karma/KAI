"""KAI logo + PWA icons. Run: npm run icons (needs Pillow).

Mark: a "K" drawn as a council.
  - white spine  = the human who approves (Human is the final API)
  - 4 nodes      = council seats (Claude, Gemini, DeepSeek, Grok)
  - arms meet the spine at one junction = votes converge on one decision
Colors: purple #7C5CFF -> cyan #00D4FF on #0A0A0B.
Simplified favicon (<= 48px): spine + 2 arm nodes (thin connectors vanish at 16px).
"""
import os
from PIL import Image, ImageDraw

BG = (10, 10, 11, 255)
WHITE = (255, 255, 255, 255)
PURPLE = (124, 92, 255)
CYAN = (0, 212, 255)
OUT = os.path.join(os.path.dirname(__file__), "..", "public", "icons")


def lerp(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3)) + (255,)


def mark(d, ox, oy, s, simple=False):
    """Draw the mark in a 100x100 design box scaled by s at (ox, oy)."""
    P = lambda x, y: (ox + x * s, oy + y * s)
    jx, jy = 34, 50
    ends = [(74, 22), (74, 78)]
    # arms: one clean stroke each, filled with a horizontal purple->cyan gradient via a mask
    w = (9 if simple else 6.5) * s
    img = d._image
    mask = Image.new("L", img.size, 0)
    md = ImageDraw.Draw(mask)
    for ex, ey in ends:
        md.line([P(jx, jy), P(ex, ey)], fill=255, width=max(1, round(w)))
        ex_, ey_ = P(ex, ey)
        md.ellipse([ex_ - w / 2, ey_ - w / 2, ex_ + w / 2, ey_ + w / 2], fill=255)
    x_a, x_b = P(jx, 0)[0], P(74, 0)[0]
    grad = Image.new("RGBA", img.size)
    gd = ImageDraw.Draw(grad)
    for x in range(img.size[0]):
        t = min(1.0, max(0.0, (x - x_a) / max(1.0, x_b - x_a)))
        gd.line([(x, 0), (x, img.size[1])], fill=lerp(PURPLE, CYAN, t))
    img.paste(grad, (0, 0), mask)
    # spine (human)
    sw = (13 if simple else 11) * s
    x0, y0 = P(34 - sw / s / 2, 18)
    x1, y1 = P(34 + sw / s / 2, 82)
    d.rounded_rectangle([x0, y0, x1, y1], radius=sw / 2, fill=WHITE)
    # nodes (council seats)
    seats = [(74, 22, 1.0), (74, 78, 1.0)] if simple else [(34, 18, 0.0), (34, 82, 0.25), (74, 22, 0.75), (74, 78, 1.0)]
    r = (12 if simple else 9) * s
    for x, y, t in seats:
        cx, cy = P(x, y)
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=lerp(PURPLE, CYAN, t), outline=BG, width=max(1, round(2.2 * s)))
    # junction
    cx, cy = P(jx, jy)
    jr = (6 if simple else 5) * s
    d.ellipse([cx - jr, cy - jr, cx + jr, cy + jr], fill=lerp(PURPLE, CYAN, 0.5))


def icon(size, maskable=False, simple=False, tile=True):
    S = size * 4
    img = Image.new("RGBA", (S, S), BG if (maskable or not tile) else (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if tile and not maskable:
        d.rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * 0.23), fill=BG)
    frac = 0.56 if maskable else 0.72  # maskable keeps the mark inside the safe zone
    s = S * frac / 100
    off = (S - 100 * s) / 2
    mark(d, off, off, s, simple)
    return img.resize((size, size), Image.LANCZOS)


def main():
    os.makedirs(OUT, exist_ok=True)
    icon(192).save(os.path.join(OUT, "icon-192.png"))
    icon(512).save(os.path.join(OUT, "icon-512.png"))
    icon(512, maskable=True).save(os.path.join(OUT, "icon-maskable-512.png"))
    icon(180, maskable=True).convert("RGB").save(os.path.join(OUT, "apple-touch-icon.png"))
    icon(48, simple=True).save(os.path.join(OUT, "favicon-48.png"))
    icon(32, simple=True).save(os.path.join(OUT, "favicon-32.png"))
    # README / social preview
    W, H = 1280, 640
    og = Image.new("RGBA", (W * 2, H * 2), BG)
    mark(ImageDraw.Draw(og), 220, 330, 6.0)
    og = og.resize((W, H), Image.LANCZOS)
    og.save(os.path.join(OUT, "..", "og-mark.png"))


if __name__ == "__main__":
    main()

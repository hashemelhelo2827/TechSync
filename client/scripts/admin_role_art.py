# Admin illustration: the video's admin drawing holds still, so its motion is generated from the still.
# Bars rise and fall, the line chart's points drift, the sync arrows turn and data dots travel the network.
# Everything repeats exactly every N frames, so the loop plays forward with no seam.
# usage: python admin_role_art.py admin.webp OUT PREVIEW   (DECISIONS D-043; needs numpy and Pillow)
import json, math, sys, numpy as np
from PIL import Image, ImageDraw

BASE, OUT, PREVIEW = sys.argv[1], sys.argv[2], sys.argv[3]
N = 72                      # frames per loop: 3 s at 24 fps
SS = 4                      # supersampling for drawing
base = np.asarray(Image.open(BASE).convert('L'), dtype=np.float32)
H, W = base.shape

def wave(t, phase, lo, hi):          # smooth value between lo and hi, period 1
    return lo + (hi - lo) * (0.5 + 0.5 * math.cos(2 * math.pi * (t + phase)))

def canvas(x, y, w, h, erase=None):  # supersampled copy of a box of the base, optionally with a sub-box wiped white
    img = Image.fromarray(base[y:y + h, x:x + w].astype(np.uint8)).resize((w * SS, h * SS), Image.NEAREST)
    d = ImageDraw.Draw(img)
    if erase:
        ex0, ey0, ex1, ey1 = erase
        d.rectangle([(ex0 - x) * SS, (ey0 - y) * SS, (ex1 - x + 1) * SS - 1, (ey1 - y + 1) * SS - 1], fill=255)
    return img, d

def down(img, w, h):
    return np.asarray(img.resize((w, h), Image.BOX), dtype=np.float32)

def bars_patch(box, erase, bars, bottom, phases, lo=0.45):
    x, y, w, h = box
    frames = []
    for n in range(N):
        t = n / N
        img, d = canvas(x, y, w, h, erase)
        for (bx0, bx1, top), ph in zip(bars, phases):
            full = bottom - top
            hh = full * wave(t, ph, lo, 1.0)
            d.rectangle([(bx0 - x) * SS, (bottom - hh - y) * SS, (bx1 + 1 - x) * SS - 1, (bottom - y) * SS - 1], fill=0)
        frames.append(down(img, w, h))
    return frames

def line_patch(box, erase, pts, phases, amp=3.5):
    x, y, w, h = box
    frames = []
    for n in range(N):
        t = n / N
        img, d = canvas(x, y, w, h, erase)
        p = [((px - x) * SS, (py + amp * math.sin(2 * math.pi * (t + ph)) - y) * SS) for (px, py), ph in zip(pts, phases)]
        d.line(p, fill=0, width=int(1.8 * SS), joint='curve')
        s = 3.1 * SS
        for (cx, cy) in p:
            d.rectangle([cx - s, cy - s, cx + s, cy + s], fill=0)
            i = s - 1.4 * SS
            d.rectangle([cx - i, cy - i, cx + i, cy + i], fill=255)
        frames.append(down(img, w, h))
    return frames

def spin_patch(box, center, r):
    x, y, w, h = box
    cx, cy = center
    crop = Image.fromarray(base[y:y + h, x:x + w].astype(np.uint8))
    yy, xx = np.mgrid[0:h, 0:w]
    dist = np.hypot(xx + 0.5 - (cx - x), yy + 0.5 - (cy - y))
    m = np.clip((r - dist) / 2.0 + 0.5, 0, 1)            # disc with a 2 px soft edge
    frames = []
    for n in range(N):
        rot = crop.rotate(-360 * n / N, resample=Image.BICUBIC, center=(cx - x, cy - y), fillcolor=255)
        frames.append(base[y:y + h, x:x + w] * (1 - m) + np.asarray(rot, dtype=np.float32) * m)
    return frames

def trace(a, b, ra, rb, steps=60):
    # follow the drawn line from node a to node b: at each step, snap to the centre of the ink across the path
    ax, ay = a; bx, by = b
    L = math.hypot(bx - ax, by - ay); ux, uy = (bx - ax) / L, (by - ay) / L; nx, ny = -uy, ux
    pts = []
    for i in range(steps + 1):
        s = ra + (L - ra - rb) * i / steps
        px, py = ax + ux * s, ay + uy * s
        ws, os_ = 0.0, 0.0
        for o in np.arange(-5, 5.01, 0.5):
            qx, qy = int(round(px + nx * o)), int(round(py + ny * o))
            if 0 <= qx < W and 0 <= qy < H:
                ink = max(0.0, 200 - base[qy, qx]) / 200
                ws += ink; os_ += ink * o
        o = os_ / ws if ws > 0 else 0
        pts.append((px + nx * o, py + ny * o))
    sm = [pts[0]] + [tuple(np.mean(pts[max(0, i - 2):i + 3], axis=0)) for i in range(1, len(pts) - 1)] + [pts[-1]]
    return sm

def packets_patch(box, routes):
    x, y, w, h = box
    frames = []
    for n in range(N):
        t = n / N
        img, d = canvas(x, y, w, h)
        for path, phase, laps in routes:
            u = ((t * laps) + phase) % 1.0
            k = u * (len(path) - 1); i = int(k); f = k - i
            j = min(i + 1, len(path) - 1)
            px = path[i][0] * (1 - f) + path[j][0] * f; py = path[i][1] * (1 - f) + path[j][1] * f
            grow = min(1.0, u / 0.12, (1 - u) / 0.12)            # appear and vanish at the ends
            grow = grow * grow * (3 - 2 * grow)
            if grow <= 0.01: continue
            cx, cy = (px - x) * SS, (py - y) * SS
            rh, rd = 3.8 * grow * SS, 2.5 * grow * SS
            d.ellipse([cx - rh, cy - rh, cx + rh, cy + rh], fill=255)
            d.ellipse([cx - rd, cy - rd, cx + rd, cy + rd], fill=0)
        frames.append(down(img, w, h))
    return frames

nodes = {'left': ((304, 126), 18), 'hub': ((391, 122), 20), 'user2': ((331, 171), 17),
         'tr': ((431, 86), 8), 'br': ((426, 155), 8), 'bot': ((387, 171), 7), 'top': ((341, 84), 7)}
route = lambda a, b: trace(nodes[a][0], nodes[b][0], nodes[a][1] + 2, nodes[b][1] + 2)

patches = [
    ((106, 97, 74, 56), bars_patch((106, 97, 74, 56), (109, 98, 176, 150),
        [(111, 117, 137), (122, 128, 121), (133, 139, 127), (145, 151, 110), (156, 163, 117), (168, 174, 102)], 150,
        [0.0, 0.17, 0.34, 0.51, 0.68, 0.85])),
    ((181, 216, 29, 28), bars_patch((181, 216, 29, 28), (182, 217, 208, 242),
        [(183, 186, 229), (190, 193, 229), (196, 200, 220), (203, 207, 228)], 243, [0.1, 0.35, 0.6, 0.85], lo=0.5)),
    ((338, 215, 34, 24), bars_patch((338, 215, 34, 24), (339, 216, 370, 237),
        [(341, 344, 230), (347, 350, 225), (353, 356, 218), (359, 362, 228), (365, 368, 223)], 238,
        [0.05, 0.25, 0.45, 0.65, 0.85], lo=0.4)),
    ((100, 207, 48, 33), line_patch((100, 207, 48, 33), (101, 208, 147, 239),
        [(106, 233), (118, 222), (129, 229), (141, 215)], [0.0, 0.3, 0.55, 0.8])),
    ((224, 70, 38, 38), spin_patch((224, 70, 38, 38), (243, 89), 15.5)),
    ((292, 70, 152, 120), packets_patch((292, 70, 152, 120),
        [(route('left', 'hub'), 0.0, 1), (route('hub', 'tr'), 0.33, 1), (route('user2', 'hub'), 0.66, 1)])),
]

manifest = {'frames': N, 'patches': []}
comp = [base.copy() for _ in range(N)]
for k, ((x, y, w, h), frames) in enumerate(patches):
    strip = np.concatenate([np.rint(f).astype(np.uint8) for f in frames], 1)
    Image.fromarray(strip).save(f'{OUT}/admin-p{k}.webp', lossless=True, quality=100, method=6)
    manifest['patches'].append([x, y, w, h])
    for n, f in enumerate(frames):
        comp[n][y:y + h, x:x + w] = f
for n, c in enumerate(comp):
    Image.fromarray(np.rint(c).astype(np.uint8)).save(f'{PREVIEW}/admin-{n:03d}.png')
print(json.dumps(manifest))

"""Bakes the food, the rubbish and the sardines: photographs and scans (all CC0 / public domain, see public/food/CREDITS.txt) into
one colour atlas, one normal atlas and one packed mesh file.   python tools/food.py <folder with the downloads> <public/food>"""
import sys, json, gzip, struct, numpy as np, cv2
D, OUT = sys.argv[1], sys.argv[2]; S = 2048; rng = np.random.default_rng(7)
atlas = np.full((S, S, 3), 128, np.uint8); natl = np.zeros((S, S, 3), np.float32); natl[..., 2] = 1; CELL = {}; PAD = 8
def rd(p): im = cv2.imread(D + '/' + p); assert im is not None, p; return im
def nmap(p): n = rd(p)[..., ::-1].astype(np.float32) / 127.5 - 1; return n
def photo_n(im, k=2.5, s=6):                                   # small relief read from the light and dark of a photograph
    g = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY).astype(np.float32) / 255; g = cv2.GaussianBlur(g, (0, 0), .8) - cv2.GaussianBlur(g, (0, 0), s); n = np.dstack([-cv2.Sobel(g, cv2.CV_32F, 1, 0) * k, -cv2.Sobel(g, cv2.CV_32F, 0, 1) * k, np.ones_like(g)]); return n / np.linalg.norm(n, axis=2, keepdims=True)
def put(name, x, y, im, n=None, w=None, h=None):
    w = w or im.shape[1]; h = h or im.shape[0]; im = cv2.resize(im, (w, h), interpolation=cv2.INTER_AREA); n = photo_n(im) if n is None else cv2.resize(n, (w, h), interpolation=cv2.INTER_AREA)
    assert x >= PAD and y >= PAD and x + w + PAD <= S and y + h + PAD <= S, name
    for k, (a, b, c, d) in CELL.items(): assert x + w + PAD <= a or a + c + PAD <= x or y + h + PAD <= b or b + d + PAD <= y, (name, k)
    CELL[name] = (x, y, w, h); q = PAD
    atlas[y-q:y+h+q, x-q:x+w+q] = cv2.copyMakeBorder(im, q, q, q, q, cv2.BORDER_REPLICATE); natl[y-q:y+h+q, x-q:x+w+q] = cv2.copyMakeBorder(n, q, q, q, q, cv2.BORDER_REPLICATE)
def quad(im, pts, w, h): return cv2.warpPerspective(im, cv2.getPerspectiveTransform(np.float32(pts), np.float32([[0, 0], [w, 0], [w, h], [0, h]])), (w, h), flags=cv2.INTER_AREA)
def rect(im, top, bot, w, h):                                 # straightens what lies between two curves
    t, b = np.float32(top), np.float32(bot); x = np.linspace(max(t[0, 0], b[0, 0]), min(t[-1, 0], b[-1, 0]), w); yt = np.interp(x, t[:, 0], t[:, 1]); yb = np.interp(x, b[:, 0], b[:, 1]); v = np.linspace(0, 1, h)[:, None]
    return cv2.remap(im, np.float32(np.repeat(x[None], h, 0)), np.float32(yt + (yb - yt) * v), cv2.INTER_CUBIC)
def gain(im, k, g=1.0): return np.clip((im.astype(np.float32) / 255) ** g * k * 255, 0, 255).astype(np.uint8)

# ---------------------------------------------------------------- the pictures
F = rd('pic/fish1.jpg'); TOP = [(1757, 562), (1722, 503), (1680, 495), (1600, 484), (1500, 474), (1400, 469), (1250, 467), (1150, 461), (1080, 460), (1000, 468), (900, 473), (800, 474), (730, 468), (690, 464)][::-1]; BOT = [(1757, 578), (1720, 605), (1650, 640), (1550, 672), (1450, 685), (1350, 693), (1250, 695), (1100, 685), (1000, 672), (920, 655), (830, 633), (760, 595), (720, 575), (690, 566)][::-1]
flank = rect(F, [(x, y + 4) for x, y in TOP], [(x, y - 5) for x, y in BOT], 1080, 220); hs = cv2.cvtColor(flank, cv2.COLOR_BGR2HSV).astype(np.float32); hs[..., 1] *= .72; hs[..., 2] = np.minimum(255, hs[..., 2] * 1.06); flank = cv2.cvtColor(np.uint8(hs), cv2.COLOR_HSV2BGR); put('flank', 8, 8, flank, photo_n(flank, 3, 5))
TAIL = [(690, 464), (660, 452), (600, 421), (540, 390), (484, 370), (520, 430), (545, 462), (572, 488), (520, 512), (470, 545), (417, 576), (500, 576), (600, 561), (660, 560), (690, 566)]
def bleed(im, poly):
    m = np.zeros(im.shape[:2], np.uint8); cv2.fillPoly(m, [np.int32(poly)], 255); m = cv2.erode(m, np.ones((5, 5))); _, lab = cv2.distanceTransformWithLabels(255 - m, cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL); idx = np.zeros(lab.max() + 1, np.int64); yy, xx = np.nonzero(m); idx[lab[yy, xx]] = yy * im.shape[1] + xx; return im.reshape(-1, 3)[idx[lab]].reshape(im.shape)
tail = bleed(F[360:590, 410:700], np.float32(TAIL) - [410, 360]); hs = cv2.cvtColor(tail, cv2.COLOR_BGR2HSV).astype(np.float32); hs[..., 1] *= .45; hs[..., 0] = np.where(hs[..., 0] > 90, 12, hs[..., 0] * .6 + 6); tail = cv2.cvtColor(np.uint8(np.clip(hs, 0, 255)), cv2.COLOR_HSV2BGR); put('tail', 1112, 8, tail)
G = rd('pic/grilled_sardines0.jpg')
A = rect(G, [(505, 1092), (540, 1062), (600, 1048), (700, 1030), (800, 1018), (1000, 1007), (1100, 1017), (1200, 1050), (1300, 1072), (1420, 1088)], [(505, 1112), (530, 1136), (600, 1158), (750, 1170), (900, 1188), (1050, 1194), (1200, 1176), (1300, 1156), (1420, 1130)], 720, 130)
B = rect(G, [(675, 622), (720, 600), (800, 594), (860, 578), (950, 543), (1000, 537), (1100, 552), (1200, 572), (1300, 607), (1440, 642)], [(675, 632), (700, 645), (750, 663), (800, 652), (900, 618), (1000, 614), (1100, 626), (1200, 664), (1300, 685), (1440, 686)], 720, 130)
C = rect(G, [(577, 932), (620, 917), (700, 914), (850, 908), (1000, 908), (1100, 909), (1200, 934), (1300, 968), (1420, 1012)], [(577, 942), (605, 975), (680, 1010), (750, 1018), (900, 1010), (1100, 1022), (1200, 1040), (1300, 1052), (1420, 1056)], 720, 130)
for i, q in enumerate([A, B, C]): put('grill%d' % i, 8, 248 + i * 150, q, photo_n(q, 3, 4))
put('gtail', 748, 248, bleed(G[596:700, 1425:1600], np.float32([(8, 46), (22, 44), (80, 28), (160, 10), (90, 45), (60, 57), (145, 60), (70, 78), (14, 88)])))
L = rd('pic/grilled_sardines0.jpg'); put('flesh', 748, 372, quad(L, [(500, 395), (345, 780), (560, 745), (640, 520)], 220, 130))
put('peel', 984, 372, np.full((130, 80, 3), (30, 178, 226), np.uint8), cv2.resize(nmap('ph/lemon/textures/lemon_nor_gl_1k.jpg')[300:560, 300:460], (80, 130)) * [1, -1, 1])
FR = rd('pic/french_fries13.jpg')
def along(im, a, b, w, W=300, H=44): a, b = np.float32(a), np.float32(b); d = (b - a) / np.linalg.norm(b - a); n = np.float32([-d[1], d[0]]) * w / 2; return quad(im, [a - n, b - n, b + n, a + n], W, H)
fr = np.vstack([gain(along(FR, a, b, w), 1.12) for a, b, w in [((318, 425), (535, 318), 34), ((455, 372), (725, 378), 27), ((362, 340), (437, 180), 22), ((478, 565), (560, 420), 32)]]); put('fries', 748, 518, fr, photo_n(fr, 2, 3))
SW = rd('pic/sandwich_baguette9.jpg')[200:600]; fill = rect(SW, [(130, 196), (180, 192), (250, 190), (420, 186), (480, 166), (500, 162), (650, 172), (760, 168), (930, 163)], [(130, 250), (170, 256), (250, 268), (330, 285), (420, 300), (520, 318), (600, 316), (660, 262), (760, 272), (870, 285), (930, 262)], 800, 110); put('fill', 8, 712, fill)
V, R = rd('pic/ice_cream_cone8.jpg'), rd('pic/ice_cream_cone10.jpg'); put('van', 1072, 260, V[150:430, 480:760], w=250, h=250); put('fram', 1330, 260, R[160:590, 315:745], w=250, h=250)
pz, pn, po = rd('acg/Pizza002/Pizza002_1K-JPG_Color.jpg'), nmap('acg/Pizza002/Pizza002_1K-JPG_NormalDX.jpg'), rd('acg/Pizza002/Pizza002_1K-JPG_Opacity.jpg')[..., 0]; PZH = cv2.GaussianBlur(rd('acg/Pizza002/Pizza002_1K-JPG_Displacement.jpg')[..., 0].astype(np.float32) / 255, (0, 0), 3)
yy, xx = np.nonzero(po > 128); PC = ((xx.min() + xx.max()) / 2 / 1024, (yy.min() + yy.max()) / 2 / 1024, min(np.ptp(xx), np.ptp(yy)) / 2 / 1024 * .985); print('pizza', PC); put('pizza', 1420, 700, pz, pn, 600, 600)
put('bread', 8, 830, rd('acg/3DBread007/3DBread007_LQ-1K-JPG_Color.jpg'), nmap('acg/3DBread007/3DBread007_LQ-1K-JPG_NormalDX.jpg'), 560, 560)
put('crois', 590, 830, rd('ph/croissant/textures/croissant_diff_1k.jpg'), nmap('ph/croissant/textures/croissant_nor_gl_1k.jpg') * [1, -1, 1], 560, 560)
tb = rd('ph/trashbag/textures/trashbag_diff_1k.jpg'); put('bag', 8, 1410, tb, nmap('ph/trashbag/textures/trashbag_nor_gl_1k.jpg') * [1, -1, 1], 620, 620)
SP = rd('pic/fish_soup_bowl9.jpg')[450:1750, 100:1436]; c = SP[155:1145, 140:1130].copy(); m = np.zeros(c.shape[:2], np.uint8); cv2.fillPoly(m, [np.int32([(645, 550), (690, 560), (1010, 1010), (860, 1010), (740, 720)])], 255); m = cv2.GaussianBlur(cv2.dilate(m, np.ones((25, 25))), (0, 0), 8)[..., None] / 255.; alt = cv2.rotate(c, cv2.ROTATE_90_COUNTERCLOCKWISE); alt2 = c[:, ::-1]; alt = np.where(np.arange(990)[:, None, None] > 0, alt, alt2)
c = np.uint8(c * (1 - m) + alt * m); hs = cv2.cvtColor(c, cv2.COLOR_BGR2HSV).astype(np.float32); hs[..., 0] = np.where(hs[..., 0] < 25, hs[..., 0] * .8 + 6.5, hs[..., 0]); hs[..., 2] = np.minimum(255, hs[..., 2] * 1.25 + 14); c = cv2.cvtColor(np.uint8(np.clip(hs, 0, 255)), cv2.COLOR_HSV2BGR); put('soup', 648, 1410, c, photo_n(cv2.resize(c, (420, 420)), 2.5, 4), 420, 420)
ck = 'acg/CookieSet001/CookieSet001_1K-JPG_'; ci, cn, cop = rd(ck + 'Color.jpg'), nmap(ck + 'NormalDX.jpg'), rd(ck + 'Opacity.jpg')[..., 0]; cn_, lab, st, _ = cv2.connectedComponentsWithStats((cop > 128).astype(np.uint8)); big = sorted(range(1, cn_), key=lambda i: -st[i, 4])[:2]; print('cookies', [st[i].tolist() for i in big])
def inner(i): x, y, w, h, _ = st[i]; d = int(min(w, h) * .15); return slice(y + d, y + h - d), slice(x + d, x + w - d)
put('cook', 1172, 830, ci[inner(big[0])], cn[inner(big[0])], 220, 220); a = ci[inner(big[1])]; fl = cv2.resize(cv2.GaussianBlur(a, (0, 0), 2.5), (220, 220)); hs = cv2.cvtColor(fl, cv2.COLOR_BGR2HSV).astype(np.float32); hs[..., 0] = 20; nz = cv2.GaussianBlur(rng.standard_normal((220, 220)).astype(np.float32), (0, 0), 7) * 7; hs[..., 0] -= np.clip(nz, -1, 1) * 4; hs[..., 1] = np.clip(165 + nz * 45, 0, 255); hs[..., 2] = np.clip(hs[..., 2] * .95 - np.maximum(nz, 0) * 55 + 18, 0, 255); fl = cv2.cvtColor(np.uint8(hs), cv2.COLOR_HSV2BGR); fl = np.uint8(np.clip(fl + rng.normal(0, 6, (220, 220, 1)), 0, 255)); put('panis', 1172, 1070, fl, photo_n(fl, 1.6, 6))
bs = 'acg/FoodCrossSectionSet005/FoodCrossSectionSet005_1K-JPG_'; bo = rd(bs + 'Opacity.jpg')[..., 0]; n_, lab, st, _ = cv2.connectedComponentsWithStats((bo > 128).astype(np.uint8)); i = max(range(1, n_), key=lambda i: st[i, 4]); x, y, w, h, _ = st[i]; put('toast', 1092, 1410, rd(bs + 'Color.jpg')[y+20:y+h-20, x+20:x+w-20], nmap(bs + 'NormalDX.jpg')[y+20:y+h-20, x+20:x+w-20], 200, 160)
pa = gain(cv2.resize(rd('acg/Paper006/Paper006_1K-JPG_Color.jpg')[:600, :600], (240, 240)), 1.0); fo = 'acg/Foil002/Foil002_1K-JPG_'; fn = nmap(fo + 'NormalDX.jpg'); put('kraft', 1092, 1590, pa, cv2.resize(fn[:700, :700], (240, 240)) * [.35, .35, 1]); fc = np.full((240, 240, 3), 205, np.uint8); put('foil', 1352, 1590, fc, cv2.resize(fn, (240, 240)) * [1.2, 1.2, 1])
put('white', 1612, 1590, np.full((64, 64, 3), 250, np.uint8), np.float32(np.dstack([np.zeros((64, 64)), np.zeros((64, 64)), np.ones((64, 64))])))
cb = 'acg/Cardboard004/Cardboard004_1K-JPG_'; cc = cv2.resize(rd(cb + 'Color.jpg'), (300, 300)); g = cv2.GaussianBlur(rng.standard_normal((300, 300)).astype(np.float32), (0, 0), 16) * 16; g = np.clip((g - .35) * 3, 0, 1) * (np.hypot(*(np.mgrid[:300, :300] - 150.)) < 120); cc = np.uint8(cc * (1 - .42 * cv2.GaussianBlur(g, (0, 0), 1.2)[..., None])); put('card', 1312, 1310, cc[:260], nmap(cb + 'NormalDX.jpg'), 300, 260)
wf = np.zeros((240, 240), np.float32); u, v = np.meshgrid(np.arange(240) / 240, np.arange(240) / 240); w1 = np.abs(((u + v * .75) * 7) % 1 - .5) * 2; w2 = np.abs(((u - v * .75) * 7) % 1 - .5) * 2; rid = np.clip((np.maximum(w1, w2) - .72) / .2, 0, 1).astype(np.float32); nz = cv2.GaussianBlur(rng.standard_normal((240, 240)).astype(np.float32), (0, 0), 5) * 5
wc = np.float32([88, 146, 208]) * (.80 + .22 * rid + .10 * nz)[..., None]; hn = np.dstack([-cv2.Sobel(rid, cv2.CV_32F, 1, 0) * .5, -cv2.Sobel(rid, cv2.CV_32F, 0, 1) * .5, np.ones_like(rid)]); put('waffle', 1632, 1310, np.uint8(np.clip(wc, 0, 255)), hn / np.linalg.norm(hn, axis=2, keepdims=True))
cv2.imwrite(OUT + '/food.webp', atlas, [cv2.IMWRITE_WEBP_QUALITY, 88]); n = natl / np.maximum(np.linalg.norm(natl, axis=2, keepdims=True), 1e-6); n = cv2.resize(n, (1024, 1024), interpolation=cv2.INTER_AREA); cv2.imwrite(OUT + '/food_n.webp', np.uint8(np.clip(n * 127.5 + 127.5, 0, 255))[..., ::-1], [cv2.IMWRITE_WEBP_QUALITY, 90])

# ---------------------------------------------------------------- the shapes
WHITE = (255, 255, 255)
def cuv(cell, uv): x, y, w, h = CELL[cell]; uv = np.clip(uv, 0, 1); return np.column_stack([(x + 1 + uv[:, 0] * (w - 2)) / S, (y + 1 + uv[:, 1] * (h - 2)) / S])
def rot(ax, a): c, s = np.cos(a), np.sin(a); return np.array({'x': [[1, 0, 0], [0, c, -s], [0, s, c]], 'y': [[c, 0, s], [0, 1, 0], [-s, 0, c]], 'z': [[c, -s, 0], [s, c, 0], [0, 0, 1]]}[ax])
def noise3(p, seed=0, f=1.0):                                  # cheap smooth noise from a few sines
    r = np.random.default_rng(seed); s = 0
    for k in range(6): d = r.normal(size=3); d /= np.linalg.norm(d); s = s + np.sin(p @ d * f * (1 + k * .55) * 2 + r.uniform(0, 6.28)) / (1 + k * .45)
    return s / 2.6
class M:
    def __init__(s): s.p, s.n, s.t, s.c, s.f = [], [], [], [], []; s.k = 0
    def add(s, p, f, uv, tint=WHITE, gloss=.1, n=None, flat=False, side='out'):      # side: out of itself, in, up, down, keep, or away from a point
        p, f, uv = np.asarray(p, float), np.asarray(f, int).reshape(-1, 3), np.asarray(uv, float); g = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]]); mid = p[f].mean(1)
        if n is not None: bad = np.sum(g * n[f].mean(1), 1) < 0; f = np.where(bad[:, None], f[:, ::-1], f)
        elif isinstance(side, str):
            if side != 'keep': d = g[:, 1].sum() * (1 if side == 'up' else -1) if side in ('up', 'down') else np.sum(g * (mid - p.mean(0))) * (1 if side == 'out' else -1); f = f if d >= 0 else f[:, ::-1]
        else: f = f if np.sum(g * (mid - np.asarray(side))) >= 0 else f[:, ::-1]
        if flat: uv = uv[f].reshape(-1, 2); p = p[f].reshape(-1, 3); f = np.arange(len(p)).reshape(-1, 3); n = None
        if n is None:
            fn = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]]); q = np.round(p / 1e-5).astype(np.int64); _, inv = np.unique(q, axis=0, return_inverse=True); inv = inv.ravel() if not flat else np.arange(len(p)); a = np.zeros((inv.max() + 1, 3))
            for k in range(3): np.add.at(a, inv[f[:, k]], fn)
            n = a[inv]; n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
        t = np.asarray(tint, float); t = np.repeat(t[None], len(p), 0) if t.ndim == 1 else t; g = np.full(len(p), gloss) if np.isscalar(gloss) else gloss
        s.p.append(p); s.n.append(n); s.t.append(uv); s.c.append(np.column_stack([t, np.clip(g, 0, 1) * 255])); s.f.append(f + s.k); s.k += len(p); return s
    def join(s, o, R=np.eye(3), t=(0, 0, 0), k=1):
        for p, n, uv, c, f in zip(o.p, o.n, o.t, o.c, o.f): s.p.append(p @ R.T * k + t); s.n.append(n @ R.T); s.t.append(uv); s.c.append(c); 
        for f in o.f: s.f.append(f + s.k)
        s.k += o.k; return s
    def out(s): return [np.concatenate(a) for a in (s.p, s.n, s.t, s.c, s.f)]
def grid(nu, nv, wrap=False): i, j = np.meshgrid(np.arange(nu - 1), np.arange(nv - 1)); a = (j * nu + i).ravel(); return np.concatenate([np.column_stack([a, a + nu, a + 1]), np.column_stack([a + 1, a + nu, a + nu + 1])])
def lathe(prof, n, cell, tint=WHITE, gloss=.5, uvs=None, wob=0):
    r, y = np.array(prof, float).T; a = np.linspace(0, 2 * np.pi, n + 1); A, I = np.meshgrid(a, np.arange(len(r))); W = 1 + wob * np.sin(A * 9 + I); p = np.column_stack([(np.cos(A) * r[I] * W).ravel(), y[I].ravel(), (np.sin(A) * r[I] * W).ravel()]); uv = cuv(cell, np.column_stack([(A / 2 / np.pi).ravel(), (I / (len(r) - 1)).ravel()]) if uvs is None else uvs(A.ravel(), I.ravel() / (len(r) - 1))); return p, grid(n + 1, len(r)), uv, tint, gloss
def fish(cellb, cellt, L, q, half=.42, plump=1.0, bend=0., gloss=.55, tint=WHITE, prof=None):      # swims towards +x, belly down, flank picture on both sides
    m = M(); t, b = (np.float32(TOP), np.float32(BOT)) if prof is None else prof; x = np.linspace(690, 1757, q * 3 + 2); x = 690 + 1067 * (1 - (1 - (x - 690) / 1067) ** 1.35); yt, yb = np.interp(x, t[:, 0], t[:, 1]), np.interp(x, b[:, 0], b[:, 1]); k = L / 1340; X = (x - 1090) * k; cy, h = -(yt + yb) / 2 * k + 575 * k, (yb - yt) / 2 * k * plump
    s = (x - 690) / 1067; w = h * half * (1 + .55 * np.sin(np.pi * np.clip(s, 0, 1) ** 1.2)) ; w[-1] *= .8; w[0] *= .10; w[1] *= .62; n = q * 2 + 2; a = np.linspace(-np.pi / 2, np.pi / 2, n)
    for sd in (1, -1):
        A, I = np.meshgrid(a, np.arange(len(x))); sa = np.sin(A); ca = np.cos(A) ** .8; p = np.column_stack([X[I].ravel(), (cy[I] + h[I] * sa).ravel(), (sd * w[I] * ca).ravel()]); p[:, 2] += bend * (p[:, 0] / L) ** 2 * L; uv = cuv(cellb, np.column_stack([(s[I] if cellb == 'flank' else 1 - s[I]).ravel(), (.5 - .5 * sa).ravel()])); f = grid(n, len(x)); f = f if sd > 0 else f[:, ::-1]
        m.add(p, f[:, ::-1], uv, tint, gloss)
    T = np.float32(TAIL); ui = np.float32([410, 360]); C = np.array([[690, 515], *T]); fn = [[0, i, i + 1] for i in range(1, len(C) - 1)]; P = np.column_stack([(C[:, 0] - 1090) * k, -C[:, 1] * k + 575 * k, np.zeros(len(C))]); P[:, 1] = cy[0] + (P[:, 1] - cy[0]) * plump ** .3; P[:, 2] += bend * (P[:, 0] / L) ** 2 * L; UV = cuv(cellt, (C - ui) / [290, 230]) if cellt == 'tail' else cuv(cellt, np.column_stack([(700 - C[:, 0]) / 290, (C[:, 1] - 365) / 215]))
    f = np.array([[0, 1, 2], [0, 2, 3], [0, 3, 8], [3, 4, 7], [4, 5, 6], [4, 6, 7], [3, 7, 8], [0, 8, 9], [8, 13, 9], [0, 9, 13], [9, 12, 13], [9, 10, 12], [10, 11, 12], [0, 13, 14], [0, 14, 15]]); 
    for sd in (1, -1): m.add(P + [0, 0, sd * .0006 * L / .15], f if sd > 0 else f[:, ::-1], UV, tint, gloss * .5, n=np.repeat([[0, .35, sd * .93]], len(P), 0))
    return m
def ball(r, c, cell, q, squash=(1, 1, 1), nz=0, seed=0, axis=(0, .75, .66), tint=WHITE, gloss=.2, f=30):
    n = q; th = np.linspace(0, np.pi, n); ph = np.linspace(0, 2 * np.pi, 2 * n + 1); P, T = np.meshgrid(ph, th); z = np.array(axis, float); z /= np.linalg.norm(z); e1 = np.cross([1, 0, .01], z); e1 /= np.linalg.norm(e1); e2 = np.cross(z, e1); d = np.cos(T).ravel()[:, None] * z + (np.sin(T) * np.cos(P)).ravel()[:, None] * e2 + (np.sin(T) * np.sin(P)).ravel()[:, None] * e1
    p = d * r * (1 + nz * noise3(d * r, seed, f / r * .03))[:, None] * squash + c; uv = cuv(cell, np.column_stack([.5 + (T / np.pi * .49 * np.cos(P)).ravel(), .5 - (T / np.pi * .49 * np.sin(P)).ravel()])); fa = grid(2 * n + 1, n); g = np.cross(p[fa[:, 1]] - p[fa[:, 0]], p[fa[:, 2]] - p[fa[:, 0]]); out = np.sum(g * (p[fa[:, 0]] - c), 1).sum() > 0; return p, fa if out else fa[:, ::-1], uv, tint, gloss
def frite(m, a, b, w, q, bend=0, row=None):
    a, b = np.array(a, float), np.array(b, float); d = b - a; L = np.linalg.norm(d); d /= L; u = np.cross(d, [.3, .2, 1]); u /= np.linalg.norm(u); v = np.cross(d, u); n = 8 if q else 4; an = (np.arange(n + 1) + .5) / n * 2 * np.pi; sq = np.column_stack([np.cos(an), np.sin(an)]); sq = np.sign(sq) * np.abs(sq) ** .45 * [1, rng.uniform(.75, 1)]; st = [0, .02, .25, .5, .75, .98, 1] if q else [0, .03, .97, 1]; row = rng.integers(0, 4) if row is None else row; P, U = [], []
    for s in st: e = .72 if s in (0, 1) else 1.; P.append(a + d * L * s + u * bend * L * (4 * s * (1 - s)) + (sq[:, :1] * u + sq[:, 1:] * v) * w / 2 * e); U.append(np.column_stack([np.full(n + 1, .03 + .94 * s), (row + .12 + .76 * np.abs(((np.arange(n + 1) / n * 2) % 2) - 1)) / 4]))
    p, uv = np.concatenate(P), np.concatenate(U); f = grid(n + 1, len(st)); t = np.full(3, rng.uniform(225, 255)); t[2] *= rng.uniform(.88, 1); m.add(p, f, cuv('fries', uv), t, .16)
    for k, s in ((0, -1), (len(st) - 1, 1)): o = k * (n + 1); q_ = np.vstack([p[o:o + n], p[o:o + n].mean(0)]); f = np.array([[i, (i + 1) % n, n] for i in range(n)]); m.add(q_, f, cuv('fries', np.vstack([uv[o:o + n], [.5, .5 / 4]])), t * .97, .12, side=(a + b) / 2)
def gltf(name, cell, tris, k=1.0):
    p = D + '/ph/%s/%s' % (name, name); j = json.load(open(p + '_1k.gltf')); b = open(D + '/ph/%s/%s.bin' % (name, name), 'rb').read(); out = []
    for me in j['meshes']:
        for pr in me['primitives']:
            def acc(i): a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; ty = {5126: np.float32, 5123: np.uint16, 5125: np.uint32}[a['componentType']]; n = {'VEC3': 3, 'VEC2': 2, 'SCALAR': 1}[a['type']]; return np.frombuffer(b, ty, a['count'] * n, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, n).astype(float)
            out.append((acc(pr['attributes']['POSITION']), acc(pr['indices']).astype(int).reshape(-1, 3), acc(pr['attributes']['TEXCOORD_0'])))
    P = np.concatenate([o[0] for o in out]); T = np.concatenate([o[2] for o in out]); F_ = []; o = 0
    for a in out: F_.append(a[1] + o); o += len(a[0])
    return thin(P * k, np.concatenate(F_), T, tris)
def thin(P, F_, T, tris):
    if len(F_) <= tris: return P, F_, T
    import fast_simplification as fs
    q = np.round(P / 1e-6).astype(np.int64); _, idx, inv = np.unique(q, axis=0, return_index=True, return_inverse=True); W = P[idx]; f = inv.ravel()[F_]; f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]; p2, f2 = fs.simplify(W.astype(np.float32), f.astype(np.int32), 1 - tris / len(f))
    from scipy.spatial import cKDTree
    ctr = P[F_].mean(1); tr = cKDTree(ctr); c2 = p2[f2].mean(1); _, near = tr.query(c2); p = p2[f2].reshape(-1, 3); uv = []                       # take each new triangle's picture from the old one it lies on
    for k, i in enumerate(near): a, b, c = P[F_[i]]; ta, tb, tc = T[F_[i]]; A2 = np.column_stack([b - a, c - a]); s, *_ = np.linalg.lstsq(A2, (p[k * 3:k * 3 + 3] - a).T, rcond=None); uv.append(ta + s.T @ np.array([tb - ta, tc - ta]))
    return p.astype(float), np.arange(len(p)).reshape(-1, 3), np.clip(np.concatenate(uv), 0, 1)
def sheet(w, d, nu, nv, h, cell, tint=WHITE, gloss=.05, thick=0):
    u, v = np.meshgrid(np.linspace(0, 1, nu), np.linspace(0, 1, nv)); u, v = u.ravel(), v.ravel(); p = np.column_stack([(u - .5) * w, np.zeros_like(u), (v - .5) * d]); p = h(p); f = grid(nu, nv); return p, f, cuv(cell, np.column_stack([u, v])), tint, gloss

def m_frites(q):
    m = M(); y = np.linspace(0, 1, 3); 
    def cone(R0, R1, H, inn):                                  # kraft cornet with a pointed back
        n = 28 if q else 12; a = np.linspace(0, 2 * np.pi, n + 1); A, I = np.meshgrid(a, np.arange(4)); s = I / 3; top = H * (1 + .16 * np.cos(A) + .02 * np.sin(5 * A)); r = (R0 + (R1 - R0) * s) * (1 + .02 * np.sin(A * 7 + s * 5)) - (.0012 if inn else 0); p = np.column_stack([(np.cos(A) * r).ravel(), (s * top).ravel(), (np.sin(A) * r).ravel()]); f = grid(n + 1, 4); return p, f if inn else f[:, ::-1], cuv('kraft', np.column_stack([(A / 6.2832).ravel(), 1 - s.ravel()])), (255, 250, 240), .04
    m.add(*[c if i != 1 else c[:, ::-1] for i, c in enumerate(cone(.028, .050, .105, False))]); m.add(*[c if i != 1 else c[:, ::-1] for i, c in enumerate(cone(.028, .050, .105, True))], side='in'); m.add(*lathe([(0, .0012), (.028, .0012)], 14, 'kraft'), side='up')
    for i in range(44 if q else 26): a, r = rng.uniform(0, 6.283), np.sqrt(rng.uniform(0, 1)); b = a + rng.normal(0, .5); r2 = r * rng.uniform(1.0, 1.35); frite(m, [np.cos(a) * r * .032, rng.uniform(.03, .06), np.sin(a) * r * .032], [np.cos(b) * r2 * .046, rng.uniform(.115, .158) - r * .012, np.sin(b) * r2 * .046], rng.uniform(.0085, .0115), q, rng.normal(0, .035))
    return m
def m_chips(q):
    m = M()
    for i in range(9): a = rng.uniform(0, 6.283); x, z = rng.normal(0, .055, 2); L = rng.uniform(.04, .08); y = .005 + (.009 if i % 4 == 3 else 0); frite(m, [x, y, z], [x + np.cos(a) * L, y + rng.uniform(0, .004), z + np.sin(a) * L], rng.uniform(.009, .011), q, rng.normal(0, .04))
    return m
def puck(r, h, n, cell, cellr, seed, tint, gloss=.14):         # a fried disc, soft edges
    p, f, uv, t, g = lathe([(0, h), (r * .55, h * 1.02), (r * .88, h * .97), (r, h * .72), (r * 1.01, h * .3), (r * .9, 0), (0, 0)], n, cell, tint, gloss, lambda a, i: np.column_stack([.5 + np.cos(a) * np.minimum(i * 1.6, 1) * .48, .5 + np.sin(a) * np.minimum(i * 1.6, 1) * .48])); d = noise3(p, seed, 90) * .0012; p = p + np.column_stack([p[:, 0] * 30 * d, d * (p[:, 1] > .002), p[:, 2] * 30 * d]); return p, f, uv, t, g
def m_panisses(q):
    m = M(); n = 18 if q else 8; W, Dp, H = .150, .105, .028      # kraft tray
    for a, b, c, d in [((-1, -1), (1, -1), 0, 0), ((1, -1), (1, 1), 0, 0), ((1, 1), (-1, 1), 0, 0), ((-1, 1), (-1, -1), 0, 0)]:
        P = [[a[0] * W * .42, .001, a[1] * Dp * .40], [b[0] * W * .42, .001, b[1] * Dp * .40], [b[0] * W * .5, H, b[1] * Dp * .5], [a[0] * W * .5, H, a[1] * Dp * .5]]
        for s in (1, -1): m.add(np.array(P) * [1 + .004 * s, 1, 1 + .004 * s], [[0, 1, 2], [0, 2, 3]] if s < 0 else [[0, 2, 1], [0, 3, 2]], cuv('kraft', np.array([[0, 1], [1, 1], [1, .7], [0, .7]])), WHITE, .04, side='keep')
    m.add([[-W * .42, .001, -Dp * .4], [W * .42, .001, -Dp * .4], [W * .42, .001, Dp * .4], [-W * .42, .001, Dp * .4]], [[0, 2, 1], [0, 3, 2]], cuv('kraft', np.array([[0, 0], [1, 0], [1, 1], [0, 1]])), WHITE, .04, side='up')
    for i, (x, z, y, tx, tz) in enumerate([(-.04, -.018, .003, .1, .05), (.005, -.02, .003, -.06, 0), (.045, -.015, .004, 0, .2), (-.035, .022, .004, -.12, .1), (.012, .022, .003, .05, -.1), (.05, .02, .006, .1, .1), (-.018, 0, .017, .16, -.12), (.028, .004, .018, -.12, .22), (.002, .003, .031, .1, .3)]):
        p, f, uv, t, g = puck(rng.uniform(.021, .025), .0125, n, 'panis', 'panis', i, rng.uniform(.9, 1) * np.array([255, 250, 240])); m.add(p @ (rot('z', tz) @ rot('x', tx) @ rot('y', i)).T + [x, y, z], f, uv, t, g)
    return m
def m_pizza(q, ang=.80, R=.15):
    m = M(); nr, na = (26, 20) if q else (8, 6); r, a = np.meshgrid(np.linspace(0, 1, nr), np.linspace(-ang / 2, ang / 2, na)); r, a = r.ravel(), a.ravel(); a0 = 2.2; u, v = PC[0] + np.cos(a + a0) * r * PC[2], PC[1] + np.sin(a + a0) * r * PC[2]; h = PZH[np.clip((v * 1024).astype(int), 0, 1023), np.clip((u * 1024).astype(int), 0, 1023)]
    y = .005 + h * .012 + .011 * np.exp(-((r - .93) / .055) ** 2) * (h * .5 + .6); y[r > .995] = .006; p = np.column_stack([(r - .55) * np.cos(a) * R + (np.cos(a) - 1) * .55 * R, y, r * np.sin(a) * R]); f = grid(nr, na); m.add(p, f, cuv('pizza', np.column_stack([u, v])), WHITE, .22 * (1 - np.clip((r - .82) / .1, 0, 1)) + .04, side='up')
    b = p.copy(); b[:, 1] = .0; m.add(b, f[:, ::-1], cuv('bread', np.column_stack([.3 + .1 * r, .3 + .1 * a])), (235, 200, 150), .02, side='down')
    for e, s in ((np.arange(nr), 1), ((na - 1) * nr + np.arange(nr), -1), (np.arange(na) * nr + nr - 1, -1)): P = np.vstack([p[e], b[e]]); k = len(e); f = grid(k, 2); m.add(P, f if s < 0 else f[:, ::-1], cuv('bread', np.column_stack([np.tile(np.linspace(.35, .5, k), 2), np.repeat([.3, .34], k)])), (250, 225, 175), .03, side=(0, .008, 0))
    return m
def m_glace(q, cell):
    m = M(); n = 24 if q else 10; H = .115; m.add(*[c if i != 1 else c[:, ::-1] for i, c in enumerate(lathe([(.002, 0), (.013, H * .45), (.0265, H * .97), (.0275, H)], n, 'waffle', WHITE, .05))]); m.add(*lathe([(.012, H * .5), (.0255, H * .97), (.0275, H)], n, 'waffle', WHITE, .05), side='in'); k = 17 if q else 8
    m.add(*ball(.032, np.array([0, H + .015, 0]), cell, k, (1.02, .95, 1.02), .035, 3, gloss=.34)); m.add(*[c if i != 0 else c for i, c in enumerate(ball(.0275, np.array([.004, H + .053, .002]), cell, k, (1, .95, 1), .04, 9, axis=(.3, .8, -.5), gloss=.34))])
    a = np.linspace(0, 2 * np.pi, 2 * n + 1); rr = .0305 + .0035 * noise3(np.column_stack([np.cos(a), np.sin(a), a * 0]), 5, 4); prof = [(0, .006), (.0035, .001), (.002, -.007), (-.004, -.006)]; P = np.concatenate([np.column_stack([np.cos(a) * (rr + dx), np.full_like(a, H + dy), np.sin(a) * (rr + dx)]) for dx, dy in prof]); m.add(P, grid(2 * n + 1, 4), cuv(cell, np.column_stack([np.tile(np.abs((a / 1.57) % 2 - 1), 4) * .5 + .3, np.repeat([.5, .55, .6, .65], 2 * n + 1)])), WHITE, .3); return m
def m_navettes(q):
    m = M(); nu, nv = (22, 12) if q else (9, 6)
    for k, (x, y, z, a, tl) in enumerate([(0, 0, -.021, .1, 0), (.006, 0, .02, -.12, 0), (0, .017, -.001, .9, .06)]):
        s, t = np.meshgrid(np.linspace(-1, 1, nu), np.linspace(0, 2 * np.pi, nv + 1)); s, t = s.ravel(), t.ravel(); L, W, H = .045, .0165, .0155; w = (1 - np.abs(s) ** 2.4) ** .8 + .04; Y = np.sin(t); slit = np.exp(-(np.cos(t) / .20) ** 2) * (Y > 0) * np.clip((.78 - np.abs(s)) * 6, 0, 1); yy = np.where(Y > 0, Y * H * (.45 + .55 * w), Y * .004) * np.minimum(w * 1.3, 1); p = np.column_stack([s * L, yy + .004 - slit * .0075, np.cos(t) * W * w * (1 + .02 * noise3(np.column_stack([s, t, s * 0]), k, 3))]); uv = cuv('cook', np.column_stack([.5 + s * .48, .5 + np.cos(t) * .3])); tint = np.column_stack([np.full(len(s), 250.), 226 - 40 * slit - 26 * np.abs(s) ** 3, 188 - 70 * slit - 50 * np.abs(s) ** 3]); m.add(p @ (rot('y', a) @ rot('x', tl)).T + [x, y, z], grid(nu, nv + 1)[:, ::-1], uv, tint, .08)
    return m
def m_croissant(q):
    P, F_, T = gltf('croissant', 'crois', 2000 if q else 450); P = P - (P.min(0) + P.max(0)) / 2; P[:, 1] -= P[:, 1].min(); e = np.argsort(-np.ptp(P, axis=0)); print('croissant', np.ptp(P, axis=0)); return M().add(P * .82, F_, cuv('crois', T), WHITE, .22)
def bread():
    v, t, f, ft = [], [], [], []
    for l in open(D + '/acg/3DBread007/3DBread007_LQ-1K-JPG.obj'):
        w = l.split()
        if not w: continue
        if w[0] == 'v': v.append([float(x) for x in w[1:4]])
        elif w[0] == 'vt': t.append([float(w[1]), 1 - float(w[2])])
        elif w[0] == 'f':
            c = [x.split('/') for x in w[1:]]
            for i in range(1, len(c) - 1): f.append([int(c[k][0]) - 1 for k in (0, i, i + 1)]); ft.append([int(c[k][1]) - 1 for k in (0, i, i + 1)])
    v, t, f, ft = map(np.array, (v, t, f, ft)); v = v - (v.min(0) + v.max(0)) / 2; print('bread', np.ptp(v, axis=0), len(f)); return v[f].reshape(-1, 3), np.arange(f.size).reshape(-1, 3), t[ft].reshape(-1, 2)
BR = bread()
def cut(P, F_, T, y, keep):                                     # clips a mesh at height y
    p, t = [], []
    for f in F_:
        poly = [(P[i], T[i]) for i in f]; o = []
        for i in range(3):
            (a, ta), (b, tb) = poly[i], poly[(i + 1) % 3]; da, db = (a[1] - y) * keep, (b[1] - y) * keep
            if da >= 0: o.append((a, ta))
            if da * db < 0: k = da / (da - db); o.append((a + (b - a) * k, ta + (tb - ta) * k))
        for i in range(1, len(o) - 1): p += [o[0][0], o[i][0], o[i + 1][0]]; t += [o[0][1], o[i][1], o[i + 1][1]]
    return np.array(p), np.arange(len(p)).reshape(-1, 3), np.array(t)
def m_sandwich(q, L=.21):
    m = M(); P, F_, T = BR; e = np.ptp(P, axis=0); ax = np.argsort(-e); P = P[:, [ax[0], ax[2], ax[1]]] if ax[2] != 1 else P if ax[0] == 0 else P[:, [2, 1, 0]] * [1, 1, -1]; e = np.ptp(P, axis=0); P = P * [L / e[0], .056 / e[1], .070 / e[2]]; F2 = F_; a, b, c = P[F2[0]]; vol = np.einsum('ij,ij->i', P[F2[:, 0]], np.cross(P[F2[:, 1]], P[F2[:, 2]])).sum(); F2 = F2 if vol > 0 else F2[:, ::-1]
    for keep, dy in ((1, .036), (-1, .022)): p, f, t = cut(P, F2, T, -.004, keep); m.add(p + [0, dy, 0], f, cuv('bread', t), (255, 246, 230), .14, side='keep')
    n = 72 if q else 24; a = np.linspace(0, 2 * np.pi, n + 1); r = 4; ex = np.sign(np.cos(a)) * np.abs(np.cos(a)) ** .75 * L * .485; ez = np.sign(np.sin(a)) * np.abs(np.sin(a)) ** .75 * .0335; k = [0, .35, .7, 1]; nz = noise3(np.column_stack([ex, ez, a * 0]), 4, 60); pp = np.concatenate([np.column_stack([ex * (1 + (.03 + .025 * nz) * np.sin(np.pi * s)), np.full(n + 1, .0335 - .019 * s) - .004 * nz * s, ez * (1 + (.13 + .11 * nz) * np.sin(np.pi * s))]) for s in k]); u = np.abs(((a + np.pi / 2) / np.pi) % 2 - 1); m.add(pp, grid(n + 1, 4), cuv('fill', np.column_stack([np.tile(u, 4), np.repeat(k, n + 1)])), WHITE, .24); return m
GP = (np.float32([(690, 470), (800, 462), (1000, 452), (1250, 450), (1450, 458), (1600, 478), (1700, 510), (1757, 555)]), np.float32([(690, 560), (800, 598), (1000, 650), (1250, 682), (1450, 680), (1600, 650), (1700, 610), (1757, 580)]))
def lemon(q):
    m = M(); n, k = (12, 8) if q else (6, 4); s, t = np.meshgrid(np.linspace(-1, 1, n), np.linspace(0, 1.1, k)); s, t = s.ravel(), t.ravel(); L, R = .031, .023; w = np.sqrt(np.clip(1 - s ** 2, 0, 1)) + .02; p = np.column_stack([s * L, np.sin(t) * w * R, np.cos(t) * w * R]); f = grid(n, k); m.add(p, f, cuv('peel', np.column_stack([.5 + s * .5, t / 1.1])), WHITE, .3)
    for A, sd in ((0, 1), (1.1, -1)): ss = np.linspace(-1, 1, n); w = np.sqrt(np.clip(1 - ss ** 2, 0, 1)) + .02; P = np.vstack([np.column_stack([ss * L, ss * 0, ss * 0]), np.column_stack([ss * L, np.sin(A) * w * R, np.cos(A) * w * R])]); f = grid(n, 2); m.add(P, f if sd > 0 else f[:, ::-1], cuv('flesh', np.vstack([np.column_stack([.5 - ss * .5, ss * 0]), np.column_stack([.5 - ss * .5, w * .97])])), (255, 250, 225), .5, side=(0, R * .26, R * .42))
    return m
def m_sardines(q):
    m = M(); e = 12 if q else 5
    for i, (z, a, x) in enumerate([(-.036, .04, -.006), (0, -.03, .006), (.036, .05, 0)]): fsh = fish('grill%d' % i, 'gtail', .165, e, .5, 1.12, [.05, -.04, .06][i], .42, prof=GP); m.join(fsh, rot('y', a) @ rot('x', -1.25), (x, .0175, z))
    m.join(lemon(q), rot('y', .8) @ rot('x', -.4), (-.052, .008, .062)); return m
def plate(q, R=.13, tint=(250, 248, 244)): return M().add(*lathe([(0, .004), (R * .62, .004), (R * .70, .008), (R * .96, .017), (R, .0185), (R * .985, .0160), (R * .68, .003), (R * .60, 0), (0, 0)], 48 if q else 18, 'white', tint, .72))
def bowl(q, R=.105): return M().add(*lathe([(0, .010), (R * .45, .012), (R * .80, .030), (R * .95, .055), (R, .062), (R * 1.32, .067), (R * 1.33, .064), (R * 1.02, .058), (R * .84, .028), (R * .5, .003), (R * .45, 0), (0, 0)], 52 if q else 18, 'white', (248, 246, 240), .72))
def m_bouille(q):
    m = M(); n = 40 if q else 14; R = .093; u, v = np.meshgrid(np.linspace(-1, 1, n), np.linspace(-1, 1, n)); u, v = u.ravel(), v.ravel(); a = np.sqrt(1 - v ** 2 / 2); X, Z = u * np.sqrt(1 - v ** 2 / 2), v * np.sqrt(1 - u ** 2 / 2); px, py = X * 495 + 495, Z * 495 + 495                          # the fish steaks in the picture stand proud of the broth
    bump = lambda cx, cy, rx, ry: np.clip(1.6 * (1 - ((px - cx) / rx) ** 2 - ((py - cy) / ry) ** 2), 0, 1); h = .011 * bump(258, 400, 128, 138) * (1 - .8 * bump(222, 362, 50, 58)) + .010 * bump(270, 738, 82, 118) + .006 * bump(410, 700, 52, 44); m.add(np.column_stack([X * R, .047 + h, Z * R]), grid(n, n), cuv('soup', np.column_stack([.5 + X * .5, .5 + Z * .5])), WHITE, .85 - .45 * np.clip(h / .008, 0, 1), side='up')
    for i, (x, z, a, t) in enumerate([(.05, .035, .5, .22), (.03, .062, 1.4, -.12), (.055, -.03, 2.4, .1)]):                # toasted bread, two of the three with rouille
        W, H, T = .042, .034, .009; bx = np.array([[sx * W / 2, sy * T / 2, sz * H / 2] for sy in (1, -1) for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]); RR = rot('y', a) @ rot('x', t); P = bx @ RR.T + [x, .056, z]; m.add(P[:4], [[0, 2, 1], [0, 3, 2]], cuv('toast', np.array([[0, 0], [1, 0], [1, 1], [0, 1]])), (255, 236, 205), .06, flat=True, side='up'); m.add(P, [[0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]], cuv('toast', np.array([[.1, .02], [.9, .02], [.9, .05], [.1, .05]] * 2)), (220, 170, 110), .06, flat=True)
        if i < 2: p, f, uv, tt, g = ball(.012, np.array([0, .0055, 0]), 'panis', 9 if q else 5, (1.15, .42, 1), .12, i, tint=(235, 120, 40), gloss=.3); m.add(p @ RR.T + [x, .056, z], f, uv, tt, g)
    for x, z, a, op in [(-.005, .052, .3, .7), (-.03, -.052, 2, .5), (.02, -.045, 4, .8)]:                                    # mussels
        for s in (1, -1): p, f, uv, tt, g = ball(1, np.zeros(3), 'white', 9 if q else 5, (.021, .0075, .0115), tint=(26, 28, 42), gloss=.8); p[:, 0] += .004 * (p[:, 0] / .021) ** 2 * 0; p = p @ rot('x', 0).T; keep = p[:, 1] * s >= -.0008; p[:, 1] = np.where(keep, p[:, 1], 0); m.add(p @ (rot('y', a) @ rot('x', s * -op * .5)).T + [x, .053 + s * .003, z], f, uv, tt, g)
        m.add(*ball(.009, np.array([x, .055, z]), 'panis', 7 if q else 4, (1.2, .6, .7), .1, 2, tint=(255, 165, 70), gloss=.4))
    return m
def m_poisson(q): return fish('flank', 'tail', .19, 10 if q else 4, .42, 1.12, .03, .75)
def m_box(q, W=.33, H=.04):                                    # pizza box, lid thrown open, crusts left inside
    m = M(); w = W / 2; T = np.array([[0, 0], [1, 0], [1, 1], [0, 1]])
    def pan(P, tint, cell='card', uv=T): m.add(P, [[0, 2, 1], [0, 3, 2]], cuv(cell, uv), tint, .03, flat=True, side='keep'); m.add(np.array(P) - [0, .0025, 0], [[0, 1, 2], [0, 2, 3]], cuv('white', uv), (238, 236, 230), .06, flat=True, side='keep')
    pan([[-w, .003, -w], [w, .003, -w], [w, .003, w], [-w, .003, w]], WHITE); a = .35; Y, Zz = np.sin(a) * W, -w - np.cos(a) * W; pan([[-w, H + Y, Zz], [w, H + Y, Zz], [w, H, -w], [-w, H, -w]], WHITE)
    E = np.array([[0, .9], [1, .9], [1, 1], [0, 1]])
    for A, B in (((-w, -w), (w, -w)), ((w, -w), (w, w)), ((w, w), (-w, w)), ((-w, w), (-w, -w))):
        P = np.array([[A[0], 0, A[1]], [B[0], 0, B[1]], [B[0], H, B[1]], [A[0], H, A[1]]]); m.add(P, [[0, 2, 1], [0, 3, 2]], cuv('white', E), (238, 236, 230), .06, flat=True, side='keep'); m.add(P * [.99, 1, .99], [[0, 1, 2], [0, 2, 3]], cuv('card', E), WHITE, .03, flat=True, side='keep')
    m.join(m_pizza(q, .62), rot('y', 2.3), (.03, .004, .03)); 
    for x, z, a in ((-.09, .06, .4), (-.05, .11, 1.7)): m.add(*[c if i else c @ rot('y', a).T + [x, .013, z] for i, c in enumerate(ball(1, np.zeros(3), 'bread', 9 if q else 5, (.045, .010, .013), .08, 3, tint=(250, 215, 160), gloss=.05))])
    return m
def crumple(R, seed, cell, tint, gloss, q, open_=.7):            # a sheet squeezed round something and left half open
    n = 26 if q else 9; u, v = np.meshgrid(np.linspace(-1, 1, n), np.linspace(-1, 1, n)); u, v = u.ravel(), v.ravel(); r = np.maximum(np.abs(u), np.abs(v)); a = np.arctan2(v, u); th = r * (np.pi * open_); d = np.column_stack([np.sin(th) * np.cos(a), -np.cos(th), np.sin(th) * np.sin(a)]); rr = R * (1 + .20 * noise3(d * 3, seed, 1.7) + .11 * np.abs(noise3(d * 3, seed + 5, 4.5))); p = d * rr[:, None] * [1.25, .72, .85]; p[:, 1] -= p[:, 1].min(); return p, grid(n, n), cuv(cell, np.column_stack([u * .5 + .5, v * .5 + .5])), tint, gloss
def m_kebab(q):
    m = M(); s = crumple(.075, 3, 'foil', WHITE, .95, q, .66); m.add(*s, side='keep'); m.add(s[0], s[1][:, ::-1], *s[2:], side='keep'); P, F_, T = cut(*[x for x in BR], 0 * 1., 1) if False else BR; e = np.ptp(P, axis=0); vol = np.einsum('ij,ij->i', P[F_[:, 0]], np.cross(P[F_[:, 1]], P[F_[:, 2]])).sum(); m.add(P * (.105 / e.max()) @ rot('z', .35).T + [.01, .052, 0], F_ if vol > 0 else F_[:, ::-1], cuv('bread', T), (255, 236, 205), .08)
    for i in range(9): x, z = rng.normal(0, .028), rng.normal(0, .018); m.add(*[c if k else c @ (rot('y', rng.uniform(0, 6)) @ rot('z', rng.normal(0, .5))).T + [x + .02, .078 + rng.uniform(0, .008), z] for k, c in enumerate(ball(1, np.zeros(3), 'grill1', 6 if q else 4, (.018, .004, .008), .2, i, tint=(255, 215, 180), gloss=.3))])
    for i in range(5): x, z = rng.normal(.03, .02), rng.normal(0, .025); a = rng.uniform(0, 6); frite(m, [x, .083, z], [x + np.cos(a) * .05, .09, z + np.sin(a) * .05], .0095, q, .02)
    return m
def m_papier(q): s = crumple(.055, 11, 'foil', (255, 250, 240), .05, q, .85); return M().add(*s, side='keep').add(s[0], s[1][:, ::-1], *s[2:], side='keep')
def m_arete(q):                                                # what is left of a fish
    m = M(); f = fish('flank', 'tail', .24, 9 if q else 4, .42, 1.2, 0, .6); 
    for p, n, uv, c, fa in zip(f.p, f.n, f.t, f.c, f.f):
        base = 0
        fa = fa - fa.min(); x = p[fa][:, :, 0]; keep = (x.min(1) > .060) | (x.max(1) < -.066)
        if keep.any(): m.add(p @ rot('x', 1.35).T + [0, .010, 0], fa[keep], uv, c[:, :3], .5, side='keep'); m.add(p @ rot('x', 1.35).T + [0, .010, 0], fa[keep][:, ::-1], uv, c[:, :3], .3, side='keep')
    bone = (238, 226, 205); st = np.linspace(-.075, .075, 15 if q else 8)
    def stick(a, b, r): a, b = np.array(a), np.array(b); d = b - a; d = d / np.linalg.norm(d); u = np.cross(d, [0, 1, .1]); u /= np.linalg.norm(u); v = np.cross(d, u); an = np.arange(5) / 4 * 2 * np.pi; R = lambda c, k: c + (np.cos(an)[:, None] * u + np.sin(an)[:, None] * v) * r * k; m.add(np.vstack([R(a, 1), R(b, .45)]), grid(5, 2), cuv('white', np.full((10, 2), .5)), bone, .3)
    stick([-.078, .010, 0], [.078, .011, 0], .0022)
    for x in st[1:]: w = .030 * np.sin(np.clip((x + .095) / .19, 0, 1) * np.pi) + .006; [stick([x, .010, 0], [x - .014, .006 + .003 * s, s * w], .0009) for s in (1, -1)]
    return m
def m_sac(q): P, F_, T = gltf('trashbag', 'bag', 4482 if q else 700); P = P - (P.min(0) + P.max(0)) / 2; print('bag', np.ptp(P, axis=0)); P = P @ rot('z', 1.25).T; P[:, 1] -= P[:, 1].min(); return M().add(P, F_, cuv('bag', T), WHITE, .5)
def m_caisse(q):                                               # polystyrene fish box: crushed ice and the morning's sardines
    m = M(); W, Dp, H, t = .60, .40, .12, .022
    def bx(x0, x1, y0, y1, z0, z1): c = np.array([[x, y, z] for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]); f = [[0, 1, 3], [0, 3, 2], [4, 6, 7], [4, 7, 5], [0, 4, 5], [0, 5, 1], [2, 3, 7], [2, 7, 6], [0, 2, 6], [0, 6, 4], [1, 5, 7], [1, 7, 3]]; m.add(c, f, cuv('white', np.full((8, 2), .5)), (244, 246, 247), .1, flat=True)
    bx(-W/2, W/2, 0, H, -Dp/2, -Dp/2+t); bx(-W/2, W/2, 0, H, Dp/2-t, Dp/2); bx(-W/2, -W/2+t, 0, H, -Dp/2+t, Dp/2-t); bx(W/2-t, W/2, 0, H, -Dp/2+t, Dp/2-t)
    n = 40 if q else 10; p, f, uv, tt, g = sheet(W - 2 * t, Dp - 2 * t, n, int(n * .7), lambda p: np.column_stack([p[:, 0], .088 + .008 * noise3(p, 2, 40) + (rng.uniform(-.006, .008, len(p)) if q else 0), p[:, 2]]), 'white', (222, 234, 240), .75); m.add(p, f, uv, tt, g, flat=True, side='up')
    for i in range(16): a = rng.normal(0, .10) + (np.pi if rng.random() < .15 else 0); r, c = divmod(i, 8); m.join(fish('flank', 'tail', rng.uniform(.17, .2), 7 if q else 3, .42, 1.12, rng.normal(0, .05), .75), rot('y', np.pi / 2 + a) @ rot('x', rng.choice([-1, 1]) * rng.uniform(1.2, 1.5)), (-.23 + c * .066 + rng.normal(0, .006), .107 + rng.uniform(0, .008), (-.085 if r == 0 else .085) + rng.normal(0, .01)))
    return m
def m_geante(q):                                               # thirty metres, lying on its side across the harbour mouth
    m = fish('flank', 'tail', 38, 40 if q else 14, .46, 1.18, .0, .8); return m

# ---------------------------------------------------------------- light that cannot get in: rays from every side, against a depth picture
def ao(P, N, F_, ground=True, N_=48, G_=170):
    P0 = P; ext = np.abs(P).max() * 1.05; a, b, c = P[F_[:, 0]], P[F_[:, 1]], P[F_[:, 2]]; ar = np.linalg.norm(np.cross(b - a, c - a), axis=1); cell = 2 * ext / G_; k = np.minimum((ar / (cell * cell) * 1.6 + 2).astype(int), 6000); idx = np.repeat(np.arange(len(F_)), k); u, v = rng.random(len(idx)), rng.random(len(idx)); fl = u + v > 1; u[fl], v[fl] = 1 - u[fl], 1 - v[fl]; Q = a[idx] + (b - a)[idx] * u[:, None] + (c - a)[idx] * v[:, None]
    s = np.zeros(len(P)); w = np.zeros(len(P)); i = np.arange(N_) + .5; ph = np.arccos(1 - 2 * i / N_); th = np.pi * (1 + 5 ** .5) * i
    for d in np.column_stack([np.cos(th) * np.sin(ph), np.cos(ph), np.sin(th) * np.sin(ph)]):
        cs = np.clip(N @ d, 0, 1); w += cs
        if ground and d[1] < 0: s += cs * .35; continue
        e = np.cross(d, [.12, .33, .9]); e /= np.linalg.norm(e); g = np.cross(d, e); pix = lambda X: (np.clip(((X @ e) / ext * .5 + .5) * G_, 0, G_ - 1).astype(int) * G_ + np.clip(((X @ g) / ext * .5 + .5) * G_, 0, G_ - 1).astype(int)); z = np.full(G_ * G_, -1e9); np.maximum.at(z, pix(Q), Q @ d); X = P + N * cell * 1.2; s += cs * (z[pix(X)] < X @ d + cell * 1.3)
    return np.clip(s / np.maximum(w, 1e-3), 0, 1)

MODELS = dict(frites=m_frites, chips=m_chips, panisses=m_panisses, pizza=m_pizza, glace=lambda q: m_glace(q, 'van'), sorbet=lambda q: m_glace(q, 'fram'), navettes=m_navettes, croissant=m_croissant, sandwich=m_sandwich, sardines=m_sardines, bouillabaisse=m_bouille, poisson=m_poisson, assiette=plate, bol=bowl, boite=m_box, kebab=m_kebab, papier=m_papier, arete=m_arete, sac=m_sac, caisse=m_caisse, geante=m_geante)
pos, nor, uvs, cols, idx, table = [], [], [], [], [], {}; vo = io = 0
for name, fn in MODELS.items():
    e = []
    for q in (1, 0):
        rng = np.random.default_rng(hash(name) % 1 + len(name) * 31 + ord(name[0])); P, N, T, C_, F_ = fn(q).out(); P[:, 0] -= 0; A = ao(P, N, F_, ground=name not in ('poisson', 'geante')); u, inv = np.unique(np.column_stack([np.round(P * (1e5 if name != 'geante' else 1e3)), np.round(N * 60), np.round(T * 8192), np.round(C_)]), axis=0, return_inverse=True); inv = inv.ravel(); first = np.zeros(len(u), int); first[inv] = np.arange(len(P)); P, N, T, C_, A = (x[first] for x in (P, N, T, C_, A)); F_ = inv[F_]; F_ = F_[(F_[:, 0] != F_[:, 1]) & (F_[:, 1] != F_[:, 2]) & (F_[:, 0] != F_[:, 2])]
        k = float(np.abs(P).max()) * 1.0001; pos.append(np.column_stack([np.round(P / k * 32767), np.zeros(len(P))]).astype(np.int16)); nor.append(np.column_stack([np.round(N * 127), np.round(A * 127)]).astype(np.int8)); uvs.append(np.round(T * 65535).astype(np.uint16)); cols.append(np.round(C_).astype(np.uint8)); idx.append((F_).astype(np.uint16)); assert len(P) < 65536; e.append([vo, len(P), io, F_.size, k, *np.round(P.min(0), 4).tolist(), *np.round(P.max(0), 4).tolist()]); vo += len(P); io += F_.size
    table[name] = e; print(f'{name:14s}', [x[3] // 3 for x in e], 'tris', e[0][5:])
sec = {'p': ('i2', np.concatenate(pos)), 'n': ('i1', np.concatenate(nor)), 't': ('u2', np.concatenate(uvs)), 'c': ('u1', np.concatenate(cols)), 'i': ('u2', np.concatenate(idx))}; s, body, o = {}, b'', 0
for k, (t, a) in sec.items(): b = a.tobytes(); b += b'\0' * (-len(b) % 4); s[k] = [t, o, a.size]; o += len(b); body += b
h = json.dumps({'m': table, 's': s}).encode(); h += b' ' * (-len(h) % 4); raw = struct.pack('<I', len(h)) + h + body; open(OUT + '/food.bin', 'wb').write(gzip.compress(raw, 9)); print('bin', len(raw), 'verts', vo)

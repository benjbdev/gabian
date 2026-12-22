"""Reads the building's parts off each front: windows and loggias (in), balconies, string courses and cornices (out), awnings. Classic vision on the straight image and the measured depth.
Usage: python model.py <work_dir> <tiles_dir> [front ids...]   reads im1/ and fr/, writes mod/<id>.json (parts) and mod/<id>.npy (depth to read the photos at)"""
import warnings; warnings.filterwarnings('ignore')
import sys, os, json, numpy as np, cv2
from scipy import ndimage as ndi
from multiprocessing import Pool
from spec import SPEC
WD, TD = sys.argv[1:3]; GD, GI, UP, S = .05, .02, 3., .04
def grow(P, box, it=60):
    """the rectangle that gathers most of P (positive inside, negative outside), from a first guess"""
    I = np.pad(P.cumsum(0).cumsum(1), ((1, 0), (1, 0))); H, W = P.shape; f = lambda b: I[b[1], b[3]] - I[b[0], b[3]] - I[b[1], b[2]] + I[b[0], b[2]]; b = list(box); v = f(b)                    # b = r0 r1 c0 c1
    for _ in range(it):
        best = None
        for k in range(4):
            for s in (-12, -4, -1, 1, 4, 12):
                c = list(b); c[k] += s
                if c[0] < 0 or c[2] < 0 or c[1] > H or c[3] > W or c[1] - c[0] < 6 or c[3] - c[2] < 6: continue
                q = f(c)
                if q > v + 1e-6: v, best = q, c
        if best is None: break
        b = best
    return b, v
def side(G, lo, hi, a, b, axis):
    """shift a side to where the picture changes most, within reach"""
    r = range(max(lo, 1), min(hi, G.shape[axis] - 1)); v = [G[a:b, i].mean() if axis else G[i, a:b].mean() for i in r]; return r[int(np.argmax(v))] if len(v) and max(v) > .01 else None
def snap(v, tol):
    """values that nearly agree made equal"""
    v = np.array(v, float); o = v.argsort(); out = v.copy(); i = 0
    while i < len(o):
        j = i
        while j + 1 < len(o) and v[o[j + 1]] - v[o[i]] < tol: j += 1
        out[o[i:j + 1]] = np.median(v[o[i:j + 1]]); i = j + 1
    return out
def parts(fi, f, z, im):
    D, dw = z['D'], im['dw']; h2, w2 = im['img'].shape[:2]; W, H = int(w2*GI/S), int(h2*GI/S); yT = f['y1'] + UP; y = lambda r: yT - r*S; row = lambda v: int(round((yT - v)/S)); C = cv2.resize(im['img'], (W, H), interpolation=cv2.INTER_AREA).astype('f4')/160; L = C @ np.array([.12, .58, .30], 'f4')
    N = cv2.resize(D - dw[None], (W, H), interpolation=cv2.INTER_LINEAR); N = cv2.GaussianBlur(N, (0, 0), 1.2); top = np.full(W, -9e9); 
    for (a, b, d), t in zip(f['s'], f['tops']): i, j = max(0, int(a/S)), min(W, int(b/S) + 1); k = t; top[i:j] = np.maximum(top[i:j], k)
    top[top < -1e9] = f['y1']; yy = y(np.arange(H) + .5)[:, None]; inside = (yy < top[None] - .15) & (yy > f['y0'] + .1)
    q = 5; Ls = cv2.resize(np.where(inside, L, np.nan), (max(1, W//q), max(1, H//q)), interpolation=cv2.INTER_NEAREST); Lf = np.where(np.isnan(Ls), np.nanmedian(Ls), Ls); Lw = cv2.resize(cv2.GaussianBlur(ndi.percentile_filter(Lf, 72, size=(17, 19)).astype('f4'), (0, 0), 3), (W, H)); Lw = np.maximum(Lw, .8*np.nanmedian(Lf))
    dark = np.clip((1 - cv2.GaussianBlur(L, (0, 0), 1)/Lw)/.40, 0, 1); din = np.clip((-N - .07)/.12, 0, 1); G = .62*dark + .55*din; G[~inside] = 0; P = np.clip(G, 0, 1) - .47; P = np.where(inside, P, -1)
    gx = np.abs(cv2.Sobel(cv2.GaussianBlur(L, (0, 0), .8), cv2.CV_32F, 1, 0))/4; gy = np.abs(cv2.Sobel(cv2.GaussianBlur(L, (0, 0), .8), cv2.CV_32F, 0, 1))/4
    m = cv2.morphologyEx((P > 0).astype('u1'), cv2.MORPH_OPEN, np.ones((13, 9), 'u1')); lb, n = ndi.label(m); out = []; Q = P.copy()
    for k, sl in enumerate(ndi.find_objects(lb)):
        blob = lb[sl] == k + 1; todo = blob.sum()
        for rep in range(8):
            B = np.where((lb[sl] == k + 1), Q[sl], -9)
            if (B > 0).sum()*S*S < .35: break
            c = ndi.uniform_filter((B > 0).astype('f4'), (13, 9)); r, s_ = np.unravel_index(c.argmax(), c.shape); r += sl[0].start; s_ += sl[1].start; b, v = grow(Q, [max(r - 5, 0), min(r + 5, H), max(s_ - 4, 0), min(s_ + 4, W)])
            Q[b[0]:b[1], b[2]:b[3]] = -.6
            w, h = (b[3] - b[2])*S, (b[1] - b[0])*S
            if v*S*S < .16 or w < .45 or h < .5: continue
            out.append(b)
    R = []
    for r0, r1, c0, c1 in out:
        i0, i1, j0, j1 = r0 + (r1-r0)//5, r1 - (r1-r0)//5, c0 + (c1-c0)//5, c1 - (c1-c0)//5; e = 6
        a = side(gx, c0 - e, c0 + e, i0, i1, 1); b = side(gx, c1 - e, c1 + e, i0, i1, 1); c = side(gy, r0 - e, r0 + e, j0, j1, 0); d = side(gy, r1 - e, r1 + e, j0, j1, 0); c0, c1, r0, r1 = a or c0, b or c1, c or r0, d or r1
        if r1 - r0 < 12 or c1 - c0 < 10: continue
        dep = float(np.median(-N[r0 + 3:r1 - 3, c0 + 2:c1 - 2])); dk = float(dark[r0:r1, c0:c1].mean()); R.append([c0*S, c1*S, y(r1), y(r0), dep, dk])
    if R:
        A = np.array(R); order = np.arange(len(A))
        for k in (2, 3): A[:, k] = snap(A[:, k], .16)
        for k in (0, 1): A[:, k] = snap(A[:, k], .14)
        R = [list(map(float, r)) for r in A if r[1] - r[0] > .4 and r[3] - r[2] > .45]
    # what stands out: long level bands
    O = np.clip((N - .13)/.1, 0, 1); O[~((yy < top[None] + .5) & (yy > f['y0'] + 2.4))] = 0; o = cv2.morphologyEx((O > .5).astype('u1'), cv2.MORPH_OPEN, np.ones((2, 21), 'u1')); o = cv2.morphologyEx(o, cv2.MORPH_CLOSE, np.ones((3, 35), 'u1')); lb, n = ndi.label(o); B = []
    for k, sl in enumerate(ndi.find_objects(lb)):
        b = (lb[sl] == k + 1); r0, c0 = sl[0].start, sl[1].start; hh, ww = b.shape
        if ww*S < .8: continue
        dd = np.where(b, N[sl], np.nan); prof = b.sum(1); r = int(prof.argmax()); rows = np.nonzero(prof > .6*prof.max())[0]
        B.append([c0*S, (c0 + ww)*S, float(y(r0 + rows[-1] + 1)), float(y(r0 + rows[0])), float(np.nanpercentile(dd, 60)), float(b.mean())])
    return R, B, dict(L=L, N=N, dark=dark, top=top)
def runs(f, ws, tiles):
    """laser pieces of a front joined into stretches of wall: [s0, s1, depth, bottom, top line]"""
    P = []
    for (a, b, d), w in zip(f['s'], f['w']):
        w = ws[w]; v = tiles(w['t'])['w'].reshape(-1, 7)[w['i']]/40.; t1, t2 = float(v[4]), float(v[5]); a, b, t1, t2 = (a, b, t1, t2) if a < b else (b, a, t2, t1); P.append([a, b, d, w['y0'], [[a, t1], [b, t2]]])
    P.sort(key=lambda p: (p[3] > f['y0'] + 2.6, p[0])); out = []
    for p in P:
        r = next((r for r in out if abs(r[1] - p[0]) < .3 and abs(r[2] - p[2]) < .28 and (r[3] > f['y0'] + 2.6) == (p[3] > f['y0'] + 2.6)), None)
        if r: l0, l1 = r[1] - r[0], p[1] - p[0]; r[2] = (r[2]*l0 + p[2]*l1)/(l0 + l1); r[4] += p[4]; r[1] = p[1]; r[3] = min(r[3], p[3]) if r[3] < f['y0'] + 2.6 else min(r[3], p[3])
        else: out.append(p)
    return out
def warp(f, im, W):
    """where the picture ends upwards (sky) for each laser stretch: (height in the picture) of each stretch's eave"""
    a = cv2.resize(im['img'], None, fx=.25, fy=.25, interpolation=cv2.INTER_AREA).astype('f4')/160; g = GI*4; yT = f['y1'] + UP; L = a.mean(2); sky = (L > .62) & (a[..., 0] >= a[..., 2] - .01) & (cv2.blur(np.abs(cv2.Sobel(L, cv2.CV_32F, 0, 1)), (5, 5)) < .3); out = []
    for r in W:
        i, j = int(r[0]/g), max(int(r[1]/g), int(r[0]/g) + 1); ts = []
        for c in range(max(i, 0), min(j, a.shape[1])):
            t = np.interp(c*g, [p[0] for p in r[4]], [p[1] for p in r[4]]); k = np.nonzero(~sky[:, c])[0]; k = k[(k > (yT - t - 2.2)/g)]; 
            if len(k) > 3: ts.append(yT - k[3]*g + 3*g - t)
        d = float(np.median(ts)) if len(ts) > 4 else 0.; out.append(d if -1.3 < d < 1.6 and abs(d) > .1 else 0.)
    return out
def auto(f, R, B, W, aux):
    """parts kept only where picture and depth agree; everything else stays flat photograph"""
    g = f['y0'] + .1; up = lambda y: next((r for r in W if r[0] - .1 <= y[0] and y[1] <= r[1] + .1), None); O, S_ = [], []
    C = [r for r in R if r[2] > g + 2.6 and .5 < r[1] - r[0] < 5 and .55 < r[3] - r[2] < 3.6 and r[4] > .07 and up(r) and r[3] < min(t[1] for t in up(r)[4]) - .25 and r[2] > up(r)[3] + .1]
    LL, yT = aux['L'], f['y1'] + UP; px = lambda s0, s1, y0, y1: LL[max(0, int((yT - y1)/S)):max(1, int((yT - y0)/S)), max(0, int(s0/S)):max(1, int(s1/S))]
    def differs(r):                                                       # a hole must look unlike the wall on both sides of it, or have edges of its own
        a, h = px(*r[:4]), (r[3] - r[2])*.15; w = [px(r[0] - .5, r[0] - .1, r[2] + h, r[3] - h), px(r[1] + .1, r[1] + .5, r[2] + h, r[3] - h)]; w = [v for v in w if v.size > 4]
        return a.size > 8 and w and (np.median(a) < .82*np.median(np.concatenate([v.ravel() for v in w])) or a.std() > 1.8*max(v.std() for v in w) + .02)
    C = [r for r in C if differs(r)]
    C.sort(key=lambda r: -(r[1]-r[0])*(r[3]-r[2]))
    for r in C:
        if any(r[0] < o[1] + .12 and r[1] > o[0] - .12 and r[2] < o[3] + .12 and r[3] > o[2] - .12 for o in O): continue
        near = [q[4] for q in C if abs(q[2] - r[2]) < .4 and abs((q[1]-q[0]) - (r[1]-r[0])) < .4]; d = float(np.median(near)); w = r[1] - r[0]; d = np.clip(d, .16, .34) if d < .6 or w < 2.3 or w > 1.9*(r[3] - r[2]) + 2 else np.clip(d*1.15, .6, 1.7); O.append([*r[:4], float(d), 'win', 0, None, 0])
    for r in R:                                                           # ground floor
        w, h = r[1] - r[0], r[3] - r[2]
        if r[2] < g + 1. and h > 1.7 and w > .8 and r[3] < g + 5.2 and up(r) and r[5] > .4 and not any(r[0] < o[1] + .15 and r[1] > o[0] - .15 and r[2] < o[3] + .1 for o in O): O.append([r[0], r[1], f['y0'] - .1, r[3], .3 if w > 1.5 else .24, 'shop' if w > 1.5 else 'door', 0, None, 0])
    for s0, s1, y0, y1, d, k in B:
        w = s1 - s0; r = up((s0 + .15, s1 - .15)); 
        if w < 1.1 or not r or y0 < g + 2.6 or d > 1.7: continue
        ym = y0 + .12 + .3*max(0, y1 - y0 - .5); win = [o for o in O if o[5] == 'win' and o[1] > s0 and o[0] < s1 and -.45 < o[2] - ym < .55]
        if d > .34 and win and w > 1.2: S_.append(['balcony', s0, s1, ym - .11, ym + .11, float(np.clip(d*1.05, .45, 1.1)), 2 if w < 4 else 1])
        elif w > 3 and d < .8 and not any(o[0] < s1 and o[1] > s0 and o[2] < y1 and o[3] > y0 for o in O): S_.append(['ledge', s0, s1, ym - .13, ym + .13, float(np.clip(d, .12, .45))])
    out = []
    for p in sorted(S_, key=lambda p: -(p[2] - p[1])):
        if not any(q[1] < p[2] and q[2] > p[1] and abs(q[3] - p[3]) < .6 for q in out): out.append(p)
    return O, out
DOOR = [(.10, .045, .02), (.03, .07, .05), (.04, .06, .10), (.16, .08, .035), (.06, .06, .06)]
TINT = [(.03, .05, .04), (.02, .03, .06), (.03, .03, .03), (.30, .27, .21), (.16, .03, .03), (.05, .10, .09), (.22, .20, .17)]
def shops(f, fi, O, P, W):
    """a ground floor hidden behind terraces, cars and people: a plain wall with shopfronts in the rhythm of the house"""
    g = f['y0']; t = min([g + 3.05] + [o[2] - .75 for o in O if o[5] == 'win' and o[2] > g + 2.6]); O = [o for o in O if o[5] == 'win' and o[2] > g + 2.6]; P = [p for p in P if p[3] > t + .5]; r = np.random.RandomState(fi); low = [w for w in W if w[3] < g + 2.6]
    for w in low:
        a, L = w[0], w[1] - w[0]; n = int(L/4.3)
        if t < g + 2.2 or n < 1: continue
        for i in range(n):
            s0, s1 = a + L*i/n + .32, a + L*(i + 1)/n - .32
            if r.rand() < .28: O.append([s0 + .1, s0 + 1.2, g - .1, t - .25, .24, 'door', 0, DOOR[r.randint(len(DOOR))], 0]); s0 += 1.6
            O.append([s0, s1, g - .1, t, .28, 'shop', 0, None, 0]); P.append(['fascia', s0 - .08, s1 + .08, t + .03, t + .50, .09, TINT[r.randint(len(TINT))]])
    return O, P, [t + .62]
def spec(f, w2, sp, R, aux, cam):
    """a hand-read front: places in pixels of the 1600-wide preview, set to the nearest edges of the picture"""
    k = min(1, 1600/max(w2, aux['h2'])); q = GI/k; yT = f['y1'] + UP; L = cv2.GaussianBlur(aux['L'], (0, 0), .8); gx = np.abs(cv2.Sobel(L, cv2.CV_32F, 1, 0))/4; gy = np.abs(cv2.Sobel(L, cv2.CV_32F, 0, 1))/4; N = aux['N']; O, P = [], []; fit = sp.get('fit', .16); e = max(2, int(fit/S))
    def box(x0, x1, y0, y1, fx=True):
        c0, c1, r0, r1 = (int(round(v*q/S)) for v in (x0, x1, y0, y1)); h, w = r1 - r0, c1 - c0
        if fx: c0, c1, r0, r1 = side(gx, c0 - e, c0 + e + 1, r0 + h//4, r1 - h//5, 1) or c0, side(gx, c1 - e, c1 + e + 1, r0 + h//4, r1 - h//5, 1) or c1, side(gy, r0 - e, r0 + e + 1, c0 + w//5, c1 - w//5, 0) or r0, side(gy, r1 - e, r1 + e + 1, c0 + w//5, c1 - w//5, 0) or r1
        return c0*S, c1*S, yT - r1*S, yT - r0*S, float(np.median(-N[r0 + 2:r1 - 2, c0 + 2:c1 - 2])) if r1 - r0 > 6 and c1 - c0 > 6 else .2
    for g in sp.get('grid', []):
        xs, ys, o = g[0], g[1], (g[2] if len(g) > 2 else {}); b = np.array([[box(*x, *y, o.get('fx', True)) for x in xs] for y in ys])
        for i in range(len(ys)): b[i, :, 2] = np.median(b[i, :, 2]); b[i, :, 3] = np.median(b[i, :, 3])
        for j in range(len(xs)): b[:, j, 0] = np.median(b[:, j, 0]); b[:, j, 1] = np.median(b[:, j, 1])
        d = o.get('d') or float(np.clip(np.median(b[..., 4]), .16, .45)); skip = {tuple(s) for s in o.get('skip', [])}
        for i in range(len(ys)):
            for j in range(len(xs)):
                if (i, j) in skip: continue
                y0 = f['y0'] - .1 if o.get('floor') else b[i, j, 2]; O.append([b[i, j, 0], b[i, j, 1], y0, b[i, j, 3], d, o.get('kind', 'win'), o['arch']*(b[i, j, 1] - b[i, j, 0]) if o.get('arch') else 0, o.get('c'), o.get('rail', 0)])
                if o.get('sh'):                                            # open shutters folded back beside the window
                    w = o['sh']*q if o['sh'] > 3 else (b[i, j, 1] - b[i, j, 0])*o['sh']
                    P.append(['shutter', b[i, j, 0] - w - .02, b[i, j, 0] - .02, b[i, j, 2] - .03, b[i, j, 3] + .02, .055]); P.append(['shutter', b[i, j, 1] + .02, b[i, j, 1] + w + .02, b[i, j, 2] - .03, b[i, j, 3] + .02, .055])
    for p in sp.get('out', []):
        kind, x0, x1, y0, y1, d = p[:6]; yt = lambda y: ((yT - y*q) + cam[1]*d/(cam[0] - d))/(1 + d/(cam[0] - d)) if kind not in ('sign', 'shutter', 'pipe') and not sp.get('true') else yT - y*q       # seen from below, what juts out covers a higher place on the wall
        a, b = yt(y1), yt(y0); P.append([kind, x0*q, x1*q, a, b, d, *p[6:]])
    return O, P
def raster(f, dw, O, P, W, H, R=None):
    """depth at which each picture point lies, on a 4 cm grid"""
    M = np.tile(cv2.resize(dw[None], (W, 1), interpolation=cv2.INTER_NEAREST), (H, 1)); yT = f['y1'] + UP; r = lambda y: int(np.clip(round((yT - y)/S), 0, H)); c = lambda s: int(np.clip(round(s/S), 0, W)); 
    for a in R or []: M[(0 if a[3] > f['y0'] + 1 or a[4][0][1] > 12 else r(a[4][0][1])):r(a[3]), c(a[0]):c(a[1])] = a[2]
    base = M.copy()
    for o in O: M[r(o[3]):r(o[2]), c(o[0]):c(o[1])] -= o[4]
    for p in P:
        k, s0, s1, y0, y1, d = p[:6]
        if k in ('ledge', 'balcony', 'slab', 'stone', 'sign', 'shutter'): t = y1 + (1.0 if k == 'stone' else 0); M[r(t):r(y0), c(s0):c(s1)] = (base[r(t):r(y0), c(s0):c(s1)] if k != 'stone' else base[r(y0) + 2, c(s0):c(s1)][None]) + d
    return M
def show(fi, f, im, R, B, boxes=True):
    a = np.clip(im['img']*1.7, 0, 255).astype('u1'); a = np.ascontiguousarray(a); yT = f['y1'] + UP; X = lambda s: int(s/GI); Y = lambda v: int((yT - v)/GI)
    for s0, s1, y0, y1, d, k in R: cv2.rectangle(a, (X(s0), Y(y1)), (X(s1), Y(y0)), (0, 0, 255), 3); cv2.putText(a, f'{d*100:.0f}', (X(s0) + 4, Y(y1) + 40), 0, 1.1, (0, 255, 255), 2)
    for s0, s1, y0, y1, d, k in B: cv2.rectangle(a, (X(s0), Y(y1)), (X(s1), Y(y0)), (0, 200, 0), 3); cv2.putText(a, f'{d*100:.0f}', (X(s0) + 4, Y(y1) + 34), 0, 1.1, (0, 255, 0), 2)
    for (s0, s1, d), t in zip(f['s'], f['tops']): k = Y(t); cv2.line(a, (X(s0), k), (X(s1), k), (255, 0, 255), 3)
    k = min(1, 1600/max(a.shape[:2])); cv2.imwrite(f'{WD}/dbg/{fi}.jpg', cv2.resize(a, None, fx=k, fy=k, interpolation=cv2.INTER_AREA))
def front(a):
    fi, f, ws, sp, cam = a; z, im = np.load(f'{WD}/fr/{fi}.npz'), np.load(f'{WD}/im1/{fi}.npz'); R, B, aux = parts(fi, f, z, im); w2 = im['img'].shape[1]; aux['h2'] = im['img'].shape[0]; W = runs(f, ws, tiles) if not f.get('one') else [[0., f['L'], 0., f['y0'], [[0., 21.2], [f['L'], 21.2]]]]
    g_ = int((f['y1'] + UP - f['y0'] - 3.2)/GI*im['spr'].shape[0]/aux['h2']); mess = [float(im['spr'][g_:].mean()/255), float(im['spr'][int(im['spr'].shape[0]*.25):g_].mean()/255)]
    up = warp(f, im, W); f['L'] = w2*GI; O, P = auto(f, R, B, W, aux) if sp is None or 'grid' not in sp else spec(f, w2, sp, R, aux, cam)
    if sp and 'top' in sp: k = GI/min(1, 1600/max(w2, aux['h2'])); W = [[0., f['L'], 0., f['y0'], [[x*k, f['y1'] + UP - y*k] for x, y in sp['top']]]]; up = [0.]
    if sp and 'runs' in sp:
        k = GI/min(1, 1600/max(w2, aux['h2'])); Y = lambda y: f['y1'] + UP - y*k; W = [[a*k, b*k, d, f['y0'] if y is None else Y(y), [[u*k, Y(v)] for u, v in t]] for a, b, d, y, t in sp['runs']]; up = [0.]*len(W)
    H = aux['L'].shape[0]; M = raster(f, im['dw'], O, P, aux['L'].shape[1], H, W if sp and 'runs' in sp else None); np.save(f'{WD}/mod/{fi}.npy', M.astype('f2')); see = float((im['see'][int(UP/GI/2):] > 128).mean())
    def J(v): return v.tolist() if isinstance(v, np.ndarray) else [J(x) for x in v] if isinstance(v, (list, tuple)) else round(float(v), 3) if isinstance(v, (float, np.floating)) else v
    k = min(1, 1600/max(w2, aux['h2'])); yt_ = lambda y: f['y1'] + UP - y*GI/k; clean = [yt_(y) for y in sp['clean']] if sp and 'clean' in sp else None
    if not (sp and 'grid' in sp) and mess[0] > .27 and mess[0] > 1.6*mess[1] and f['L'] > 5: O, P, clean = shops(f, fi, O, P, W)
    json.dump(J([O, P, W, up, see, mess, clean]), open(f'{WD}/mod/{fi}.json', 'w')); show(fi, f, im, [[*o[:4], o[4], 0] for o in O], [[p[1], p[2], p[3], p[4], p[5], 0] for p in P], sp is None); return fi, len(O), len(P), [round(u, 2) for u in up], round(see, 2), np.round(mess, 2)
_T = {}
def tiles(t):
    if t not in _T: from facades import read; _T[t] = read(f'{TD}/{t}.bin')[1]
    return _T[t]
def load(ids):
    ws, fr = json.load(open(WD + '/fronts.json')); J = []; cams = [c for c in json.load(open(WD + '/cal3.json')) if c['nray'] > 40]
    for fi, f in enumerate(fr):
        if (ids and fi not in ids) or not os.path.exists(f'{WD}/im1/{fi}.npz') or not os.path.exists(f'{WD}/fr/{fi}.npz'): continue
        f['s'] = [tuple(s) for s in f['s']]; f['tops'] = [ws[w]['y1'] for w in f['w']]; f['los'] = [ws[w]['y0'] for w in f['w']]; c = np.array([[c['x'], c['z'], c['h']] for c in cams]); e = (c[:, :2] - f['o']) @ f['n']; t = (c[:, :2] - f['o']) @ f['u']; k = (e > 3) & (t > -15) & (t < f['L'] + 15) & (e < 60); J.append((fi, f, ws, SPEC.get(fi), (float(np.median(e[k])), float(np.median(c[k, 2]))) if k.any() else (25., 3.)))
    return J
if __name__ == '__main__':
    for d in ('mod', 'dbg'): os.makedirs(f'{WD}/{d}', exist_ok=True)
    J = load([int(a) for a in sys.argv[3:]])
    with Pool(min(7, len(J))) as P: r = P.map(front, J, 1)
    print(*r[:40], sep='\n')

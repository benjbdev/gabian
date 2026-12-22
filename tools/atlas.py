"""Packs the straight images and models of the fronts for the client: one picture a front, a small page with all of them for the distance, and fronts.json.
Usage: python atlas.py <work_dir> <tiles_dir> <out_dir> [front ids to renew...]"""
import warnings; warnings.filterwarnings('ignore')
import sys, os, json, glob, numpy as np, cv2
from PIL import Image
from multiprocessing import Pool
from scipy import ndimage as ndi
WD, TD, OD = sys.argv[1:4]; GI, UP, S = .02, 3., 4096; lin = lambda a: a**2.2
def load(fi):
    z = np.load(f'{WD}/im2/{fi}.npz'); return lin(z['img'].astype('f4')/160), z['see']
def shifts(f, W, up, e, h, w):
    """the picture moved so that its eaves and corners fall on the laser's: maps from wanted to given pixels"""
    yT = f['y1'] + UP; L = w*GI; u, y = np.meshgrid((np.arange(w) + .5)*GI, yT - (np.arange(h) + .5)*GI); du = e[0]*(1 - u/L) + e[1]*u/L; dy = np.zeros_like(u); done = np.zeros(w, bool)
    for r, k in sorted(zip(W, up), key=lambda t: -t[0][4][0][1]):
        i, j = max(0, int(r[0]/GI)), min(w, int(r[1]/GI) + 1); i = i if not done[i:i+1].any() else i; t = np.interp(u[0, i:j], [p[0] for p in r[4]], [p[1] for p in r[4]]); dy[:, i:j] = k*np.clip((y[:, i:j] - (t - 3.2))/3.2, 0, 1)
    return du, dy
def one(a):
    fi, f, e, g = a; im, see = load(fi); O, P, W, up, sc, spr, clean = json.load(open(f'{WD}/mod/{fi}.json')); h, w = im.shape[:2]; yT = f['y1'] + UP; f['L'] = w*GI; from model_edge import edge; up = edge(f, im, W, GI, UP) if not f.get('one') else up
    # hidden spots: the straight picture of the first pass, brought to the same light; what neither saw is filled from around
    z = np.load(f'{WD}/im1/{fi}.npz'); i1, s1 = lin(z['img'].astype('f4')/160), cv2.resize(z['see'], (w, h)); i1 = i1[:h, :w] if i1.shape[:2] == (h, w) else cv2.resize(i1, (w, h)); a2 = np.clip((cv2.resize(see, (w, h)).astype('f4') - 8)/30, 0, 1); ok = (a2 > .9) & (s1 > 120)
    B = lambda x: cv2.resize(cv2.GaussianBlur(cv2.resize(x, None, fx=.125, fy=.125, interpolation=cv2.INTER_AREA), (0, 0), 12), (w, h), interpolation=cv2.INTER_LINEAR); m = ok.astype('f4'); den = B(m) + 1e-3; lum = lambda x: x.mean(2)*m
    k = np.clip((B(lum(im)) + 1e-4)/(B(lum(i1)) + 1e-4), .75, 1.35); k = np.where(den > .03, k, 1.)[..., None]; a2 = cv2.GaussianBlur(cv2.erode(a2, np.ones((5, 5))), (0, 0), 2.5)[..., None]; im = im*a2 + i1*k*(1 - a2)
    hole = (im.max(2) < .0015).astype('u1'); hole[:int((UP + .4)/GI)] = 0
    if hole.any(): k = cv2.resize(im, None, fx=.25, fy=.25, interpolation=cv2.INTER_AREA); m = cv2.resize(hole, (k.shape[1], k.shape[0]), interpolation=cv2.INTER_NEAREST); q = cv2.inpaint(np.clip(k**(1/2.2)*160, 0, 255).astype('u1'), cv2.dilate(m, np.ones((3, 3), 'u1')), 4, cv2.INPAINT_NS); q = lin(cv2.resize(q, (w, h), interpolation=cv2.INTER_CUBIC).astype('f4')/160); a_ = cv2.GaussianBlur(hole.astype('f4'), (0, 0), 3)[..., None]; im = im*(1 - a_) + q*a_
    if clean and len(clean) == 1:                                           # terraces and people in front: plain wall of the house's own colour
        a = min(h - 2, int((yT - clean[0])/GI)); 
        for r in W: i, j = max(0, int(r[0]/GI)), int(r[1]/GI) + 1; q = im[max(0, a - 350):a, i:j].reshape(-1, 3)[::7]; c = np.percentile(q, 62, 0) if len(q) else np.array([.2]*3); im[a:, i:j] = c*(1 - .10*np.linspace(0, 1, h - a)[:, None, None])
    elif clean:                                                              # the arcade's piers behind the terraces: their own stone from the floor above
        a, b, c = (int((yT - y)/GI) for y in clean); n = c - b; r = np.arange(a, h); t = (r - a) % (2*n); im[a:] = im[b + np.where(t < n, t, 2*n - 1 - t)]
    # sky: what is bright, bluish and hangs together from the upper edge gives way to the edge of the roof below it
    k = cv2.resize(im, (w//4, h//4), interpolation=cv2.INTER_AREA); L = k.mean(2); m0 = (L > .55*np.median(L[:max(4, int(1.2/GI/4))])) & (k[..., 0] > k[..., 2]*.97); b0 = np.median(L[:max(4, int(1.2/GI/4))]); m = (L > .5*b0) & (k[..., 0] > k[..., 2]*.985) & (cv2.blur(np.abs(cv2.Laplacian(L, cv2.CV_32F)), (3, 3)) < .06*b0); lab, _ = ndi.label(m); m = np.isin(lab, [v for v in np.unique(lab[:6]) if v]) if b0 > .12 else np.zeros_like(m); m = cv2.dilate(m.astype('u1'), np.ones((9, 5), 'u1')) > 0
    q = m0 & ~m; q[int((UP + 4.5)/GI/4):] = False; q[:int((UP - 1.)/GI/4)] = False; q = cv2.dilate(cv2.morphologyEx(q.astype('u1'), cv2.MORPH_OPEN, np.ones((3, 3), 'u1')), np.ones((9, 9), 'u1')) > 0          # patches of sky seen under the roof's overhang: what lies next to them
    if b0 > .12 and q.any() and not q.all(): j = ndi.distance_transform_edt(q | m, return_distances=False, return_indices=True); k2 = k[j[0], j[1]]; t = cv2.GaussianBlur(cv2.resize(q.astype('f4'), (w, h)), (0, 0), 2)[..., None]; im = im*(1 - t) + cv2.resize(cv2.GaussianBlur(k2, (0, 0), 2), (w, h))*t
    m[int((UP + 3.5)/GI/4):] = False; m = cv2.resize(m.astype('u1'), (w, h), interpolation=cv2.INTER_NEAREST) > 0; r = np.where(m.any(0), h - 1 - np.argmax(m[::-1], 0), -1); r = ndi.maximum_filter1d(r, 9); y_, x_ = np.mgrid[0:h, 0:w]; src = r + 3 + (r - y_) % 14; im = np.where((y_ <= r)[..., None], im[np.clip(src, 0, h - 1), x_], im)
    n = int(.55/GI); 
    if w > 6*n:                                                             # sky or a neighbour seen past the corner: the wall just inside, mirrored
        for flip in (0, 1):
            v = im[:, ::-1] if flip else im; a, b = v[:, :n].mean(2), cv2.blur(np.median(v[:, n:3*n].mean(2), 1)[:, None], (1, 41)); bad = a > 1.7*b; bad = np.maximum.accumulate(bad[:, ::-1], 1)[:, ::-1]; t = cv2.GaussianBlur(cv2.dilate(bad.astype('f4'), np.ones((9, 7))), (0, 0), 1.5)[..., None]; v[:, :n] = v[:, :n]*(1 - t) + v[:, n:2*n][:, ::-1]*t
    if any(up) or any(e): du, dy = shifts(f, W, up, e, h, w); mx, my = np.meshgrid(np.arange(w, dtype='f4'), np.arange(h, dtype='f4')); im = cv2.remap(im, (mx + du/GI).astype('f4'), (my - dy/GI).astype('f4'), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    L = w*GI; uu = lambda s: s - (e[0]*(1 - s/L) + e[1]*s/L)
    def yy(y, s):
        r = max([k for k in range(len(W)) if W[k][0] - .2 <= s <= W[k][1] + .2] or [0], key=lambda k: W[k][4][0][1]); t = np.interp(s, [p[0] for p in W[r][4]], [p[1] for p in W[r][4]]); z = y
        for _ in range(12): z = y - up[r]*np.clip((z - (t - 3.2))/3.2, 0, 1)
        return float(z)
    O = [[uu(o[0]), uu(o[1]), yy(o[2], (o[0]+o[1])/2), yy(o[3], (o[0]+o[1])/2), *o[4:]] for o in O]; P = [[p[0], uu(p[1]), uu(p[2]), yy(p[3], (p[1]+p[2])/2), yy(p[4], (p[1]+p[2])/2), *p[5:]] for p in P]
    # colour: photo level towards pale stone, highlights rolled off, a touch of sharpness
    im = np.clip(im, 0, 4)*np.array(g, 'f4'); im = np.where(im > .6, .6 + .35*np.tanh((im - .6)/.35), im); s = np.clip(im, 0, 1)**(1/2.2); b = cv2.GaussianBlur(s, (0, 0), 1.1); s = np.clip(s + (s - b)*.7, 0, 1)
    top = max(p[1] for r in W for p in r[4]) + .35; r0 = max(0, int((yT - top)/GI)); s = s[r0:]; yt = yT - r0*GI
    for r in W: 
        i, j = max(0, int(r[0]/GI)), max(int(r[0]/GI) + 4, int(r[1]/GI)); k = int((yt - min(p[1] for p in r[4]))/GI); c = np.median(s[max(k, 0) + 14:k + 34, i:j].reshape(-1, 3), 0) if j > i + 2 and k + 34 < len(s) else np.array([.6, .65, .68]); c = lin(c)[::-1]; c = c*min(1, .34/max(c.mean(), .01)); r.append([float(v) for v in c])
    k = min(1, 4096/max(s.shape[:2])); s = cv2.resize(s, (int(s.shape[1]*k)//4*4, int(s.shape[0]*k)//4*4), interpolation=cv2.INTER_AREA); Image.fromarray((s[..., ::-1]*255 + .5).astype('u1')).save(f'{OD}/{fi}.webp', quality=80, method=5)
    return dict(id=fi, o=f['o'], u=f['u'], n=f['n'], L=L, y0=yt - (h - r0)*GI, yt=yt, w=s.shape[1], h=s.shape[0], runs=[dict(s0=r[0], s1=r[1], d=r[2], y0=r[3], top=r[4], ec=r[5], **(dict(eave=.55) if f.get('one') and r[4][0][1] > 12 else {})) for r in W], one=f.get('one', 0), open=O, out=P), cv2.resize(s, (max(8, round(L*12)), max(8, round((h - r0)*GI*12))), interpolation=cv2.INTER_AREA)
def level(fi):
    im, _ = load(fi); h = len(im); v = im[int(UP/GI) + 20:int(h*.72)].reshape(-1, 3)[::17]; return np.percentile(v, 66, 0) if len(v) > 50 else np.array([.3, .3, .3])
def corner(fr, off, fi, end):
    """how far along the front its true corner lies from the laser outline's: told by the front round the corner"""
    f = fr[fi]; p = np.array(f['o']) + np.array(f['u'])*(f['L'] if end else 0)
    for k, g in enumerate(fr):
        if k == fi or abs(np.dot(f['u'], g['n'])) < .8 or not off[k]: continue
        a = np.array(g['o']); b = a + np.array(g['u'])*g['L']
        if min(np.hypot(*(a - p)), np.hypot(*(b - p))) < .6: e = off[k]/np.dot(f['u'], g['n']); return float(np.clip(e, -.8, .8))
    return 0.
def rnd(v): return [rnd(x) for x in v] if isinstance(v, (list, tuple)) else {k: rnd(x) for k, x in v.items()} if isinstance(v, dict) else round(float(v), 3) if isinstance(v, float) else v
if __name__ == '__main__':
    os.makedirs(OD, exist_ok=True); from spec import QUAY, SIDE; ws, fr = json.load(open(WD + '/fronts.json')); off = json.load(open(WD + '/offset.json')); ids = sorted(int(os.path.basename(p)[:-4]) for p in glob.glob(WD + '/im2/*.npz')); used = []
    for k in list(range(len(fr))): off[k] = off[k] or 0
    gone = {i for f in fr if f.get('one') for i in f['w']}
    for fi in ids:
        m = json.load(open(f'{WD}/mod/{fi}.json'))
        if m[4] < .3 or fi not in QUAY | SIDE or (not fr[fi].get('one') and gone & set(fr[fi]['w'])): continue
        used.append(fi)
    with Pool(6) as P: q = np.array(P.map(level, used, 2))
    ref = np.median(q[[i in QUAY for i in used]], 0); wb = (np.array([.84, 1., 1.12])/(ref/ref[1]))**.6; G = [(wb*np.clip((.42/ref.mean())**.55*(.42/max(v.mean(), .02))**.45, .4, 9)).tolist() for v in q]; print('level', ref.round(3), 'wb', wb.round(2)); 
    e = [(corner(fr, off, i, 0), corner(fr, off, i, 1)) if not fr[i].get('one') else (0, 0) for i in used]; print('corners moved', sum(any(abs(x) > .1 for x in a) for a in e))
    with Pool(6) as P: R = P.map(one, [(i, fr[i], a, g) for i, a, g in zip(used, e, G)], 1)
    R.sort(key=lambda r: -r[1].shape[0]); pages, x, y, H = [np.zeros((S, S, 3), 'f4')], 0, 0, 0
    for f, s in R:
        h, w = s.shape[:2]
        if x + w + 8 > S: x, y, H = 0, y + H, 0
        if y + h + 8 > S: pages.append(np.zeros((S, S, 3), 'f4')); x, y, H = 0, 0, 0
        pages[-1][y:y+h+8, x:x+w+8] = cv2.copyMakeBorder(s, 4, 4, 4, 4, cv2.BORDER_REPLICATE); f['low'] = [len(pages) - 1, x + 4, y + 4, w, h]; x += w + 8; H = max(H, h + 8)
    pages[-1] = pages[-1][:min(S, (y + H + 255)//256*256)]
    for i, p in enumerate(pages): Image.fromarray((p[..., ::-1]*255 + .5).astype('u1')).save(f'{OD}/low{i}.webp', quality=78, method=5)
    # walls these fronts stand for, and the short returns between their stretches
    from facades import read
    cover = {}; put = lambda t, i: cover.setdefault(t, set()).add(int(i)); T = {t: read(f'{TD}/{t}.bin')[1]['w'].reshape(-1, 7)/40. for t in {ws[i]['t'] for fi in used for i in fr[fi]['w']}}
    A = [(t, i, -5120 + int(t.split('_')[0])*512, 6144 - (int(t.split('_')[1]) + 1)*512, r) for t, w in T.items() for i, r in enumerate(w)]; Pq = np.array([[r[0] + x, r[1] + z, r[2] + x, r[3] + z, max(r[4], r[5])] for _, _, x, z, r in A]); mid = (Pq[:, :2] + Pq[:, 2:4])/2; dq = Pq[:, 2:4] - Pq[:, :2]; LL = np.hypot(*dq.T) + 1e-6; W_ = {f['id']: f['runs'] for f, _ in R}
    for fi in used:
        f = fr[fi]
        for i in f['w']: put(ws[i]['t'], ws[i]['i'])
        d = (mid - f['o']) @ f['n']; s = (mid - f['o']) @ f['u']; par = np.abs(dq @ f['u'])/LL; ds = [r['d'] for r in W_[fi]]; o1 = bool(f.get('one')); lo, hi = (-1.35, 1.9) if o1 else (min(ds) - .05, max(ds) + .05)
        for i in np.nonzero((LL < 2.1) & (d > lo - .3) & (d < hi + .3) & (s > (-1.1 if o1 else .05)) & (s < f['L'] + (1.1 if o1 else -.05)))[0]:
            if o1 or (par[i] < .75 and hi - lo > .15 and lo < d[i] < hi) or (par[i] > .9 and any(r['s0'] - .1 < s[i] < r['s1'] + .1 and abs(r['d'] - d[i]) < .3 and Pq[i, 4] < np.interp(s[i], [t[0] for t in r['top']], [t[1] for t in r['top']]) + .5 for r in W_[fi])): put(A[i][0], A[i][1])
    F = [f for f, _ in R]; json.dump(rnd(dict(size=S, pageH=[p.shape[0] for p in pages], low=len(pages), cover={k: sorted(v) for k, v in cover.items()}, fronts=F)), open(OD + '/fronts.json', 'w'), separators=(',', ':'))
    b = sum(os.path.getsize(p) for p in glob.glob(OD + '/*')); print(len(F), 'fronts', len(pages), 'pages', round(sum(f['w']*f['h'] for f in F)/1e6), 'Mpx', round(b/1e6, 1), 'MB', os.path.getsize(OD + '/fronts.json')//1024, 'KB json')

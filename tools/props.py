"""Materials of the street furniture: 512 px squares in a column, from CC0 scans and models (Poly Haven) and some woven, veined or printed here.
Usage: python props.py <scans> <models> <out dir> [preview]   writes prop_a.webp (colour) and prop_n.jpg (normal x, y; roughness, or the cut-out of the leaves), bag.bin (a rubbish bag)
0 paint 1 zinc 2 oak 3 deck 4 rattan 5 marble 6 canvas 7 gingham 8 bag 9 shrub 10 broad leaves 11 flowers 12 plastic 13 cast iron 14 ice and fish 15 earth"""
import sys, os, json, numpy as np, cv2
SRC, MOD, OUT = sys.argv[1:4]; N = 512; rng = np.random.RandomState(11); sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); np.seterr(all='ignore')
def rd(k, m, n=N): return cv2.resize(cv2.imread(f'{SRC}/{k}_{m}.jpg'), (n, n), interpolation=cv2.INTER_AREA).astype('f4')[..., ::-1]/255
lin = lambda s: np.where(s <= .04045, s/12.92, ((s + .055)/1.055)**2.4); srgb = lambda l: np.where(l <= .0031308, l*12.92, 1.055*np.maximum(l, 1e-6)**(1/2.4) - .055)
def blur(a, s): p = min(N//2, int(4*s) + 1); return cv2.GaussianBlur(np.pad(a, [(p, p), (p, p)] + [(0, 0)]*(a.ndim - 2), 'wrap'), (0, 0), s)[p:-p, p:-p]
flat = lambda a, s: a/np.maximum(blur(a, s), 1e-4); sm = lambda a, b, x: (lambda t: t*t*(3 - 2*t))(np.clip((x - a)/(b - a), 0, 1)); T = lambda *c: np.array(c, 'f4')
def nrm(k, s=1.): return (rd(k, 'nor_gl')[..., :2]*2 - 1)*s                            # x right, y up
def fromh(h, s): return np.stack([(np.roll(h, 1, 1) - np.roll(h, -1, 1)), (np.roll(h, -1, 0) - np.roll(h, 1, 0))], -1)*s
def noise(cx, oct=4, cy=None):
    o = np.zeros((N, N), 'f4'); w = 1; cy = cy or cx
    for k in range(oct):
        a, b = min(cy << k, N), min(cx << k, N); g = np.pad(rng.rand(a, b).astype('f4'), 3, 'wrap'); z = cv2.resize(g, None, fx=N/b, fy=N/a, interpolation=cv2.INTER_CUBIC); p, q = round(3*N/a), round(3*N/b); o += w*z[p:p+N, q:q+N]; w *= .55
    return (o - o.mean())/o.std()
L = []
def put(a, n, r): a = a if a.ndim == 3 else np.dstack([a]*3); L.append((np.clip(srgb(np.clip(a, 0, 1)), 0, 1), np.clip(np.dstack([n*.5 + .5, r if np.ndim(r) == 2 else np.full((N, N), r, 'f4')]), 0, 1)))
lum = lambda k, s: flat(lin(rd(k, 'Diffuse')).mean(-1), s); yy, xx = np.mgrid[0:N, 0:N].astype('f4')/N
w = lum('concrete_floor_worn_001', 30); d = .10*np.clip(sm(.9, 2.2, noise(5, 4)), 0, 1); put(np.clip(.88*w**.8*(1 - d), 0, 1), nrm('concrete_floor_worn_001', .5) + fromh(noise(120, 2), .012), .42 + .16*np.clip(noise(6, 4)*.3 + .5, 0, 1))
z = noise(14, 3); put((.55 + .05*np.sign(z)*np.minimum(np.abs(z), 1) + .03*noise(100, 2))[..., None]*T(.97, 1, 1.02), fromh(noise(60, 2), .02), .38 + .06*noise(12, 3))
a = lin(rd('oak_veneer_01', 'Diffuse')); a = a/a.mean((0, 1))*T(.36, .23, .125); put(a, nrm('oak_veneer_01', 1.3), .55)
a = lin(rd('synthetic_wood', 'Diffuse')); a = (a/a.mean((0, 1))).mean(-1, keepdims=True)*T(.19, .145, .108); put(a*(1 + .12*noise(4, 4)[..., None]), nrm('synthetic_wood', 1.), .75)
# rattan: flat strands over and under, a fleck of the second colour (kept in red: 0 light strand, 1 coloured one)
K = 32; u, v = xx*K, yy*K; iu, iv = np.floor(u).astype(int), np.floor(v).astype(int); fu, fv = u - iu - .5, v - iv - .5; over = (iu + iv) % 2 == 0; h = np.where(over, np.sqrt(np.maximum(0, 1 - (fv*2.05)**2))*(1 - .5*(fu*2)**2), np.sqrt(np.maximum(0, 1 - (fu*2.05)**2))*(1 - .5*(fv*2)**2)); ink = np.where(over, (iv % 4 == 1) & (iu % 4 < 2) | (iv % 4 == 3) & (iu % 4 > 1), False); g = (.35 + .75*h)*(1 + .10*noise(64, 2)); put(np.dstack([g, g*(1 - ink), g*(1 - ink)]), fromh(blur(h.astype('f4'), .8), .9), .55 - .1*h)
wx = xx*6.283 + .55*noise(3, 4); ve = np.exp(-np.abs(np.sin(wx*1.5 + yy*6.283 + .9*noise(3, 5)))*9); ve2 = np.exp(-np.abs(np.sin(wx*3 - yy*12.566 + 1.3*noise(4, 5)))*16); put((.80*(1 - .30*ve - .12*ve2)*(1 + .025*noise(5, 4)))[..., None]*T(1., .985, .955), np.zeros((N, N, 2), 'f4'), .22)
put(.92*np.clip(lum('rough_linen', 40), .6, 1.35)*(1 - .05*np.clip(noise(4, 4), -1, 2)), nrm('rough_linen', .8), .92)
g = lin(rd('gingham_check', 'Diffuse')).mean(-1); g = (g - g.min())/(np.percentile(g, 97) - g.min()); put(np.clip(g, 0, 1), nrm('gingham_check', .8), .92)
from gltf import load
def tex(p): return cv2.resize(cv2.imread(p), (N, N), interpolation=cv2.INTER_AREA).astype('f4')[..., ::-1]/255
bag = load(f'{MOD}/trashbag')[0]; arm = tex(bag['arm']); put(lin(tex(bag['diff']))*.9, tex(bag['nor'])[..., :2]*2 - 1, np.clip(arm[..., 1]*.8, .12, 1))
def sprite(parts, x0, x1, y0, tint=None, n=3000000, seed=1, k=1., petal=None):       # the plant seen from the front, x0..x1 wide and as tall
    M = 2*N; z = np.full(M*M, -1e9); C = np.zeros((M*M, 3), 'f4'); Q = np.zeros((M*M, 3), 'f4'); r = np.random.RandomState(seed); S = (x1 - x0)
    for p in parts:
        t = p['P'][p['I']]; A = np.linalg.norm(np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]), axis=1); c = np.cumsum(A); i = np.searchsorted(c, r.rand(n)*c[-1]).clip(0, len(A) - 1); a, b = r.rand(2, n); f = a + b > 1; a[f], b[f] = 1 - a[f], 1 - b[f]; w = np.stack([1 - a - b, a, b], 1)[..., None]
        P = (t[i]*w).sum(1); U = (p['U'][p['I']][i]*w).sum(1); Nn = (p['N'][p['I']][i]*w).sum(1); im = cv2.imread(p['diff'], cv2.IMREAD_UNCHANGED)[..., 2::-1].astype('f4')/255; hh, ww = im.shape[:2]; c3 = lin(im[(U[:, 1] % 1*hh).astype(int).clip(0, hh - 1), (U[:, 0] % 1*ww).astype(int).clip(0, ww - 1)])
        if petal: y = (c3[:, 0] > .8*c3[:, 1]) & (c3[:, 2] < .5*c3[:, 1]); c3[y] *= T(.30, .75, .8); y = (c3[:, 0] > 1.4*c3[:, 1]) & (c3[:, 2] > 1.1*c3[:, 1]); c3[y] *= T(*petal)
        if p.get('cut') is not None: ok = c3.max(1) > p['cut']; P, c3, Nn = P[ok], c3[ok], Nn[ok]
        px, py = ((P[:, 0] - x0)/S*M).astype(int), ((1 - (P[:, 1] - y0)/S)*M).astype(int); ok = (px >= 0) & (px < M) & (py >= 0) & (py < M); idx = (py*M + px)[ok]; d = P[ok, 2]; o = np.argsort(d); idx, d = idx[o], d[o]; hit = d >= z[idx]; o = o[hit]; idx = idx[hit]; d = d[hit]; z[idx] = d; C[idx] = c3[ok][o]; nn = Nn[ok][o]; nn = nn*np.sign(nn[:, 2:] + 1e-6); Q[idx] = nn
    al = (z > -1e8).reshape(M, M).astype('f4'); dep = z.reshape(M, M); C = C.reshape(M, M, 3); Q = Q.reshape(M, M, 3); near = np.where(al > 0, dep, np.nan); lo, hi = np.nanpercentile(near, 3), np.nanpercentile(near, 97); C = C*(.45 + .65*sm(lo, hi, np.where(al > 0, dep, lo)))[..., None]
    if tint is not None: y = C.mean(-1, keepdims=True); C = (y + (C - y)*k)*tint
    s = al.copy(); c = C*al[..., None]; q = Q*al[..., None]
    for sg in (2, 6, 20, 60): b = cv2.GaussianBlur(s, (0, 0), sg)[..., None]; e = (al < .5)[..., None]; m = (b > 1e-3) & e & (np.abs(c).sum(-1, keepdims=True) == 0); c = np.where(m, cv2.GaussianBlur(C*al[..., None], (0, 0), sg)/np.maximum(b, 1e-4), c); q = np.where(m, cv2.GaussianBlur(Q*al[..., None], (0, 0), sg)/np.maximum(b, 1e-4), q)
    R = lambda a: cv2.resize(a, (N, N), interpolation=cv2.INTER_AREA); L.append((np.clip(srgb(np.clip(R(c), 0, 1)), 0, 1), np.clip(np.dstack([R(q)[..., :2]*.5 + .5, R(al)]), 0, 1)))
S = [p for p in load(f'{MOD}/searsia_lucida') if p['name'].endswith('c_LOD0')]; sprite(S, -2.05, -1.05, .72, T(1.25, 1.3, 1.1), k=1.1)
q = [p for p in load(f'{MOD}/potted_plant_01') if 'leaves' in p['mat']]; sprite(q, -.36, .28, .66, T(1.1, 1.1, 1.), k=1.)
P6 = load(f'{MOD}/periwinkle_plant'); G = load(f'{MOD}/flower_gazania'); parts = []
for j in range(9): p = dict(P6[[0, 2, 3, 5][j % 4]]); c = (p['P'].min(0) + p['P'].max(0))/2; sc = .85 + .3*rng.rand(); p['P'] = (p['P'] - [c[0], 0, c[2]])*sc + [(j - 4)*.055, -.02 + .05*rng.rand(), .02*rng.randn()]; parts.append(p)
sprite(parts, -.27, .27, 0., T(1.15, 1.15, 1.05), n=1200000, k=1.2, petal=(1.5, .9, .8))
put((.80*(1 + .05*noise(8, 4)) - .12*sm(1.2, 2.2, noise(20, 3)))[..., None]*T(1, 1, 1), fromh(noise(150, 2), .06), .58 + .06*noise(10, 3))
r = lum('rust_coarse_01', 60)[..., None]; rm = sm(.6, 1.9, noise(5, 5))[..., None]; put((T(.075, .072, .070)*(1 + .15*noise(80, 2)[..., None]))*(1 - rm*.4) + lin(rd('rust_coarse_01', 'Diffuse'))*.40*rm*.4, nrm('rust_coarse_01', .7), .55 + .25*rm[..., 0])
# crushed ice with rows of fish
ice = .72 + .10*noise(60, 3); a = ice[..., None]*T(.93, .98, 1.02); ih = noise(60, 3)*.05; ro = np.full((N, N), .30, 'f4')
for row in range(4):
    for k in range(5):
        cx, cy = (k + .5 + .15*rng.randn()*.5 + .25*(row % 2))/5 % 1, (row + .5 + .04*rng.randn())/4; an = 1.35 + .12*rng.randn(); X = (xx - cx + .5) % 1 - .5; Y = (yy - cy + .5) % 1 - .5; s = X*np.cos(an) + Y*np.sin(an); t = -X*np.sin(an) + Y*np.cos(an); s = s/.125; pr = np.where(s < .72, .036*np.sqrt(np.maximum(0, 1 - ((s + .12)/.92)**2))**1.1, .010 + (s - .72)*.075); body = (np.abs(t) < pr) & (s > -1.03) & (s < 1.05); e = np.clip(np.abs(t)/np.maximum(pr, 1e-4), 0, 1); back = sm(-.2, .75, -t/np.maximum(pr, 1e-4)); kind = row % 4
        c0, c1 = [(T(.72, .74, .74), T(.10, .14, .17)), (T(.80, .52, .44), T(.55, .16, .11)), (T(.75, .75, .70), T(.20, .21, .18)), (T(.70, .73, .75), T(.07, .12, .19))][kind]; sc = 1 + .16*np.sin(s*95)*np.sin(t*900); col = (c0*(1 - back[..., None]) + c1*back[..., None])*sc[..., None]*(1 - .35*e**4)[..., None]; col = np.where((np.hypot(s + .82, (t + .004)/.14) < .055)[..., None], T(.02, .02, .02), col); col = np.where(((np.abs(s + .62) < .018) & (e < .8))[..., None], col*.55, col); a = np.where(body[..., None], col, a*np.where((np.abs(t + .012) < pr + .006) & (s > -1) & (s < 1.05), .72, 1.)[..., None]); ih = np.where(body, np.sqrt(1 - e**2)*1.4, ih); ro = np.where(body, .22, ro)
put(a, fromh(blur(ih.astype('f4'), 1.), .55), ro)
a = lin(rd('park_dirt', 'Diffuse')); put(a/a.mean((0, 1))*T(.085, .060, .040), nrm('park_dirt', 1.), .95)
A = np.vstack([l[0] for l in L]); B = np.vstack([l[1] for l in L]); cv2.imwrite(OUT + '/prop_a.webp', (A[..., ::-1]*255 + .5).astype('u1'), [cv2.IMWRITE_WEBP_QUALITY, 88]); cv2.imwrite(OUT + '/prop_n.jpg', (B[..., ::-1]*255 + .5).astype('u1'), [cv2.IMWRITE_JPEG_QUALITY, 88, cv2.IMWRITE_JPEG_SAMPLING_FACTOR, cv2.IMWRITE_JPEG_SAMPLING_FACTOR_444])
# the bag, at two levels of detail: position, normal, uv
import fast_simplification as fs
P, I = bag['P'].astype('f4'), bag['I'].astype('i4'); out = {}
from scipy.spatial import cKDTree; tr = cKDTree(P)
for k, n in (('hi', 1500), ('lo', 180)):
    p, i = fs.simplify(P, I, target_reduction=1 - n/len(I)); j = tr.query(p)[1]; out[k] = [np.round(x, 4).ravel().tolist() for x in (p, bag['N'][j], bag['U'][j])] + [i.ravel().tolist()]; print(k, len(i))
json.dump(out, open(OUT + '/bag.json', 'w'), separators=(',', ':'))
if len(sys.argv) > 4: cv2.imwrite(sys.argv[4], np.vstack([np.hstack([(np.where(k in (9, 10, 11) and np.ones(1) > 0, l[0]*l[1][..., 2:] + .5*(1 - l[1][..., 2:]), l[0])[..., ::-1]*255).astype('u1')[::1, ::1] for k, l in list(enumerate(L))[i:i+4]]) for i in (0, 4, 8, 12)]))

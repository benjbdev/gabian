"""The ground's materials: photo-scanned CC0 surfaces (Poly Haven) regraded and laid out as in the street photos of the port.
Usage: python paving.py <folder of scans> <out dir>   writes pave_a.webp (colour) and pave_n.jpg (normal x, normal z, roughness): a column of 1024 px squares.
0 fan of setts 2.5 m | 1 rows of setts 2 m | 2 quay slabs 2.4 m | 3 asphalt 3 m | 4 pale plain stone 2 m | 5 plaza stone, no joints 2.4 m | 6 grass 2 m | 7 earth 2 m"""
import sys, numpy as np, cv2
SRC, OUT = sys.argv[1:3]; N = 1024; rng = np.random.RandomState(3)
def rd(k, m, n=N): return cv2.resize(cv2.imread(f'{SRC}/{k}_{m}.jpg'), (n, n), interpolation=cv2.INTER_AREA).astype('f4')/255
lin = lambda s: np.where(s <= .04045, s/12.92, ((s + .055)/1.055)**2.4); srgb = lambda l: np.where(l <= .0031308, l*12.92, 1.055*np.maximum(l, 1e-6)**(1/2.4) - .055)
col = lambda k: lin(rd(k, 'Diffuse')[..., ::-1]); g1 = lambda k, m: rd(k, m)[..., 0]
def blur(a, s):                                       # wraps round, so the tile stays a tile
    p = min(N//2, int(4*s) + 1); return cv2.GaussianBlur(np.pad(a, [(p, p), (p, p)] + [(0, 0)]*(a.ndim - 2), 'wrap'), (0, 0), s)[p:-p, p:-p]
def flat(a, s): return a/np.maximum(blur(a, s), 1e-4)
def nrm(k, s=1.):  # OpenGL normal map -> (x east, z south)
    q = rd(k, 'nor_gl')[..., ::-1]*2 - 1; return np.stack([q[..., 0], -q[..., 1]], -1)*s
def fromh(h, m, s=1.):                                # height in metres on a tile m metres wide
    k = N/m/2; return np.stack([(np.roll(h, 1, 1) - np.roll(h, -1, 1))*k, (np.roll(h, 1, 0) - np.roll(h, -1, 0))*k], -1)*s
def noise(cells, oct=4):
    o = np.zeros((N, N), 'f4'); w = 1
    for k in range(oct):
        c = cells << k; g = rng.rand(c, c).astype('f4'); g = np.pad(g, 3, 'wrap'); z = cv2.resize(g, None, fx=N/c, fy=N/c, interpolation=cv2.INTER_CUBIC); p = round(3*N/c); o += w*z[p:p+N, p:p+N]; w *= .55
    return (o - o.mean())/o.std()
sm = lambda a, b, x: (lambda t: t*t*(3 - 2*t))(np.clip((x - a)/(b - a), 0, 1)); T = lambda *c: np.array(c, 'f4'); L = []
def put(a, n, r): L.append((np.clip(srgb(np.clip(a, 0, 1)), 0, 1), np.clip(np.dstack([n*.5 + .5, r if np.ndim(r) == 2 else np.full((N, N), r, 'f4')]), 0, 1)))
def grey(a, k, target):                               # keep k of the scan's colour, land on the target
    y = a.mean(-1, keepdims=True); a = y + (a - y)*k; return a/a.mean((0, 1))*target
# 0 fan of setts: moss out of the joints, neutral granite
a = col('patterned_cobblestone'); ao = g1('patterned_cobblestone', 'AO'); ro = g1('patterned_cobblestone', 'Rough'); green = a[..., 1] - .5*(a[..., 0] + a[..., 2]); j = np.clip(sm(.838, .872, blur(ro, 1.2)) + sm(.004, .012, blur(green, 1.)), 0, 1)
y = flat(a.mean(-1), 60)[..., None]; tint = grey(blur(a, 9), .30, T(1, 1, 1)); tint /= tint.mean(-1, keepdims=True)
st = y**.85*tint*T(.158, .153, .146)*(.80 + .28*ao[..., None]); jt = T(.045, .042, .037)*(1 + .25*noise(128, 2)[..., None]); put(st*(1 - j[..., None]) + jt*j[..., None], nrm('patterned_cobblestone', 1.15), .62 + .3*j - .10*sm(.9, 1, ao))
# 1 rows of setts
a = col('cobblestone_03'); ao = g1('cobblestone_03', 'AO'); ro = g1('cobblestone_03', 'Rough'); j = sm(.918, .934, blur(ro, 3.)); y = flat(a.mean(-1), 40)[..., None]; st = grey(a, .55, T(1, 1, 1)); st = st/st.mean(-1, keepdims=True)*np.clip(y, .35, 1.9)**.7*T(.235, .222, .202)*(.8 + .25*ao[..., None]); jt = T(.085, .079, .068)*(1 + .25*noise(128, 2)[..., None]); put(st*(1 - j[..., None]) + jt*j[..., None], nrm('cobblestone_03', 1.), .70 + .22*j)
# stone for the slabs: the grain of one scan, the weather stains of another
gr = flat(col('granular_concrete').mean(-1), 24); gn = nrm('granular_concrete', .7); wx = col('asphalt_04').mean(-1); wx = flat(wx, 110); spots = sm(1.75, 2.5, noise(26, 3)) + .8*sm(2.0, 2.6, noise(60, 2))
def stone(base, stain): return base*(np.clip(gr, .5, 1.6)**.8*np.clip(wx, .55, 1.4)**stain*(1 + .045*noise(3, 4)))[..., None]*(1 - .38*np.clip(spots, 0, 1)[..., None])
# 2 quay slabs: courses 30 cm deep, 40 to 70 cm long
M = 2.4; rows = 8; yy, xx = np.mgrid[0:N, 0:N].astype('f4')/N*M; yy += .0035*noise(9, 3); xx += .0035*noise(9, 3); d = np.full((N, N), 9., 'f4'); idc = np.ones((N, N, 3), 'f4'); tilt = np.zeros((N, N, 2), 'f4'); off = np.zeros((N, N, 2), int); row = (yy/M*rows).astype(int) % rows
dy = np.abs((yy/M*rows) % 1 - .5); dy = (.5 - dy)*M/rows
for r in range(rows):
    n = 5 if r % 3 else 4; e = np.linspace(0, M, n + 1)[:-1] + rng.uniform(-.075, .075, n) + rng.uniform(0, M); e = np.sort(e % M); m = row == r
    k = np.searchsorted(e, xx[m] % M) % n; q = np.minimum.reduce([np.minimum(np.abs(xx[m] % M - v), M - np.abs(xx[m] % M - v)) for v in e]); d[m] = np.minimum(q, dy[m]); v = rng.normal(0, 1, (n, 3)); idc[m] = (1 + .085*v[:, :1] + .018*v)[k]; tilt[m] = rng.normal(0, .012, (n, 2))[k]; off[m] = rng.randint(0, N, (n, 2))[k]
base = stone(T(.262, .247, .218), 1.1); iy, ix = np.mgrid[0:N, 0:N]; base = base[(iy + off[..., 0]) % N, (ix + off[..., 1]) % N]*idc; gl = gn[(iy + off[..., 0]) % N, (ix + off[..., 1]) % N]   # each slab cut from its own place in the scan
wid = .0032 + .0012*noise(20, 2); j = 1 - sm(wid, wid + .0035, d); edge = 1 - sm(.004, .022, d); h = -.004*j - .0016*edge*(1 + .4*noise(30, 2)); a = base*(1 - .16*edge[..., None]*(1 + .5*noise(16, 3)[..., None]).clip(0, 2)); a = a*(1 - j[..., None]) + T(.062, .056, .046)*(1 + .3*noise(90, 2)[..., None])*j[..., None]; put(a, gl + tilt + fromh(h, M, .8), .72 + .2*j)
# 3 asphalt: aggregate showing through
a = flat(col('asphalt_04').mean(-1), 90); g = flat(col('granular_concrete').mean(-1), 10); spk = sm(1.35, 1.9, noise(190, 2)); al = .088*np.clip(a, .55, 2.6)**1.15*np.clip(g, .6, 1.5)*(1 + .75*spk)*(1 + .05*noise(4, 3)); put(al[..., None]*T(1.02, 1., .975), nrm('asphalt_04', .8) + gn*1.2 + fromh(.0009*noise(190, 2), 3., 1.), .84 - .12*spk)
# 4 pale limestone, pitted: kerbs and the quay's edge
pit = sm(1.5, 2.2, noise(70, 3)); put(stone(T(.43, .395, .335), .55)*(1 - .35*pit[..., None]), gn + fromh(-.0016*pit, 2.), .70)
# 5 the big slabs of the square
put(stone(T(.232, .214, .184), 1.3), gn*.9, .70)
# 6 grass 7 earth
a = grey(col('leafy_grass'), 1.1, T(.105, .128, .045)); put(a, nrm('leafy_grass', 1.2), .9); a = grey(col('park_dirt'), .7, T(.235, .195, .14)); put(a, nrm('park_dirt'), .92)
A = np.vstack([l[0] for l in L]); B = np.vstack([l[1] for l in L]); cv2.imwrite(OUT + '/pave_a.webp', (A[..., ::-1]*255 + .5).astype('u1'), [cv2.IMWRITE_WEBP_QUALITY, 88]); cv2.imwrite(OUT + '/pave_n.jpg', (B[..., ::-1]*255 + .5).astype('u1'), [cv2.IMWRITE_JPEG_QUALITY, 86, cv2.IMWRITE_JPEG_SAMPLING_FACTOR, cv2.IMWRITE_JPEG_SAMPLING_FACTOR_444])
print([tuple(lin(l[0]).mean((0, 1)).round(3)) for l in L])
if len(sys.argv) > 3: cv2.imwrite(sys.argv[3], np.vstack([np.hstack([(l[0][..., ::-1]*255).astype('u1')[:640, :640] for l in L[i:i+4]]) for i in (0, 4)] + [np.hstack([(l[1][..., ::-1]*255).astype('u1')[:640, :640] for l in L[:4]])]))

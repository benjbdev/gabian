# The gilded Virgin and child of Notre-Dame de la Garde and the trumpeting angels of its tower, sculpted as distance fields.
# python tools/garde.py public/harbour/garde.bin      metres; y up, the figure faces +x, her left hand is towards -z
import sys, json, gzip, struct, numpy as np, fast_simplification as fs
sm = lambda a, b, x: (lambda t: t*t*(3 - 2*t))(np.clip((x - a)/(b - a), 0, 1))
def U(a, b, k=0.): 
    if k <= 0: return np.minimum(a, b)
    h = np.clip(.5 + .5*(b - a)/k, 0, 1); return b*(1 - h) + a*h - k*h*(1 - h)
def cut(a, b, k=0.): return -U(-a, b, k)
def ell(p, c, r): r = np.array(r, float); q = (p - c)/r; k0 = np.linalg.norm(q, axis=1); k1 = np.linalg.norm(q/r, axis=1); return k0*(k0 - 1)/np.maximum(k1, 1e-6)
def cap(p, a, b, ra, rb=None): rb = ra if rb is None else rb; a, b = np.array(a, float), np.array(b, float); d = b - a; t = np.clip(((p - a)@d)/(d@d), 0, 1); return np.linalg.norm(p - a - t[:, None]*d, axis=1) - (ra + (rb - ra)*t)
def lathe(p, prof, cx=0., f=1.): Y, RX, RZ = np.array(prof, float).T; y = p[:, 1]; rx, rz = np.interp(y, Y, RX)*f, np.interp(y, Y, RZ)*f; x, z = p[:, 0] - cx, p[:, 2]; q = np.hypot(x/rx, z/rz); return np.maximum((q - 1)*np.minimum(rx, rz)*.9, np.maximum(Y[0] - y, y - Y[-1]))
ridge = lambda t: 1 - np.abs(np.sin(t))**.7*2           # sharp valleys, round crests
def body(p):
    x, y, z = p.T; th = np.arctan2(z, x); P = [(0, 1.42, 1.50), (.25, 1.34, 1.42), (2, 1.10, 1.22), (4, 1.02, 1.16), (5.4, .94, 1.08), (6.5, .74, .88), (7.5, .80, 1.02), (8.15, .70, 1.10), (8.5, .54, .92), (8.85, .30, .40), (9.4, .25, .27)]
    f = ridge(th*7 + .5*np.sin(y*.9) + .7)*.055 + ridge(th*11.5 + 1.3 + .35*y)*.030; d = lathe(p, P) + f*sm(6.6, 4.2, y) + .018*ridge(th*13)*sm(6.6, 7.2, y)*sm(8.4, 7.8, y); d = U(d, ell(p, [.62, 3.7, .42], [.52, 1.35, .50]) + .02*np.sin(y*5 + z*4), .45); d = U(d, ell(p, [.52, 7.55, .38], [.36, .38, .36]), .25); d = U(d, ell(p, [.52, 7.55, -.38], [.36, .38, .36]), .25)
    d = U(d, lathe(p, [(6.38, .80, .94), (6.62, .80, .94)]) + .02, .06)                        # girdle
    over = lathe(p, P, 0, 1.09) - .03 - .055*ridge((y + .55*z + .30*z*z)*3.3 + .6*np.sin(z*2)); hem = 2.9 - .75*z + .22*np.sin(th*6); d = U(d, np.maximum.reduce([over, hem - y, y - 6.35 - .25*z]), .05)       # the mantle drawn across the front
    back = lathe(p, P, -.03, 1.13) - .05 + .06*ridge(th*8 + .25*y) ; open_ = np.abs(np.arctan2(z, x + .25)) - (1.30 + .10*np.sin(y*1.7)); d = U(d, np.maximum.reduce([back, -open_*.9, .55 + .18*np.sin(th*9) - y]), .05)   # and hanging from her shoulders
    veil = lathe(p, [(8.0, .92, 1.16), (8.5, .74, .96), (9.0, .62, .66), (9.6, .64, .60), (10.1, .54, .52), (10.4, .2, .2)], -.12) + .03*ridge(th*9); d = U(d, np.maximum(veil, x - .22 + .35*np.abs(z)), .08)
    for s, e, h, k in (([.0, 8.10, .92], [.22, 6.95, 1.34], [1.02, 6.72, .30], 1), ([.0, 8.10, -.92], [.18, 6.90, -1.36], [1.12, 6.82, -1.02], -1)):
        d = U(d, cap(p, s, e, .37, .33) + .025*ridge(y*5 + z*3), .16); d = U(d, cap(p, e, h, .33, .24) + .025*ridge(x*6 + y*2), .10); e2 = np.array(e)*.45 + np.array(h)*.55; d = U(d, cap(p, e2, e2 - [0, .75, 0], .24, .12) + .03*ridge(x*8), .12)       # a wide sleeve
        dv = np.array(h, float) - e; dv /= np.linalg.norm(dv); d = U(d, cap(p, h, h + dv*.22, .14, .16), .05)
        for i in range(4): o = np.array([0, .10 - .07*i, .02*k]); d = U(d, cap(p, h + dv*.22 + o, h + dv*.58 + o*1.1 + [0, .04, 0], .052, .038), .025)
        d = U(d, cap(p, h + dv*.1 + [0, .1, 0], h + dv*.34 + [0, .24, 0], .055, .04), .03)
    base = lathe(p, [(-.35, 1.62, 1.70), (.05, 1.62, 1.70)]); return U(d, base, .04)
def face(p, c, s, child=False):
    q = (p - c)/s; x, y, z = q.T; d = ell(q, [0, .06, 0], [.47, .60, .43]); d = U(d, ell(q, [.14, -.28, 0], [.29, .30, .27]), .16); d = U(d, ell(q, [.30, -.46, 0], [.13, .11, .13]), .10)
    az = np.abs(z); m = np.stack([x, y, az], 1); d = U(d, cap(m, [.42, .13, .06], [.36, .10, .32], .05, .035), .06); d = cut(d, ell(m, [.52, .04, .165], [.11, .075, .10]), .05); d = U(d, ell(m, [.375, .035, .165], [.065, .05, .085]), .015); d = U(d, cap(q, [.45, .08, 0], [.555, -.13, 0], .036, .062), .035); d = U(d, ell(m, [.27, -.14, .24], [.15, .13, .12]), .09); d = U(d, ell(q, [.435, -.255, 0], [.055, .026, .105]), .015); d = U(d, ell(q, [.42, -.305, 0], [.055, .032, .085]), .015)
    th = np.arctan2(z, x)
    if child: d = U(d, np.maximum(ell(q, [-.05, .14, 0], [.52, .56, .50]) - .035*np.sin(th*9 + y*7)*np.sin(y*13), .30*x - y + .06), .04)
    else: d = U(d, np.maximum(ell(q, [-.04, .12, 0], [.52, .60, .50]) - .022*np.sin((y - .6*az)*30), x*1.6 - .55 - .35*y + (.36 - az)*.9), .03)   # hair parted under the veil
    return d*s
def head(p):
    x, y, z = p.T; th = np.arctan2(z, x + .02); r = np.hypot(x + .02, z); d = face(p, np.array([.10, 9.62, 0]), 1.05); d = U(d, cap(p, [-.02, 8.7, 0], [.06, 9.3, 0], .29, .25), .08)
    veil = lathe(p, [(8.05, .60, .86), (8.5, .69, .91), (9.0, .63, .67), (9.3, .62, .61), (9.7, .63, .58), (10.15, .55, .52), (10.45, .25, .24)], -.10) + .02*ridge(th*8); d = U(d, np.maximum(veil, x - .30 + .30*np.abs(z)), .03)
    band = np.maximum(np.abs(r - .50 - (y - 10.2)*.10) - .045, np.abs(y - 10.33) - .13); a = (th*8/(2*np.pi) + .5) % 1 - .5; w = a*2*np.pi/8*.56; h = y - 10.46; leaf = np.maximum(np.abs(r - .53 - (y - 10.2)*.16) - .035, U(np.hypot(w, h - .33) - .135, np.maximum(np.abs(w) - .06 - .10*sm(.12, 0, h), np.abs(h - .12) - .16), .05)); tip = np.sqrt(w*w + (h - .505)**2 + (r - .65)**2) - .066
    d = U(d, band, .02); d = U(d, leaf, .02); d = U(d, tip, .03); return U(d, np.sqrt(r*r + (y - 10.35)**2) - .42, .05)
def child(p): c = np.array([.68, 7.1, -.80]); return kid((p - c)/1.13 + c)*1.13
def kid(p):
    x, y, z = p.T; th = np.arctan2(z + .8, x - .75); d = cap(p, [.62, 7.15, -.80], [.72, 8.15, -.80], .40, .30) + .020*ridge(th*8 + y); d = U(d, face(p, np.array([.84, 8.92, -.80]), .62, True), .02); d = U(d, cap(p, [.72, 8.2, -.8], [.80, 8.6, -.8], .13), .05)
    for s, e, h in (([.74, 8.22, -.50], [1.02, 8.14, -.02], [1.40, 8.44, .20]), ([.74, 8.22, -1.10], [.98, 8.14, -1.58], [1.34, 8.46, -1.82])): d = U(d, cap(p, s, e, .16, .14) + .012*ridge(z*14), .08); d = U(d, cap(p, e, h, .125, .075), .05); v = np.array(h) - e; v /= np.linalg.norm(v); d = U(d, ell(p, h + v*.10, [.10, .13, .07]), .03)
    for k, (s, e, h) in enumerate((([.70, 7.18, -.62], [1.38, 7.28, -.46], [1.42, 6.52, -.36]), ([.70, 7.18, -.98], [1.38, 7.24, -1.06], [1.48, 6.44, -.98]))): d = U(d, cap(p, s, e, .27, .22) + .018*ridge(x*8 + z*4), .12); d = U(d, cap(p, e, h, .19, .10) + .012*ridge(z*22)*sm(6.6, 6.9, y), .08); d = U(d, cap(p, h, np.array(h) + [.24, -.06, 0], .085, .06), .04)
    return d
def angel(p):
    x, y, z = p.T; th = np.arctan2(z, x); P = [(0, .42, .46), (.5, .34, .38), (1.1, .27, .31), (1.45, .21, .25), (1.8, .22, .33), (2.0, .15, .26), (2.12, .08, .09), (2.25, .07, .07)]; d = lathe(p, P) + .022*ridge(th*7 + y)*sm(1.5, .9, y); d = U(d, face(p, np.array([.06, 2.38, 0]), .33, True), .02)
    d = U(d, cap(p, [0, 1.92, .26], [.22, 1.72, .46], .085, .07), .04); d = U(d, cap(p, [.22, 1.72, .46], [.50, 2.10, .16], .07, .045), .03); d = U(d, cap(p, [0, 1.92, -.26], [.12, 1.55, -.44], .085, .07), .04); d = U(d, cap(p, [.12, 1.55, -.44], [.42, 1.42, -.30], .065, .045), .03); d = U(d, cap(p, [.22, 2.27, 0], [1.02, 2.62, .06], .028, .034), .01); d = U(d, cap(p, [.98, 2.60, .06], [1.18, 2.69, .07], .035, .13), .02)
    a = np.abs(z); m = np.stack([x, y, a], 1); q = m - [-.26, 1.72, .30]; u = q[:, 2]*.42 + q[:, 1]*.91; w = q[:, 2]*.91 - q[:, 1]*.42; s = np.hypot((u - .20)/(1.02), (w - .06)/.27) - 1; wing = np.maximum(s*.25, np.abs(q[:, 0] + .22*np.abs(w)) - .045 - .012*np.sin(u*26 + w*8)); d = U(d, wing, .03); return U(d, lathe(p, [(-.25, .46, .50), (.04, .46, .50)]), .03)
def grad(f, v, e): return np.stack([f(v + np.eye(3)[i]*e) - f(v - np.eye(3)[i]*e) for i in range(3)], 1)/(2*e)
def mesh(f, lo, hi, h, target):
    ax = [np.arange(a, b + h, h) for a, b in zip(lo, hi)]; n = [len(a) for a in ax]; G = np.stack(np.meshgrid(*ax, indexing='ij'), -1).reshape(-1, 3); D = np.concatenate([f(g) for g in np.array_split(G, 40)]).reshape(n); S = D < 0
    acc = np.zeros([k - 1 for k in n] + [3]); cnt = np.zeros([k - 1 for k in n]); quads = []
    for a in range(3):
        b, c = (a + 1) % 3, (a + 2) % 3; A = np.moveaxis(D, [a, b, c], [0, 1, 2]); s = (A[:-1] < 0) != (A[1:] < 0); I = np.argwhere(s); t = A[:-1][s]/(A[:-1][s] - A[1:][s]); pt = np.zeros((len(I), 3)); pt[:, a] = I[:, 0] + t; pt[:, b] = I[:, 1]; pt[:, c] = I[:, 2]; neg = A[:-1][s] < 0; ce = []
        for db, dc in ((-1, -1), (0, -1), (0, 0), (-1, 0)): q = np.zeros((len(I), 3), int); q[:, a] = I[:, 0]; q[:, b] = I[:, 1] + db; q[:, c] = I[:, 2] + dc; assert q.min() >= 0, 'the box is too small'; np.add.at(acc, tuple(q.T), pt); np.add.at(cnt, tuple(q.T), 1); ce.append(np.ravel_multi_index(tuple(q.T), cnt.shape))
        Q = np.stack(ce, 1); Q[~neg] = Q[~neg][:, ::-1]; quads.append(Q)
    ids = np.full(cnt.size, -1); w = np.flatnonzero(cnt.ravel()); ids[w] = np.arange(len(w)); v = acc.reshape(-1, 3)[w]/cnt.ravel()[w][:, None]*h + np.array([a[0] for a in ax]); Q = ids[np.concatenate(quads)]; T = np.concatenate([Q[:, [0, 1, 2]], Q[:, [0, 2, 3]]])
    for _ in range(2): g = grad(f, v, h*.3); v -= g*(f(v)/np.maximum((g*g).sum(1), .2))[:, None]*.8
    if len(T) > target: v, T = fs.simplify(v.astype('f4'), T.astype('i4'), 1 - target/len(T)); v = v.astype(float)
    nn = grad(f, v, h*.45); nn /= np.maximum(np.linalg.norm(nn, axis=1), 1e-6)[:, None]; fn = np.cross(v[T[:, 1]] - v[T[:, 0]], v[T[:, 2]] - v[T[:, 0]]); assert (np.einsum('ij,ij->i', fn, nn[T].mean(1)) > 0).mean() > .9, 'inside out'; return v, nn, T
statue = lambda p: np.minimum(np.minimum(body(p), head(p)), child(p))
def ao(f, v, n, k): return np.clip(1 - sum(w*np.clip(r*k - f(v + n*r*k), 0, None)/(r*k) for r, w in ((.12, .30), (.35, .45), (.9, .45))), .12, 1)
out = sys.argv[1]; V, N, A, I, H = [], [], [], [], []; nv = ni = 0
for name, sc, f, lo, hi, h, target, occ in (('body', 1, body, (-2, -.5, -2.1), (2.1, 10.7, 2.1), .062, 26000, statue), ('head', 1, head, (-1.1, 7.9, -1.15), (1.05, 11.35, 1.15), .030, 13000, statue), ('child', 1, child, (-.05, 5.6, -2.6), (2.4, 10.1, .8), .032, 11000, statue), ('angel', 1, angel, (-.6, -.35, -1.0), (1.45, 2.95, 1.0), .026, 3600, angel), ('far', 1, statue, (-2, -.5, -2.6), (2.4, 11.35, 2.1), .11, 2600, statue), ('farangel', 1, angel, (-.6, -.35, -1.0), (1.45, 2.95, 1.0), .05, 220, angel)):
    v, n, t = mesh(f, lo, hi, h, target); H.append(dict(n=name, v=[nv, len(v)], i=[ni, t.size])); V.append(v); N.append(n); A.append(ao(occ, v, n, 1 if occ is statue else .28)); I.append(t.ravel()); nv += len(v); ni += t.size; print(name, len(v), len(t), v.min(0).round(2), v.max(0).round(2))
sec, data, s = {}, b'', {}
for key, arr in (('v', np.round(np.concatenate(V)*2000).astype('<i2')), ('n', np.round(np.concatenate(N)*127).astype('i1')), ('a', np.round(np.concatenate(A)*255).astype('u1')), ('i', np.concatenate(I).astype('<u2'))): data += b'\0'*(-len(data) % 4); s[key] = [arr.dtype.str[1:], len(data), int(arr.size)]; data += arr.ravel().tobytes()
h = json.dumps(dict(s=s, p=H)).encode(); h += b' '*(-(len(h) + 4) % 4); open(out, 'wb').write(gzip.compress(struct.pack('<I', len(h)) + h + data, 9)); print(round(len(open(out, 'rb').read())/1e3), 'KB')

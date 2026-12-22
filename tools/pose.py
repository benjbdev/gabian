"""Refine the photo poses together: features matched between views straightened onto the same front, bundle-adjusted with the laser walls and the skyline poses as anchors.
Usage: python pose.py <pano_dir> <tiles_dir> <work_dir>   reads cal2.json, writes <work_dir>/cal3.json"""
import sys, json, os, pickle, numpy as np, cv2, time
from multiprocessing import Pool
import facades as F
from fronts import fronts
PD, TD, WD = sys.argv[1:4]; F.PD, F.TD = PD, TD; RES = .05
wrap = lambda a: (a + np.pi) % (2*np.pi) - np.pi
def skew(v): return np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
def start():
    """skyline poses where they are good; elsewhere the GPS track moved by what its good neighbours in time say"""
    r = json.load(open(PD + '/cal2.json')); t = lambda o: np.datetime64(o['d'][:23]).astype('datetime64[ms]').astype(float)/1000
    for q in r: q['t'] = t(q); q['ok'] = q['fit'] > .5 and q['n'] > 30
    for cam in {q['cam'] for q in r}:
        R = [q for q in r if q['cam'] == cam]
        for q in R:                                                       # a good fit far from what the others say is a wrong one
            same = [o for o in R if o['ok'] and o is not q]; w = np.array([np.exp(-abs(o['t'] - q['t'])/12) + 1e-9 for o in same]); w /= w.sum(); W = lambda f: float(np.sum(w*np.array([f(o) for o in same])))
            q['e'] = [q['gx'] + W(lambda o: o['x'] - o['gx']), q['gz'] + W(lambda o: o['z'] - o['gz']), q['g'] + W(lambda o: o['h'] - o['g']), np.deg2rad(q['az']) + W(lambda o: wrap(o['yaw'] - np.deg2rad(o['az']))), W(lambda o: o['pitch']), W(lambda o: o['roll'])]
    for q in r:
        e = q.pop('e')
        if q['ok'] and np.hypot(q['x'] - e[0], q['z'] - e[1]) > 4: q['ok'] = False
        if not q['ok']: q['x'], q['z'], q['h'], q['yaw'], q['pitch'], q['roll'] = e
    return r
def ray(c, front, uv):
    """measured directions (camera frame) of points uv [m along, height] on the front, as straightened with the pose c"""
    X = np.c_[front['o'][0] + front['u'][0]*uv[:, 0], uv[:, 1], front['o'][1] + front['u'][1]*uv[:, 0]]; d = np.c_[X[:, 0] - c['x'], X[:, 1] - c['h'], -(X[:, 2] - c['z'])] @ F.Rm(c['yaw'], c['pitch'], c['roll']); return d/np.linalg.norm(d, axis=1)[:, None]
def feats(a):
    """all matches on one front: list of tracks [(camera, ray)], with a rough place on the wall"""
    fi, f, cams = a; cv2.setNumThreads(1); w = dict(p=f['o'], q=[f['o'][0] + f['u'][0]*f['L'], f['o'][1] + f['u'][1]*f['L']], y0=f['y0'] + 1.5, y1=f['y1'] + 1.); W, H = int(f['L']/RES), int((w['y1'] - w['y0'])/RES); K = []
    mid = np.array(w['p'])*.5 + np.array(w['q'])*.5; n = np.array(f['n']); s = cv2.SIFT_create(2500, contrastThreshold=.02)
    P = np.array([[w['p'][0] + (w['q'][0]-w['p'][0])*u + n[0]*.5, w['y0'] + (w['y1']-w['y0'])*v, w['p'][1] + (w['q'][1]-w['p'][1])*u + n[1]*.5] for u in (.1, .35, .65, .9) for v in (.5, .8)])
    for ci, c in cams:
        d = np.array([c['x'], c['z']]) - mid; e = d @ n
        if e < 3: continue
        if F.sees(c, P) < .3: continue
        a_ = np.arange(W)*RES; dd = np.hypot(c['x'] - w['p'][0] - f['u'][0]*a_, c['z'] - w['p'][1] - f['u'][1]*a_); m = (e/dd > .3) & (dd < 75)                 # only the part seen at a fair angle
        if m.sum() < 80: continue
        g = cv2.createCLAHE(3., (8, 8)).apply(cv2.cvtColor(F.rect(c, w, W, H), cv2.COLOR_BGR2GRAY)); kp, de = s.detectAndCompute(g, (np.tile(m, (H, 1))*255).astype('u1'))
        if de is None or len(kp) < 30: continue
        K.append((ci, np.array([k.pt for k in kp]), np.sqrt(de/np.maximum(de.sum(1, keepdims=True), 1e-6)).astype('f4'), (c['x'] - w['p'][0])*f['u'][0] + (c['z'] - w['p'][1])*f['u'][1]))
    if len(K) < 2: return fi, []
    K.sort(key=lambda k: k[3]); par = {}
    def find(a):
        while par.setdefault(a, a) != a: a = par[a]
        return a
    bf = cv2.BFMatcher(cv2.NORM_L2); good = 0
    for i in range(len(K)):
        for j in list(range(i + 1, min(i + 6, len(K)))) + [i + 9, i + 14]:
            if j >= len(K): continue
            m = bf.knnMatch(K[i][2], K[j][2], 2); m = [(a.queryIdx, a.trainIdx) for a, b in (q for q in m if len(q) == 2) if a.distance < .8*b.distance]
            if len(m) < 12: continue
            m = np.array(m); A, B = K[i][1][m[:, 0]], K[j][1][m[:, 1]]; k = np.abs(A - B).max(1) < 5/RES; m, A, B = m[k], A[k], B[k]
            if len(m) < 12: continue
            M, inl = cv2.findHomography(A, B, cv2.RANSAC, .2/RES)                     # wide enough for real relief
            if M is None or inl.sum() < 12 or inl.mean() < .25 or abs(np.linalg.det(M[:2, :2]) - 1) > .5: continue
            for a, b in m[inl[:, 0] > 0]:
                x, y = find((i, a)), find((j, b))
                if x != y: par[y] = x
            good += 1
    T = {}
    for k in list(par): T.setdefault(find(k), []).append(k)
    out = []; cd = dict(cams)
    for t in T.values():
        c = [k[0] for k in t]
        if len(set(c)) != len(c) or len(c) < 2: continue
        uv = np.array([[K[i][1][k][0]*RES + RES/2, w['y1'] - K[i][1][k][1]*RES - RES/2] for i, k in t]); out.append(([K[i][0] for i, _ in t], np.concatenate([ray(cd[K[i][0]], f, uv[q:q+1]) for q, (i, _) in enumerate(t)]), uv.mean(0)))
    out.sort(key=lambda t: -len(t[0])); print(fi, f'{f["L"]:.0f} m', len(K), 'views', good, 'pairs', len(out), 'tracks', flush=True); return fi, out[:1500]
def solve(cams, fr, tracks, it=40):
    """Levenberg-Marquardt with the points eliminated. State: camera centre (E, U, N) and rotation, free points."""
    nc = len(cams); C = np.array([[c['x'], c['h'], -c['z']] for c in cams]); R = np.stack([F.Rm(c['yaw'], c['pitch'], c['roll']) for c in cams]); C0, R0 = C.copy(), R.copy(); ok = np.array([c['ok'] for c in cams]); px = np.array([7680 if c['cam'][0] == 'Q' else 12288 for c in cams])/(2*np.pi)
    sp = np.where(ok, .5, 2.)[:, None]*[1, .4, 1]; sr = np.deg2rad(np.where(ok, .6, 2.5))
    X, pn, pd, pw, oc, op, om = [], [], [], [], [], [], []
    for fi, t in tracks:
        f = fr[fi]; n3 = np.array([f['n'][0], 0, -f['n'][1]])
        for c, m, uv in t: k = len(X); X.append([f['o'][0] + f['u'][0]*uv[0], uv[1], -(f['o'][1] + f['u'][1]*uv[0])]); pn.append(n3); pw.append(fi); oc += c; op += [k]*len(c); om.append(m)
    X, pn, pw, oc, op, om = np.array(X), np.array(pn), np.array(pw), np.array(oc), np.array(op), np.concatenate(om); X0 = X.copy(); npt = len(X); print(npt, 'points', len(oc), 'rays', len(set(oc.tolist())), 'photos', flush=True)
    a = np.where(np.abs(om[:, 1:2]) < .9, [[0., 1, 0]], [[1., 0, 0]]); b1 = np.cross(om, a); b1 /= np.linalg.norm(b1, axis=1)[:, None]; B = np.stack([b1, np.cross(om, b1)], 1); s = px[oc]
    from scipy.spatial.transform import Rotation as Ro
    def res(C, R, X):
        d = X[op] - C[oc]; q = np.einsum('ij,ijk->ik', d, R[oc]); l = np.linalg.norm(q, axis=1); u = q/l[:, None]; return np.einsum('kij,kj->ki', B, u)*s[:, None]*np.sign(np.maximum((u*om).sum(1), 1e-3))[:, None], u, l
    SD, DL, D_ = .35, 2.5, np.zeros(len(fr))
    def cost(C, R, X, D):
        r, _, _ = res(C, R, X); e = (r**2).sum(1)/DL**2; g = ((X - X0)*pn).sum(1) - D[pw]; w = Ro.from_matrix(np.einsum('kji,kjl->kil', R0, R)).as_rotvec()
        return np.log1p(e).sum()*DL**2/2 + np.log1p((g/SD)**2).sum()/2 + (((C - C0)/sp)**2).sum()/2 + ((w/sr[:, None])**2).sum()/2 + ((D/.4)**2).sum()/2, r, e
    lam = 1e-3; J0, r, e = cost(C, R, X, D_); print('start rms px', np.sqrt(np.median((r**2).sum(1))).round(2))
    for k in range(it):
        r, u, l = res(C, R, X); e = (r**2).sum(1)/DL**2; w = 1/(1 + e); P = (np.eye(3) - u[:, :, None]*u[:, None, :]); BP = np.einsum('kij,kjl->kil', B, P)*s[:, None, None]
        JX = np.einsum('kij,klj->kil', BP, R[oc])/l[:, None, None]                    # d r / d X
        ux = np.zeros((len(u), 3, 3)); ux[:, 0, 1], ux[:, 0, 2], ux[:, 1, 0], ux[:, 1, 2], ux[:, 2, 0], ux[:, 2, 1] = -u[:, 2], u[:, 1], u[:, 2], -u[:, 0], -u[:, 1], u[:, 0]
        JR = np.einsum('kij,kjl->kil', BP, ux); Jc = np.concatenate([-JX, JR], 2)     # rotation: R <- R exp(w), so u -> u + u x w
        W = w[:, None, None]; Hcc = np.zeros((nc, 6, 6)); np.add.at(Hcc, oc, np.einsum('kji,kjl->kil', Jc, Jc*W)); bc = np.zeros((nc, 6)); np.add.at(bc, oc, -np.einsum('kji,kj->ki', Jc, r*w[:, None]))
        rv = Ro.from_matrix(np.einsum('kji,kjl->kil', R0, R)).as_rotvec(); i3 = np.arange(3); Hcc[:, i3, i3] += 1/sp**2; bc[:, :3] -= (C - C0)/sp**2; Hcc[:, i3 + 3, i3 + 3] += 1/sr[:, None]**2; bc[:, 3:] -= rv/sr[:, None]**2
        g = ((X - X0)*pn).sum(1) - D_[pw]; wg = 1/(1 + (g/SD)**2)/SD**2; Hpp = np.zeros((npt, 3, 3)); np.add.at(Hpp, op, np.einsum('kji,kjl->kil', JX, JX*W)); bp = np.zeros((npt, 3)); np.add.at(bp, op, -np.einsum('kji,kj->ki', JX, r*w[:, None]))
        Hpp += pn[:, :, None]*pn[:, None, :]*wg[:, None, None] + np.eye(3)*1e-4; bp -= pn*(g*wg)[:, None]; Hcp = np.einsum('kji,kjl->kil', Jc, JX*W)
        dg = np.arange(6); Hc = Hcc.copy(); Hc[:, dg, dg] *= 1 + lam; Hp = Hpp.copy(); Hp[:, i3, i3] *= 1 + lam; Hi = np.linalg.inv(Hp)
        S_ = np.zeros((nc*6, nc*6)); bb = bc.copy(); Y = np.einsum('kij,kjl->kil', Hcp, Hi[op]); np.add.at(bb, oc, -np.einsum('kij,kj->ki', Y, bp[op]))
        for i in range(nc): S_[i*6:i*6+6, i*6:i*6+6] = Hc[i]
        o = np.argsort(op, kind='stable'); st = np.searchsorted(op[o], np.arange(npt + 1)); n_ = np.diff(st); S4 = S_.reshape(nc, 6, nc, 6)
        for m in np.unique(n_):                                                        # tracks of equal length together
            pts = np.nonzero(n_ == m)[0]
            if m == 0: continue
            idx = o[st[pts][:, None] + np.arange(m)]
            for a_ in range(m):
                for b_ in range(m): np.add.at(S4, (oc[idx[:, a_]], slice(None), oc[idx[:, b_]]), -np.einsum('kij,klj->kil', Y[idx[:, a_]], Hcp[idx[:, b_]]).transpose(0, 1, 2))
        dc = np.linalg.solve(S_, bb.ravel()).reshape(nc, 6); t = bp.copy(); np.add.at(t, op, -np.einsum('kji,kj->ki', Hcp, dc[oc])); dx = np.einsum('kij,kj->ki', Hi, t)
        C2 = C + dc[:, :3]; R2 = R @ Ro.from_rotvec(dc[:, 3:]).as_matrix(); X2 = X + dx; g2 = ((X2 - X0)*pn).sum(1); D2 = np.zeros(len(fr))
        for fi in np.unique(pw): q = g2[pw == fi]; q = q[np.abs(q - D_[fi]) < .8]; D2[fi] = np.median(q)*len(q)/(len(q) + 30.) if len(q) else 0
        J1, r1, e1 = cost(C2, R2, X2, D2)
        if J1 < J0*(1 + 1e-3*(k < 6)): done = abs(J0 - J1) < 1e-5*J0; C, R, X, D_, J0 = C2, R2, X2, D2, J1; lam = max(lam/4, 1e-7); print(k, round(J1), 'px', np.sqrt(np.median((r1**2).sum(1))).round(3), 'in', (e1 < 1).mean().round(3), flush=True)
        else: lam *= 8; done = lam > 1e4
        if done and k > 8: break
    e = np.sqrt((res(C, R, X)[0]**2).sum(1)); return C, R, X, D_, oc, op, e, pw
if __name__ == '__main__':
    F.init(); os.makedirs(WD, exist_ok=True); cams = start(); ws = F.walls(.3); fr = fronts(ws); json.dump([ws, fr], open(WD + '/fronts.json', 'w')); C = np.array([[c['x'], c['z']] for c in cams]); J = []
    for fi, f in enumerate(fr):
        if f['L'] < 5 or f['y1'] - f['y0'] < 5: continue
        a = np.array(f['o']); b = a + np.array(f['u'])*f['L']; t = np.clip(((C - a) @ f['u']), 0, f['L']); near = np.hypot(*(C - a - t[:, None]*np.array(f['u'])).T); side = (C - a) @ f['n']; k = np.nonzero((near < 60) & (side > 3))[0]
        if len(k) < 2: continue
        J.append((fi, f, [(int(i), cams[i]) for i in k[np.argsort(near[k])][:70]]))
    print(len(J), 'fronts'); t0 = time.time()
    if os.path.exists(WD + '/tracks.pkl') and '-m' not in sys.argv: T = pickle.load(open(WD + '/tracks.pkl', 'rb'))
    else:
        with Pool(9, F.init) as P: T = [t for t in P.imap_unordered(feats, J, 1) if t[1]]
        pickle.dump(T, open(WD + '/tracks.pkl', 'wb'))
    print('matched', round(time.time() - t0), 's'); C, R, X, D, oc, op, e, pw = solve(cams, fr, T)
    for i, c in enumerate(cams):
        m = oc == i; q = R[i]; c.update(x=float(C[i][0]), h=float(C[i][1]), z=float(-C[i][2]), R=q.tolist(), nray=int(m.sum()), px=float(np.median(e[m])) if m.any() else 99., inl=float((e[m] < 3).mean()) if m.any() else 0.)
    json.dump(cams, open(WD + '/cal3.json', 'w')); json.dump(D.tolist(), open(WD + '/offset.json', 'w')); n = np.array([c['nray'] for c in cams]); p = np.array([c['px'] for c in cams]); print('photos with > 60 rays', (n > 60).sum(), 'median px', np.median(p[n > 60]).round(2), 'good', ((n > 60) & (p < 2)).sum())

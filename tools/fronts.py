"""Shared by the facade tools: wall pieces joined into flat 'fronts' (runs of touching, nearly coplanar pieces), so a block has one image and one relief."""
import sys, json, numpy as np
import facades as F

def fronts(ws, tol=.75, maxL=75.):
    """ws: walls from facades.walls(). Returns fronts {o:(x,z) origin, u:(ux,uz) along, n:(nx,nz) outwards, L, y0, y1, w:[wall ids], s:[(s0,s1,d)]}; d is a piece's own offset from the plane."""
    ends = {}
    for k, w in enumerate(ws):
        for e in (w['p'], w['q']): ends.setdefault((round(e[0]*4), round(e[1]*4)), []).append(k)
    def near(e):
        a, b = round(e[0]*4), round(e[1]*4); return {k for i in (-1, 0, 1) for j in (-1, 0, 1) for k in ends.get((a+i, b+j), [])}
    N = np.array([w['n'] for w in ws]); P = np.array([w['p'] for w in ws]); Q = np.array([w['q'] for w in ws]); L = np.array([w['L'] for w in ws]); used = np.zeros(len(ws), bool); out = []
    for k in np.argsort(-L):
        if used[k] or L[k] < 1.5: continue
        n = N[k]; u = np.array([-n[1], n[0]]); u = u if (Q[k]-P[k])@u > 0 else -u; c = P[k]; run = [k]; used[k] = True; todo = [k]; seen = {k}
        while todo:
            a = todo.pop()
            for b in near(P[a]) | near(Q[a]):
                if b in seen: continue
                seen.add(b); d = max(abs((P[b]-c)@n), abs((Q[b]-c)@n)); par = N[b]@n
                if d > tol + .004*abs((P[b]-c)@u): continue
                span = [f(((x-c)@u) for i in run + [b] for x in (P[i], Q[i])) for f in (min, max)]
                if span[1]-span[0] > maxL: continue
                if par > .985 and not used[b]: used[b] = True; run.append(b); todo.append(b)
                elif L[b] < 1.5 and abs(par) < .985: todo.append(b)                       # step over a short return
        pts = np.concatenate([P[run], Q[run]]); lw = np.concatenate([L[run], L[run]]); s = (pts-c)@u; d = (pts-c)@n
        if len(run) > 1 and np.ptp(s) > 4:                                                # refit the plane to the whole run
            A = np.c_[s, np.ones(len(s))]*np.sqrt(lw)[:, None]; k1, k0 = np.linalg.lstsq(A, d*np.sqrt(lw), rcond=None)[0]; u2 = u + n*k1; u2 /= np.linalg.norm(u2); c = c + n*k0; u = u2; n2 = np.array([u[1], -u[0]]); n = n2 if n2@n > 0 else -n2; s = (pts-c)@u
        o = c + u*s.min(); m = len(run); sg = [(float((P[i]-o)@u), float((Q[i]-o)@u), float(((P[i]+Q[i])/2-o)@n)) for i in run]
        out.append(dict(o=o.tolist(), u=u.tolist(), n=n.tolist(), L=float(np.ptp(s)), y0=min(ws[i]['y0'] for i in run), y1=max(ws[i]['y1'] for i in run), w=[int(i) for i in run], s=sg))
    return out
# the town hall's front: pavilions and a central bay a metre in or out, wanted as one face
FORCE = [dict(box=(258, 298, -870, -858), n=(.17, .985), y1=24.6, a=(265.76, -862.6), b=(296.94, -867.8))]
def forced(ws):
    """one front for all pieces inside a box that face the given way, on the plane through its two ends"""
    out = []
    for f in FORCE:
        x0, x1, z0, z1 = f['box']; ids = [i for i, w in enumerate(ws) if x0 < (w['p'][0]+w['q'][0])/2 < x1 and z0 < (w['p'][1]+w['q'][1])/2 < z1 and np.dot(w['n'], f['n']) > .9]
        a, b = np.array(f['a']), np.array(f['b']); L = float(np.hypot(*(b - a))); u = (b - a)/L; n = np.array([-u[1], u[0]])
        out.append(dict(o=a.tolist(), u=u.tolist(), n=n.tolist(), L=L, y0=min(ws[i]['y0'] for i in ids), y1=f['y1'], w=ids, one=1, s=[(float((np.array(ws[i]['p'])-a)@u), float((np.array(ws[i]['q'])-a)@u), float((np.array(ws[i]['p'])/2+np.array(ws[i]['q'])/2-a)@n)) for i in ids]))
    return out
if __name__ == '__main__':
    F.init(); ws = F.walls(1.) if F.walls.__code__.co_argcount else F.walls(); fr = fronts(ws); print(len(ws), 'walls', len(fr), 'fronts', sorted([round(f['L']) for f in fr])[-20:])

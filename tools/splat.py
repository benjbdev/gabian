"""Four gull droppings, seen from above: red = thickness, green = the dark part, alpha = how much is there.   python tools/splat.py <public/food>"""
import sys, numpy as np, cv2
N = 512; out = np.zeros((2 * N, 2 * N, 4), np.uint8)
def smooth(rng, s, n=N): a = cv2.GaussianBlur(rng.standard_normal((n, n)).astype(np.float32), (0, 0), s); return a / a.std()
for k in range(4):
    rng = np.random.default_rng(40 + k); y, x = np.mgrid[:N, :N].astype(np.float32); u, v = (x - N * .40) / N * 1.45, (y - N / 2) / N * 1.45; w1, w2 = smooth(rng, 26), smooth(rng, 9); uu, vv = u + w1 * .018 + w2 * .007, v + smooth(rng, 26) * .018 + smooth(rng, 9) * .007
    a = np.arctan2(vv, uu); r = np.hypot(uu, vv); f = np.zeros((N, N), np.float32)
    def blob(cx, cy, rx, ry=None, t=0., h=1.):
        global f
        ry = ry or rx; c, s = np.cos(t), np.sin(t); p, q = (uu - cx) * c + (vv - cy) * s, -(uu - cx) * s + (vv - cy) * c; f = np.maximum(f, 0) + h * np.exp(-1.6 * ((p / rx) ** 2 + (q / ry) ** 2))
    blob(0, 0, .15, .125, rng.uniform(0, 3), 1.7); blob(.07, rng.normal(0, .05), .10, .085, 0, 1.0); blob(-.07, rng.normal(0, .05), .08, .07, 0, .8)
    for _ in range(15 + k * 2):                                 # fingers thrown outwards, longer forwards, each ending in a drop
        t = rng.vonmises(0, .55); L = rng.uniform(.14, .30) * (1.35 + .55 * np.cos(t)); th = rng.uniform(.010, .026); m = L / 2 + .03; blob(np.cos(t) * m, np.sin(t) * m, L * .52, th, t, .75)
        if rng.random() < .8: d = L + rng.uniform(.0, .05); blob(np.cos(t) * d, np.sin(t) * d, th * 1.5, th * 1.25, t, .8)
    for _ in range(46): t = rng.vonmises(0, .8); d = .22 + rng.exponential(.14) * (1.2 + .5 * np.cos(t)); s = rng.uniform(.005, .017) * (1 if d < .5 else .7); (d < .78) and blob(np.cos(t) * d, np.sin(t) * d, s * rng.uniform(1, 1.9), s, t, .9)
    edge = .42 + .05 * w2; al = np.clip((f - edge) / .10 + .5, 0, 1); h = np.clip((f - edge + .05), 0, 2); h = np.tanh(h * 1.5); rim = np.exp(-((f - edge - .12) / .10) ** 2) * .16; h = np.clip(h * (.80 + .09 * smooth(rng, 5) + .05 * smooth(rng, 2)) + rim, 0, 1)
    g = np.zeros((N, N), np.float32)                            # the olive-black part: a worm or two in the middle, smeared
    for _ in range(3): t = rng.uniform(0, 6.28); cx, cy = rng.normal(.0, .045, 2); p = (uu - cx) * np.cos(t) + (vv - cy) * np.sin(t); q = -(uu - cx) * np.sin(t) + (vv - cy) * np.cos(t) + .05 * np.sin(p * 24 + t); g = np.maximum(g, np.exp(-((q / .024) ** 2 + (p / .085) ** 4)))
    g = np.clip(g * (1.05 + .25 * smooth(rng, 4)) + .12 * np.clip(smooth(rng, 14), 0, 1), 0, 1) * al; h = np.clip(h + g * .15, 0, 1); lim = np.clip((1 - np.maximum(np.abs(x / N * 2 - 1), np.abs(y / N * 2 - 1))) * 14, 0, 1); j, i = divmod(k, 2)
    out[j * N:j * N + N, i * N:i * N + N] = np.dstack([np.zeros((N, N)), g * 255, h * 255, al * lim * 255]).astype(np.uint8)
cv2.imwrite(sys.argv[1] + '/splat.webp', out, [cv2.IMWRITE_WEBP_QUALITY, 92])
p = out.astype(np.float32) / 255; c = np.dstack([np.full(p.shape[:2], .5)] * 3); w = np.dstack([.90 - .1 * (1 - p[..., 2])] * 3); w = w * (1 - p[..., 1:2]) + np.float32([.1, .17, .19]) * p[..., 1:2]; cv2.imwrite('sp.jpg', np.uint8(255 * (c * (1 - p[..., 3:]) + w * p[..., 3:])))

// Ambient occlusion per vertex: the share of the sky each vertex sees, from depth maps in many directions. cc -O3 -shared -o people_ao.dylib people_ao.c
#include <math.h>
#include <stdlib.h>
#include <string.h>
#define N 700
void ao(const float *P, const float *Nn, int nv, const int *T, int nt, int dirs, float bias, float *out){
  float *z = malloc(sizeof(float)*N*N); float *sum = calloc(nv, 4), *tot = calloc(nv, 4), *q = malloc(sizeof(float)*3*nv);
  for (int d = 0; d < dirs; d++){
    float y = 1 - 2*(d + .5f)/dirs, r = sqrtf(1 - y*y), a = d*2.399963f, D[3] = { r*cosf(a), y, r*sinf(a) };
    if (y < -.35f) continue;                                 // the ground hides what lies below
    float U[3] = { -D[2], 0, D[0] }, l = hypotf(U[0], U[2]); if (l < 1e-4){ U[0] = 1; U[2] = 0; l = 1; } U[0] /= l; U[2] /= l;
    float V[3] = { D[1]*U[2] - D[2]*U[1], D[2]*U[0] - D[0]*U[2], D[0]*U[1] - D[1]*U[0] }, lo[2] = {1e9,1e9}, hi[2] = {-1e9,-1e9};
    for (int i = 0; i < nv; i++){ const float *p = P + 3*i; float *w = q + 3*i; w[0] = p[0]*U[0]+p[1]*U[1]+p[2]*U[2]; w[1] = p[0]*V[0]+p[1]*V[1]+p[2]*V[2]; w[2] = p[0]*D[0]+p[1]*D[1]+p[2]*D[2]; for (int k = 0; k < 2; k++){ if (w[k] < lo[k]) lo[k] = w[k]; if (w[k] > hi[k]) hi[k] = w[k]; } }
    float s = (N - 4)/fmaxf(hi[0]-lo[0], hi[1]-lo[1]); for (int i = 0; i < nv; i++){ q[3*i] = (q[3*i]-lo[0])*s + 2; q[3*i+1] = (q[3*i+1]-lo[1])*s + 2; }
    for (int i = 0; i < N*N; i++) z[i] = -1e9;
    for (int t = 0; t < nt; t++){ const float *A = q+3*T[3*t], *B = q+3*T[3*t+1], *C = q+3*T[3*t+2]; float den = (B[0]-A[0])*(C[1]-A[1]) - (C[0]-A[0])*(B[1]-A[1]); if (fabsf(den) < 1e-6) continue;
      int x0 = fmaxf(0, floorf(fminf(A[0], fminf(B[0], C[0])))), x1 = fminf(N-1, ceilf(fmaxf(A[0], fmaxf(B[0], C[0])))), y0 = fmaxf(0, floorf(fminf(A[1], fminf(B[1], C[1])))), y1 = fminf(N-1, ceilf(fmaxf(A[1], fmaxf(B[1], C[1]))));
      for (int j = y0; j <= y1; j++) for (int i = x0; i <= x1; i++){ float u = ((i-A[0])*(C[1]-A[1]) - (C[0]-A[0])*(j-A[1]))/den, v = ((B[0]-A[0])*(j-A[1]) - (i-A[0])*(B[1]-A[1]))/den; if (u < -.01f || v < -.01f || u+v > 1.01f) continue; float h = A[2] + u*(B[2]-A[2]) + v*(C[2]-A[2]); if (h > z[j*N+i]) z[j*N+i] = h; } }
    for (int i = 0; i < nv; i++){ float c = Nn[3*i]*D[0] + Nn[3*i+1]*D[1] + Nn[3*i+2]*D[2]; if (c <= .02f) continue; c *= .55f + .45f*fmaxf(y, 0); tot[i] += c; int X = q[3*i] + Nn[3*i]*0 + .5f, Y = q[3*i+1] + .5f; if (z[Y*N+X] < q[3*i+2] + bias) sum[i] += c; }
  }
  for (int i = 0; i < nv; i++) out[i] = tot[i] > 0 ? sum[i]/tot[i] : .3f;
  free(z); free(sum); free(tot); free(q);
}
// Which points have cloth just outside them: out[i] = 1 when a ray along the normal meets a triangle within [-back, far].
void cover(const float *P, const float *Nn, int nv, const float *Q, const int *T, int nt, float back, float far_, unsigned char *out){
  for (int i = 0; i < nv; i++){ const float *p = P + 3*i, *d = Nn + 3*i; out[i] = 0;
    for (int t = 0; t < nt; t++){ const float *a = Q + 3*T[3*t], *b = Q + 3*T[3*t+1], *c = Q + 3*T[3*t+2]; if (fabsf(a[0]-p[0]) > 1.5f && fabsf(b[0]-p[0]) > 1.5f) continue;
      float e[3] = {b[0]-a[0], b[1]-a[1], b[2]-a[2]}, f[3] = {c[0]-a[0], c[1]-a[1], c[2]-a[2]}, h[3] = {d[1]*f[2]-d[2]*f[1], d[2]*f[0]-d[0]*f[2], d[0]*f[1]-d[1]*f[0]}, k = e[0]*h[0]+e[1]*h[1]+e[2]*h[2]; if (fabsf(k) < 1e-9f) continue; k = 1/k;
      float s[3] = {p[0]-a[0], p[1]-a[1], p[2]-a[2]}, u = k*(s[0]*h[0]+s[1]*h[1]+s[2]*h[2]); if (u < 0 || u > 1) continue; float q[3] = {s[1]*e[2]-s[2]*e[1], s[2]*e[0]-s[0]*e[2], s[0]*e[1]-s[1]*e[0]}, v = k*(d[0]*q[0]+d[1]*q[1]+d[2]*q[2]); if (v < 0 || u + v > 1) continue;
      float r = k*(f[0]*q[0]+f[1]*q[1]+f[2]*q[2]); if (r > -back && r < far_){ out[i] = 1; break; } } }
}

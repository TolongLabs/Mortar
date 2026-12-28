#include <bits/stdc++.h>
extern "C" {
#include <libswscale/swscale.h>
#include <png.h>
}
using namespace std;
using B = uint8_t;
constexpr int W = 1920, H = 1080, N = W * H, C = 240 * 135;
struct P {
  B r, g, b, a;
};
P layer[N], canvas[N], prevPic[N], base[N], title[1550 * 140],
    sprite[160][2][64];
B cells[C], yuv[N * 3 / 2 + 64];
double ease(double t) {
  t = clamp(t, 0., 1.);
  return t * t * t * (10 + t * (-15 + 6 * t));
}
int readpng(const string &name, P *p, int maxsize, int &h) {
  png_image pic{};
  pic.version = PNG_IMAGE_VERSION;
  if (!png_image_begin_read_from_file(&pic, name.c_str()))
    throw runtime_error(name);
  pic.format = PNG_FORMAT_RGBA;
  if (pic.width > W || pic.height > H || pic.width * pic.height > maxsize ||
      (p == title && (pic.width > 1450 || pic.height > 65)))
    throw runtime_error("oversize " + name);
  if (!png_image_finish_read(&pic, nullptr, p, 0, nullptr))
    throw runtime_error("decode " + name);
  int w = pic.width;
  h = pic.height;
  png_image_free(&pic);
  return w;
}
inline P blend(P s, P d, int a) {
  return {B((a * (s.r - d.r) + 256 * d.r) >> 8),
          B((a * (s.g - d.g) + 256 * d.g) >> 8),
          B((a * (s.b - d.b) + 256 * d.b) >> 8), 255};
}
void prepare() {
  P colors[] = {{94, 143, 168},
                {253, 117, 77},
                {253, 117, 77},
                {140, 128, 217},
                {253, 117, 77}};
  double weight[] = {.44, .44, .51, .56, .72};
  for (int q = 0; q < 160; q++)
    for (int type = 0; type < 2; type++) {
      int ink = q / 16 % 5, size = q % 16;
      auto color = colors[ink];
      if (q >= 80)
        color = blend(colors[4], color, 130);
      double radius = .23 + size * .22;
      for (int j = 0; j < 8; j++)
        for (int i = 0; i < 8; i++) {
          double x = abs(i - 3.5), y = abs(j - 3.5);
          double z =
              clamp(.5 + (radius * radius - x * x - y * y) * .38, 0., 1.);
          if (size > 5 && type && min(x, y) > .51)
            z *= .08;
          sprite[q][type][j * 8 + i] =
              blend(color, {243, 243, 245, 255}, int(z * weight[ink] * 230));
        }
    }
}
void desktop() {
  for (int y = 0; y < 135; y++)
    for (int x = 0; x < 240; x++) {
      auto tile = sprite[cells[y * 240 + x]][(x + 2 * y) % 7 == 0];
      for (int i = 0; i < 8; i++)
        memcpy(canvas + (y * 8 + i) * W + 8 * x, tile + i * 8, 32);
    }
}
void overlay(P *dest, P *src) {
  for (int i = 0; i < N; i++) {
    auto p = src[i];
    if (p.a == 255)
      dest[i] = p;
    else if (!p.a)
      dest[i] = canvas[i];
    else
      dest[i] = blend(p, canvas[i], p.a);
  }
}
void glass(int w, int h, int alpha) {
  int x0 = (W - w) / 2, y0 = H - h - 23;
  static int sum[160][1600][3];
  constexpr int r = 11;
  for (int y = 0; y < h + 2 * r; y++) {
    P *p = base + (y + y0 - r) * W + x0 - r;
    int a = 0, b = 0, c = 0;
    for (int x = 0; x < 2 * r + 1; x++) {
      a += p[x].r;
      b += p[x].g;
      c += p[x].b;
    }
    for (int x = 0; x < w; x++) {
      sum[y][x][0] = a;
      sum[y][x][1] = b;
      sum[y][x][2] = c;
      auto q = p[x + 2 * r + 1];
      a += q.r - p[x].r;
      b += q.g - p[x].g;
      c += q.b - p[x].b;
    }
  }
  for (int x = 0; x < w; x++) {
    int a = 0, b = 0, c = 0;
    for (int y = 0; y < 2 * r + 1; y++) {
      a += sum[y][x][0];
      b += sum[y][x][1];
      c += sum[y][x][2];
    }
    for (int y = 0; y < h; y++) {
      auto q = title[y * w + x];
      auto &under = base[(y0 + y) * W + x + x0];
      if (q.a) {
        P blur = {B(a / 529), B(b / 529), B(c / 529), 255};
        auto v =
            blend(q, blend(blur, under, min(256, 2 * q.a)), q.a + (q.a >> 7));
        under = blend(v, under, alpha);
      }
      if (y + 1 < h) {
        a += sum[y + 23][x][0] - sum[y][x][0];
        b += sum[y + 23][x][1] - sum[y][x][1];
        c += sum[y + 23][x][2] - sum[y][x][2];
      }
    }
  }
}
int main(int argc, char **argv) {
  prepare();
  ifstream plan(argv[1]), sky("sky.bin", ios::binary);
  string file, old;
  int frame, cap, fade, ca, lastcap = -3, tw = 0, th = 0, lasttick = -1,
                            oldca = -1;
  auto ctx = sws_getContext(W, H, AV_PIX_FMT_RGBA, W, H, AV_PIX_FMT_YUV420P,
                            SWS_FAST_BILINEAR, nullptr, nullptr, nullptr);
  auto coeff = sws_getCoefficients(SWS_CS_ITU709);
  sws_setColorspaceDetails(ctx, coeff, 1, coeff, 0, 0, 65536, 65536);
  B *dst[] = {yuv, yuv + N, yuv + 5 * N / 4, nullptr};
  const B *src[] = {(B *)base, nullptr, nullptr, nullptr};
  int ds[] = {W, W / 2, W / 2, 0}, ss[] = {W * 4, 0, 0, 0};
  bool wasFade = false;
  while (plan >> frame >> file >> cap >> ca >> fade) {
    bool dirty = wasFade || fade || cap != lastcap || ca != oldca ||
                 file != old || lasttick != frame / 5;
    if (fade == 1)
      memcpy(prevPic, layer, sizeof layer);
    if (file != old) {
      int h = 0;
      int w = readpng(file, layer, N, h);
      if (w != W || h != H)
        throw runtime_error(file);
      old = file;
    }
    if (cap != lastcap && cap >= 0)
      tw = readpng("sub/" + to_string(cap) + ".png", title, 1550 * 140, th);
    if (lasttick != frame / 5) {
      lasttick = frame / 5;
      sky.seekg(lasttick * C);
      sky.read((char *)cells, C);
      if (!sky)
        throw runtime_error("sky");
      desktop();
    }
    if (dirty) {
      overlay(base, layer);
      if (fade) {
        int k = int(256 * ease(fade / 24.));
        for (int i = 0; i < N; i++) {
          auto p = prevPic[i];
          auto bg = p.a == 255 ? p : blend(p, canvas[i], p.a);
          base[i] = blend(base[i], bg, k);
        }
      }
      if (cap >= 0)
        glass(tw, th, ca);
      sws_scale(ctx, src, ss, 0, H, dst, ds);
    }
    if (fwrite(yuv, 1, 3 * N / 2, stdout) != 3 * N / 2)
      return 1;
    lastcap = cap;
    oldca = ca;
    wasFade = fade;
  }
  sws_freeContext(ctx);
}

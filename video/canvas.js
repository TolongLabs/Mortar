/* global document, Path2D, window, imgs */
const g = document.querySelector('canvas').getContext('2d')
g.imageSmoothingQuality = 'high'
const ease = (t, a, b) => {
  let r = Math.min(1, Math.max(0, (t - a) / (b - a)))
  return r * r * r * (10 + r * (-15 + 6 * r))
}
const mix = (a, b, r) => a + (b - a) * r
function path(t, arr) {
  for (let i = 1; i < arr.length; i++)
    if (t <= arr[i][0])
      return arr[i].slice(1).map((v, j) => mix(arr[i - 1][j + 1], v, ease(t, arr[i - 1][0], arr[i][0])))
  return arr.at(-1).slice(1)
}
const pulse = (t, a, b, c, d) => ease(t, a, b) * (1 - ease(t, c, d))
function rect(x, y, w, h, r, color) {
  g.beginPath()
  g.roundRect(x, y, w, h, r)
  if (color) {
    g.fillStyle = color
    g.fill()
  }
}
function shadow(b = 0, y = 0, c = '#17142926') {
  g.shadowColor = c
  g.shadowOffsetY = y
  g.shadowBlur = b
}
function label(s, x, y, size = 30, color = '#1b1a1f', weight = 500, align = 'center') {
  g.textAlign = align
  g.fillStyle = color
  g.font = weight + ' ' + size + 'px Inter'
  g.letterSpacing = -0.03 * size + 'px'
  g.fillText(s, x, y)
}
function pointer(x, y, press = 0) {
  g.save()
  g.translate(x, y)
  g.scale(1 - 0.16 * press, 1 - 0.16 * press)
  const p = new Path2D('M1 1L1 43L13 32L22 50L30 46L21 28L38 28Z')
  shadow(6, 3)
  g.fillStyle = '#161619'
  g.fill(p)
  shadow()
  g.lineWidth = 2
  g.strokeStyle = 'white'
  g.stroke(p)
  g.restore()
}
function mac(t, camera, plates, cursor, clicks = [], title = 'Mortar') {
  const [k, cx, cy] = path(t, camera),
    x = 960 - cx * k,
    y = 540 - cy * k
  g.save()
  g.translate(x, y)
  g.scale(k, k)
  for (const [b, o, c] of [
    [24, 9, '#19182720'],
    [4, 1, '#19182715']
  ]) {
    shadow(b * k, o * k, c)
    rect(0, -47, 1920, 1127, 24, '#fafafa')
  }
  shadow()
  rect(0, -47, 1920, 1127, 24)
  g.clip()
  ;['#ff6059', '#ffbd44', '#28c840'].forEach((c, i) => rect(24 + i * 28, -31, 17, 17, 9, c))
  label(title, 960, -15, 22, '#57565f', 550)
  g.save()
  rect(0, 0, 1920, 1080, 0)
  g.clip()
  for (const [start, id, d = 0.35] of plates)
    if (t >= start) {
      g.globalAlpha = start ? ease(t, start, start + d) : 1
      g.drawImage(imgs[id], 0, 0, 1920, 1080)
    }
  g.restore()
  g.restore()
  if (cursor) {
    const [u, v, a] = path(t, cursor)
    g.save()
    g.globalAlpha = a
    pointer(x + u * k, y + v * k, Math.max(0, ...clicks.map((at) => pulse(t, at - 0.1, at, at + 0.02, at + 0.14))))
    g.restore()
  }
}
const wide = [0.85, 960, 516.5]
const films = {}
films.onboard = (t) => {
  mac(
    t,
    [
      [0, ...wide],
      [8.06, ...wide],
      [9.16, 1.71, 960, 541],
      [10.1, 1.71, 960, 541],
      [11.27, 1.15, 960, 532],
      [17.4, 1.15, 960, 532],
      [18.48, 1.53, 960, 540],
      [19.65, 1.53, 960, 540],
      [20.7, ...wide]
    ],
    [
      [0, 1],
      [5.1, 2],
      [7.38, 3],
      [10.31, 4],
      [17.86, 5],
      [20, 6]
    ],
    [
      [0, 1050, 700, 0],
      [7.5, 1050, 700, 0],
      [8.36, 1050, 700, 1],
      [10, 1147, 648, 1],
      [10.26, 1147, 648, 1],
      [11.58, 1062, 753, 0],
      [16.3, 1110, 752, 0],
      [16.62, 1110, 752, 1],
      [17.45, 1239, 856, 1],
      [17.78, 1239, 856, 1],
      [19.33, 960, 590, 1],
      [19.97, 960, 590, 1],
      [20.56, 1012, 713, 0]
    ],
    [10.16, 17.65, 19.81]
  )
  const [x, y] = path(t, [
    [0, 1910, 810],
    [4.1, 1910, 810],
    [5.5, 1400, 638],
    [6.94, 1095, 579]
  ])
  g.save()
  g.globalAlpha = pulse(t, 3.9, 4.5, 6.96, 7.25)
  shadow(24, 9)
  rect(x + 23, y + 16, 398, 80, 18, 'white')
  shadow()
  rect(x + 43, y + 34, 65, 43, 9, '#207253')
  label('CSV', x + 75, y + 63, 22, 'white', 650)
  label('Booking Sheet · Gin', x + 127, y + 65, 28, '#212125', 550, 'left')
  pointer(x, y, pulse(t, 4, 4.3, 6.95, 7.09))
  g.restore()
}
window.draw = (key, t) => {
  g.clearRect(0, 0, 1920, 1080)
  g.save()
  films[key](t)
  g.restore()
}
films.draft = (t) => {
  mac(
    t,
    [
      [0, ...wide],
      [1, ...wide],
      [2.55, 1.76, 917, 815],
      [3.7, 1.76, 917, 815],
      [5.6, 1.68, 919, 410],
      [10.45, 1.68, 919, 410],
      [11.5, ...wide]
    ],
    [
      [0, 2],
      [1.63, 3],
      [3.64, 4],
      [10.42, 5]
    ],
    [
      [0, 1080, 780, 0],
      [2.61, 1080, 780, 0],
      [3.4, 1364, 980, 1],
      [3.54, 1364, 980, 1],
      [4.75, 1224, 735, 0],
      [9.1, 1192, 620, 0],
      [10.22, 1331, 544, 1],
      [10.55, 1331, 544, 1],
      [11.25, 1380, 600, 0]
    ],
    [3.5, 10.4]
  )
}
films.prepare = (t) => {
  mac(
    t,
    [
      [0, ...wide],
      [1.4, ...wide],
      [2.48, 1.55, 1370, 315],
      [2.82, 1.55, 1370, 315],
      [4.52, 1.52, 1118, 531],
      [7.22, 1.52, 1118, 531],
      [7.92, 1.72, 1095, 635],
      [8.86, ...wide]
    ],
    [
      [0, 1],
      [1.16, 2],
      [2.85, 4],
      [8, 6],
      [9.3, 8],
      [10.54, 10]
    ],
    [
      [0, 1200, 490, 0],
      [0.95, 1300, 435, 1],
      [1.31, 1300, 435, 1],
      [2.55, 1807, 247, 1],
      [2.84, 1807, 247, 1],
      [3.96, 1485, 416, 0],
      [7.25, 905, 724, 0],
      [7.91, 775, 794, 1],
      [8.1, 775, 794, 1],
      [9.22, 784, 228, 1],
      [9.43, 784, 228, 1],
      [10.39, 958, 923, 1],
      [10.56, 958, 923, 1],
      [10.98, 992, 923, 0]
    ],
    [1.1, 2.7, 7.95, 9.28, 10.45]
  )
  // Carry the six documents into their corresponding attachment chips.
  for (let i = 0; i < 6; i++) {
    const u = t - i * 0.075
    if (u < 2.78 || u > 4.52) continue
    const r = ease(u, 3.2, 4.49),
      [k, cx, cy] = path(t, [
        [2.82, 1.55, 1370, 315],
        [4.52, 1.52, 1118, 531]
      ])
    const x = mix(562 + 160 * i, 960 + ([746, 868, 989, 1085, 1241, 1420][i] - cx) * k, r)
    const y = mix(535, 540 + (732 - cy) * k, r) - 80 * Math.sin(r * Math.PI)
    g.save()
    g.translate(x, y)
    g.globalAlpha = pulse(u, 2.78, 3.16, 4.15, 4.5)
    g.scale(1 - 0.78 * r, 1 - 0.78 * r)
    shadow(22, 7)
    rect(-58, -77, 116, 154, 14, 'white')
    shadow()
    for (let j = 0; j < 3; j++) rect(-37, -48 + j * 16, j === 2 ? 49 : 74, 6, 3, '#d1d2d9')
    rect(-37, 11, 74, 40, 7, '#ed602e')
    label('PDF', 0, 39, 23, 'white', 680)
    g.restore()
  }
}
films.forecast = (t) => {
  mac(
    t,
    [
      [0, ...wide],
      [6, ...wide],
      [7.92, 1.72, 1120, 333],
      [12.6, 1.72, 1120, 333],
      [14.4, ...wide],
      [19.8, ...wide],
      [21.86, 1.75, 1115, 489],
      [26, 1.75, 1115, 489],
      [27.48, ...wide]
    ],
    [
      [0, 0],
      [6.82, 1],
      [13, 2]
    ],
    [
      [0, 1400, 510, 0],
      [12.6, 1400, 510, 0],
      [13.3, 1570, 312, 0]
    ]
  )
  if (t < 12.45 || t > 22) return
  const show = pulse(t, 12.45, 13.42, 20.4, 21.82),
    drop = ease(t, 14.2, 15.69),
    project = ease(t, 18.6, 20.28)
  g.save()
  g.globalAlpha = show
  g.translate(960, 520)
  g.scale(0.72 + 0.28 * show, 0.72 + 0.28 * show)
  shadow(52, 12)
  rect(-635, -339, 1270, 678, 36, '#fff')
  shadow()
  label('Unsigned Bookings', 0, -233, 44, '#2b2933', 610)
  for (let j = 0; j < 60; j++) {
    const x = -418 + 76 * (j % 12),
      y = -145 + 65 * Math.floor(j / 12)
    const grey = j >= 51,
      chosen = j < 22
    const stagger = j * 0.031
    const p = grey
      ? ease(t, 14 + (j - 51) * 0.065, 15.12 + (j - 51) * 0.065)
      : chosen
        ? ease(t, 18.52 + stagger, 19.52 + stagger)
        : 0
    rect(
      x - 23,
      y - 22 + p * (grey ? 23 : chosen ? -6 : 0),
      46,
      44,
      10,
      grey && p > 0.35 ? '#e6e5e9' : chosen && p > 0.25 ? '#ec682e' : '#b8b3df'
    )
  }
  for (const [text, alpha] of [
    ['60 Waiting', 1 - drop],
    ['51 Within 30 Days', drop - project],
    ['22 Expected By Day 30', project]
  ]) {
    g.globalAlpha = alpha * show
    label(text, 0, 256, 57, '#211f29', 650)
  }
  g.restore()
}
films.scenario = (t) => {
  mac(
    t,
    [
      [0, ...wide],
      [0.4, ...wide],
      [1.65, 1.48, 1118, 790],
      [3, 1.48, 1118, 790],
      [4.9, 1.65, 1123, 505],
      [9.7, 1.65, 1123, 505],
      [10.45, ...wide],
      [10.9, ...wide],
      [11.98, 1.77, 1125, 496],
      [17.8, 1.77, 1125, 496],
      [19.85, ...wide]
    ],
    [
      [0, 2],
      [0.68, 3],
      [3.05, 4],
      [10.04, 5],
      [10.98, 6],
      ...[15.15, 15.49, 15.79, 16.13].map((at, j) => [at - 0.09, 7 + j, 0.19]),
      [17.02, 11]
    ],
    [
      [0, 1100, 671, 0],
      [13.5, 1100, 671, 0],
      [14.56, 959, 427, 1],
      [16.72, 1019.44, 427, 1],
      [16.98, 1019.44, 427, 1],
      [17.76, 1110, 488, 0]
    ],
    [14.56, 16.96]
  )
  const a = pulse(t, 17.88, 19.65, 20.05, 21.53)
  if (a > 0) {
    g.save()
    g.globalAlpha = a
    g.translate(mix(645, 953, a), mix(320, 492, a) + 5 * ease(t, 19, 21))
    g.scale(0.45 + 0.55 * a, 0.45 + 0.55 * a)
    shadow(42, 10)
    rect(-530, -177, 1060, 354, 36, 'white')
    shadow()
    label('February To April', 0, -90, 38, '#656573', 550)
    label('58', -251, 53, 115, '#777585', 630)
    label('→', -12, 44, 84, '#908f98')
    label('70', 228, 53, 115, '#de551a', 660)
    label('12 More Signings At A 20% Faster Pace', 0, 125, 32, '#292931', 570)
    g.restore()
  }
}
films.waiting = (t) => {
  mac(
    t,
    [
      [0, ...wide],
      [0.24, ...wide],
      [1.46, 1.5, 1115, 800],
      [4, 1.5, 1115, 800],
      [6.28, 1.73, 1126, 523],
      [11, 1.73, 1126, 523],
      [12.34, 1.41, 1116, 782],
      [12.65, 1.41, 1116, 782],
      [13.75, 1.72, 1116, 350]
    ],
    [
      [0, 11],
      [0.56, 12],
      [4.37, 13],
      [11.5, 14],
      [12.6, 15]
    ],
    [
      [0, 1344, 950, 0],
      [12.52, 1344, 950, 0],
      [13.74, 707, 315, 1]
    ]
  )
}

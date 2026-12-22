/**
 * The 14 balcony bays of the facade photo, one floor at a time from the street up and left to right along each
 * floor's slope. Points are pixels in a 1774 by 886 copy of the photo; dusk, unlit and night share its framing.
 */
const FLOORS: [number, number][][][] = [
  [
    [
      [880, 886],
      [1008, 819],
      [1009, 886]
    ],
    [
      [1009, 834],
      [1442, 592],
      [1445, 619],
      [1464, 632],
      [1465, 886],
      [1010, 886]
    ],
    [
      [1502, 610],
      [1774, 443],
      [1774, 786],
      [1556, 886],
      [1506, 886]
    ]
  ],
  [
    [
      [597, 727],
      [756, 629],
      [748, 886],
      [642, 886],
      [646, 734]
    ],
    [
      [763, 621],
      [1011, 467],
      [1011, 781],
      [812, 886],
      [759, 886]
    ],
    [
      [1016, 465],
      [1414, 217],
      [1421, 241],
      [1452, 255],
      [1455, 549],
      [1014, 786]
    ],
    [
      [1490, 229],
      [1774, 87],
      [1774, 382],
      [1501, 530]
    ]
  ],
  [
    [
      [624, 419],
      [769, 325],
      [761, 601],
      [674, 655],
      [676, 431]
    ],
    [
      [775, 314],
      [1017, 147],
      [1017, 435],
      [769, 587]
    ],
    [
      [1023, 140],
      [1249, 0],
      [1426, 0],
      [1432, 169],
      [1021, 426]
    ],
    [
      [1527, 0],
      [1722, 0],
      [1531, 121]
    ]
  ],
  [
    [
      [719, 162],
      [777, 141],
      [773, 295],
      [716, 332],
      [708, 236]
    ],
    [
      [784, 75],
      [927, 0],
      [1021, 0],
      [1021, 110],
      [781, 278]
    ],
    [
      [1027, 0],
      [1190, 0],
      [1029, 103]
    ]
  ]
]
const WIDTH = 1774
const HEIGHT = 886

const percent = (part: number, whole: number) => `${((part / whole) * 100).toFixed(3)}%`

/** Places one bay over the plate and cuts the same bay out of the night photo behind it. */
function place(points: [number, number][]) {
  const xs = points.map(([x]) => x)
  const ys = points.map(([, y]) => y)
  const [left, top] = [Math.min(...xs), Math.min(...ys)]
  const [width, height] = [Math.max(...xs) - left, Math.max(...ys) - top]
  return {
    left: percent(left, WIDTH),
    top: percent(top, HEIGHT),
    width: percent(width, WIDTH),
    height: percent(height, HEIGHT),
    backgroundSize: `${percent(WIDTH, width)} ${percent(HEIGHT, height)}`,
    backgroundPosition: `${percent(left, WIDTH - width)} ${percent(top, HEIGHT - height)}`,
    clipPath: `polygon(${points.map(([x, y]) => `${percent(x - left, width)} ${percent(y - top, height)}`).join(', ')})`
  }
}

export const BAYS = FLOORS.flatMap((floor, index) => floor.map((points) => ({ floor: index, style: place(points) })))

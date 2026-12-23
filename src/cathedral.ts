import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Bulbs } from './lights'

// Proportions follow the golden cathedral inside the egg (1 model unit = 20 m),
// so the LED version lands exactly on top of it before the egg dissolves.
const TOWER = { x: 11.5, z: 6, width: 8.9, depth: 12.6, height: 33.2, spire: 47.6 }
const NAVE = { half: 7.7, front: 11.9, back: -62, wall: 22.9, ridge: 31.2 }
const TRANSEPT = { reach: 21, front: -30, back: -45, wall: 22.9, ridge: 31.2 }

const linear = (hex: string, gain: number): T.Color => new T.Color(hex).multiplyScalar(gain)
const strands = [
  linear('#2b3dff', 2.3), linear('#2b3dff', 2.3), linear('#3f63ff', 1.9), linear('#12c878', 1.35), linear('#19d592', 1.3),
  linear('#7b43ff', 2), linear('#7b43ff', 2), linear('#9d6bff', 1.5), linear('#4fd2ff', 1.2), linear('#ff9348', .9),
]
const icy = linear('#a9ddff', 1.7), pearl = linear('#fff1d2', 1.9), gold = linear('#ffc45a', 2.2)
const pick = <V>(list: readonly V[]): V => list[Math.floor(Math.random() * list.length)]

export function hangCathedral(bulbs: Bulbs, density: number): void {
  const across = .44 / Math.sqrt(density), along = .3 / Math.sqrt(density)
  // A curtain is a set of vertical strings between a bottom and a top edge.
  const curtain = (from: T.Vector3, to: T.Vector3, top: (f: number) => number, bottom = 0): void => {
    const count = Math.max(2, Math.round(from.distanceTo(to) / across))
    let color = pick(strands), run = 0
    for (let i = 0; i <= count; i++) {
      const f = i / count, height = top(f)
      if (run-- <= 0) { color = pick(strands); run = Math.floor(Math.random() * 4) }
      const strand = i * .23 + Math.random() * .8
      for (let y = bottom + Math.random() * along; y < height; y += along * (.82 + Math.random() * .36)) {
        bulbs.add(from.x + (to.x - from.x) * f + (Math.random() - .5) * .09, y,
          from.z + (to.z - from.z) * f + (Math.random() - .5) * .09, color, .25, strand)
      }
    }
  }
  const string = (points: T.Vector3[], color: T.Color, gap = .32, size = .24): void => {
    for (let i = 1; i < points.length; i++) {
      const steps = Math.max(1, Math.round(points[i - 1].distanceTo(points[i]) / gap))
      for (let j = 0; j < steps; j++) {
        const p = points[i - 1].clone().lerp(points[i], j / steps)
        bulbs.add(p.x, p.y, p.z, color, size, p.y * .3, true)
      }
    }
  }
  const v = (x: number, y: number, z: number): T.Vector3 => new T.Vector3(x, y, z)
  const arc = (cx: number, cy: number, r: number, a: number, b: number, place: (u: number, y: number) => T.Vector3): T.Vector3[] =>
    Array.from({ length: 33 }, (_, i) => { const t = a + (b - a) * i / 32; return place(cx + r * Math.cos(t), cy + r * Math.sin(t)) })

  for (const sign of [-1, 1]) {
    const x0 = sign * TOWER.x - TOWER.width / 2, x1 = x0 + TOWER.width
    const z0 = TOWER.z - TOWER.depth / 2, z1 = z0 + TOWER.depth
    const corners = [v(x0, 0, z1), v(x1, 0, z1), v(x1, 0, z0), v(x0, 0, z0)]
    corners.forEach((corner, i) => {
      const next = corners[(i + 1) % 4]
      curtain(corner, next, () => TOWER.height)
      string([corner.clone(), corner.clone().setY(TOWER.height)], icy, .36, .22)
      for (const y of [12.3, 23.1, TOWER.height]) string([corner.clone().setY(y), next.clone().setY(y)], icy, .4, .2)
      // Spires: strings converge on the cross.
      const apex = v(sign * TOWER.x, TOWER.spire, TOWER.z)
      const sides = Math.round(13 * Math.sqrt(density))
      for (let j = 0; j < sides; j++) {
        const foot = corner.clone().lerp(next, j / sides).setY(TOWER.height)
        string([foot, apex], j === 0 ? icy : pick(strands), along * 1.1, j === 0 ? .3 : .25)
      }
    })
    string([v(sign * TOWER.x, TOWER.spire, TOWER.z), v(sign * TOWER.x, 51.4, TOWER.z)], pearl, .2, .34)
    string([v(sign * TOWER.x - 1.3, 49.9, TOWER.z), v(sign * TOWER.x + 1.3, 49.9, TOWER.z)], pearl, .2, .34)
    const faceZ = z1 + .25
    for (const u of [-1.6, 1.6]) for (const base of [13.8, 24.3]) {
      string(arc(sign * TOWER.x + u, base + 5.2, 1.15, 0, Math.PI, (x, y) => v(x, y, faceZ)), pearl, .26, .2)
      for (const e of [-1.15, 1.15]) string([v(sign * TOWER.x + u + e, base, faceZ), v(sign * TOWER.x + u + e, base + 5.2, faceZ)], pearl, .3, .18)
    }
    string(arc(sign * TOWER.x, 6.9, 2.5, 0, Math.PI, (x, y) => v(x, y, faceZ)), gold, .24, .24)
  }

  const gable = (half: number, wall: number, ridge: number) => (f: number): number => wall + (ridge - wall) * (1 - Math.abs(f * 2 - 1)) + half * 0
  const frontTop = gable(NAVE.half, NAVE.wall, NAVE.ridge)
  curtain(v(-NAVE.half, 0, NAVE.front), v(NAVE.half, 0, NAVE.front), frontTop)
  string([v(-NAVE.half, NAVE.wall, 12.2), v(0, NAVE.ridge, 12.2), v(NAVE.half, NAVE.wall, 12.2)], icy, .28, .26)
  for (const [r, color] of [[4.4, pearl], [3.7, gold], [1.1, gold]] as const)
    string(arc(0, 18, r, 0, Math.PI * 2, (x, y) => v(x, y, 12.4)), color, .24, .24)
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6
    string([v(1.1 * Math.cos(a), 18 + 1.1 * Math.sin(a), 12.4), v(3.7 * Math.cos(a), 18 + 3.7 * Math.sin(a), 12.4)], pearl, .3, .19)
  }
  string(arc(0, 7, 4, 0, Math.PI, (x, y) => v(x, y, 12.5)), gold, .22, .27)

  for (const sign of [-1, 1]) {
    const wall = sign * (NAVE.half + .2)
    curtain(v(wall, 0, -1), v(wall, 0, TRANSEPT.front), () => NAVE.wall)
    curtain(v(wall, 0, TRANSEPT.back), v(wall, 0, NAVE.back), () => NAVE.wall)
    const aisle = sign * 13
    curtain(v(aisle, 0, -1), v(aisle, 0, TRANSEPT.front), () => 12)
    curtain(v(aisle, 0, TRANSEPT.back), v(aisle, 0, NAVE.back + 6), () => 12)
    for (const [y, x] of [[12, aisle], [NAVE.wall, wall]] as const) string([v(x, y, -1), v(x, y, NAVE.back)], icy, .4, .26)
    for (let z = NAVE.back; z < 0; z += across * 1.35)
      string([v(wall, NAVE.wall, z), v(0, NAVE.ridge, z)], pick(strands), along * 1.6, .25)
    for (let z = -6; z > NAVE.back + 6; z -= 5.4) {
      if (z < TRANSEPT.front + 2 && z > TRANSEPT.back - 2) continue
      string(arc(z, 7.6, 1.3, 0, Math.PI, (u, y) => v(aisle + sign * .25, y, u)), pearl, .28, .2)
    }
    const end = sign * TRANSEPT.reach
    curtain(v(end, 0, TRANSEPT.front), v(end, 0, TRANSEPT.back), gable(7.5, TRANSEPT.wall, TRANSEPT.ridge))
    for (const z of [TRANSEPT.front, TRANSEPT.back]) curtain(v(end, 0, z), v(wall, 0, z), () => TRANSEPT.wall)
    const mid = (TRANSEPT.front + TRANSEPT.back) / 2, face = end + sign * .3
    string([v(face, TRANSEPT.wall, TRANSEPT.front), v(face, TRANSEPT.ridge, mid), v(face, TRANSEPT.wall, TRANSEPT.back)], icy, .28, .28)
    for (const [r, color] of [[4.3, pearl], [3.5, gold], [1.2, gold]] as const)
      string(arc(mid, 20, r, 0, Math.PI * 2, (u, y) => v(face, y, u)), color, .26, .24)
    for (const eave of [TRANSEPT.front, TRANSEPT.back]) for (let x = NAVE.half; x < TRANSEPT.reach; x += across * 1.35)
      string([v(sign * x, TRANSEPT.wall, eave), v(sign * x, TRANSEPT.ridge, mid)], pick(strands), along * 1.6, .25)
    string([v(sign * NAVE.half, TRANSEPT.ridge, mid), v(end, TRANSEPT.ridge, mid)], icy, .32, .28)
    for (const u of [-3.4, 3.4]) string(arc(mid + u, 6.4, 2.6, 0, Math.PI, (w, y) => v(face, y, w)), pearl, .26, .24)
  }
  string([v(0, NAVE.ridge, 11), v(0, NAVE.ridge, NAVE.back)], icy, .36, .3)
  const apse = arc(0, 0, NAVE.half, Math.PI, Math.PI * 2, (x, z) => v(x, 0, NAVE.back + z))
  for (let i = 1; i < apse.length; i++) curtain(apse[i - 1], apse[i], () => 21)

  // The small white crown between the two spires.
  for (let i = 0; i < 170 * density; i++)
    bulbs.add((Math.random() - .5) * 11, 32.4 + Math.random() ** 2 * 5.5, 9.5 + Math.random() * 2, pearl, .26)

  // Low fence of white bulbs around the lawn.
  const fence = [[-32, 30], [32, 30], [32, -74], [-32, -74], [-32, 30]].map(([x, z]) => v(x, 2.7, z))
  string(fence, linear('#dff4ff', 2.2), .3, .3)
  string(fence.map(p => p.clone().setY(2.1)), linear('#79c9ff', 1.2), .5, .22)
}

export function solidCathedral(): T.BufferGeometry {
  const box = (w: number, h: number, d: number, x: number, z: number): T.BufferGeometry =>
    new T.BoxGeometry(w, h, d).translate(x, h / 2, z).toNonIndexed()
  const roof = (half: number, length: number): T.BufferGeometry => {
    const shape = new T.Shape([new T.Vector2(-half, 0), new T.Vector2(half, 0), new T.Vector2(0, NAVE.ridge - NAVE.wall)])
    return new T.ExtrudeGeometry(shape, { depth: length, bevelEnabled: false })
  }
  const parts: T.BufferGeometry[] = []
  for (const sign of [-1, 1]) {
    parts.push(box(TOWER.width - .5, TOWER.height, TOWER.depth - .5, sign * TOWER.x, TOWER.z))
    parts.push(new T.ConeGeometry(5.9, TOWER.spire - TOWER.height, 4).rotateY(Math.PI / 4)
      .translate(sign * TOWER.x, (TOWER.spire + TOWER.height) / 2, TOWER.z).toNonIndexed())
  }
  parts.push(box(NAVE.half * 2 - .3, NAVE.wall, NAVE.front - NAVE.back - .4, 0, (NAVE.front + NAVE.back) / 2))
  parts.push(box(25.6, 11.8, 60, 0, -31))
  parts.push(box(TRANSEPT.reach * 2 - .5, TRANSEPT.wall, 14.6, 0, -37.5))
  parts.push(roof(NAVE.half - .3, NAVE.front - NAVE.back - .4).translate(0, NAVE.wall - .2, NAVE.back + .2))
  parts.push(roof(7.2, TRANSEPT.reach * 2 - .5).rotateY(Math.PI / 2).translate(-TRANSEPT.reach + .25, TRANSEPT.wall - .2, -37.5))
  const merged = mergeGeometries(parts.map(part => { part.deleteAttribute('uv'); return part }))
  if (!merged) throw new Error('Could not merge the cathedral geometry')
  return merged
}

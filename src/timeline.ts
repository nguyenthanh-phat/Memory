import * as T from 'three'
import { phase, pose } from './motion'
import { stations as places } from './story'

// Story position `s` counts stops: 0 closed egg, 1 close-up, 2 open egg,
// 3.. one stop per memory, then the swarm of all photos, then the closed egg.
export const FIRST_MEMORY = 3
export const LAST_MEMORY = FIRST_MEMORY + places.length - 1
export const SWARM = LAST_MEMORY + 1
export const CLOSED = SWARM + 1
export const STOP_COUNT = CLOSED + 1

// Scroll distance per segment in viewport heights. The opening and the photo
// spacing match the original piece, so the wheel has the same weight.
const CLOSE_UP = .37
const lengths = Array.from({ length: STOP_COUNT - 1 }, (_, i) =>
  i === 0 ? 4 * CLOSE_UP : i === 1 ? 4 * (1 - CLOSE_UP) : i === 2 ? 3.4 : i === SWARM - 1 ? 3 : i === CLOSED - 1 ? 2.8 : .98)
const marks = lengths.reduce<number[]>((sum, length) => [...sum, sum[sum.length - 1] + length], [0])
export const totalLength = marks[marks.length - 1]

export const stopToScroll = (stop: number): number => {
  const i = Math.min(Math.floor(stop), STOP_COUNT - 2)
  return (marks[i] + (stop - i) * lengths[i]) / totalLength
}
export const scrollToStop = (progress: number): number => {
  const x = progress * totalLength
  if (x >= totalLength) return STOP_COUNT - 1
  const i = Math.max(0, marks.findIndex(mark => mark > x) - 1)
  return i + (x - marks[i]) / lengths[i]
}

// Slow down a little at each photo without ever stopping. The slope is equal on
// both sides of every stop, so wheel input never produces a jolt.
const CRUISE = .5
export const ease = (s: number): number => {
  const i = Math.floor(s), f = s - i
  if (i < FIRST_MEMORY || i >= LAST_MEMORY) return s
  const enter = i === FIRST_MEMORY ? 0 : CRUISE, leave = i === LAST_MEMORY - 1 ? 0 : CRUISE
  const a = f * f, b = a * f
  return i + (b - 2 * a + f) * enter + (3 * a - 2 * b) + (b - a) * leave
}

interface Key { position: T.Vector3; yaw: number; pitch: number; quaternion: T.Quaternion; fov: number }
export interface View { position: T.Vector3; quaternion: T.Quaternion; fov: number; shiftX: number; shiftY: number }

type Triple = [number, number, number]
// Where each memory was taken around the cathedral, in metres. The facade
// faces +z; the Post Office stands across the street on the +x side.
const walk: { from: Triple; to: Triple }[] = [
  { from: [4, 3.2, 150], to: [0, 21, 0] },
  { from: [34, 3.2, 124], to: [0, 20, 0] },
  { from: [62, 3.4, 106], to: [0, 18, -10] },
  { from: [68, 4, 66], to: [0, 19, -10] },
  { from: [101, 3.6, 22], to: [165, 11, 10] },
  { from: [118, 3.3, 14], to: [165, 11, 10] },
  { from: [106, 3.2, -16], to: [165, 11, 8] },
  { from: [32, 3.1, 66], to: [0, 25, 0] },
  { from: [12, 3.1, 56], to: [0, 22, 0] },
  { from: [-10, 3.2, 62], to: [0, 22, 0] },
  { from: [-56, 3.3, 34], to: [0, 16, -16] },
  { from: [-40, 3.2, 66], to: [0, 20, 0] },
  { from: [-24, 3.3, 112], to: [0, 22, 0] },
  { from: [4, 3.6, 134], to: [0, 21, 0] },
]
if (walk.length !== places.length) throw new Error(`Camera walk has ${walk.length} stops for ${places.length} stations`)

export const openingTime = (s: number): number => s <= 1 ? CLOSE_UP * s : Math.min(1, CLOSE_UP + (1 - CLOSE_UP) * (s - 1))

/** Metres per model unit: the egg on its table, and the egg once we stand inside it. */
export const EGG_SCALE = 20, INNER_SCALE = 125
const UNIT = EGG_SCALE, DROP = -50.6
const aim = (from: T.Vector3, to: T.Vector3): { yaw: number; pitch: number } => {
  const x = to.x - from.x, y = to.y - from.y, z = to.z - from.z
  return { yaw: Math.atan2(-x, -z), pitch: Math.atan2(y, Math.hypot(x, z)) }
}

export function buildCamera(aspect: number) {
  const mobile = aspect < .8
  const cityFov = mobile ? 60 : 42
  const halfWidth = Math.atan(Math.tan(T.MathUtils.degToRad(cityFov / 2)) * aspect)
  const euler = new T.Euler(0, 0, 0, 'YXZ')
  const makeKey = (position: T.Vector3, yaw: number, pitch: number, fov: number): Key =>
    ({ position, yaw, pitch, fov, quaternion: new T.Quaternion().setFromEuler(euler.set(pitch, yaw, 0)) })

  // The original camera move for opening the egg, evaluated continuously.
  const opening = (t: number): Key => {
    const { near, turn } = pose(t)
    const range = Math.max(9.75, (4.1 + 2.6 * turn) / aspect) * (1 - near * (mobile ? .16 : .34))
    const position = new T.Vector3(0, 4.4 + 2.7 * turn, 15), target = new T.Vector3(.74 * turn, 3.54 + .3 * near, -.45 * turn)
    for (const v of [position, target]) { v.multiplyScalar(UNIT); v.y += DROP }
    const { yaw, pitch } = aim(position, target)
    return makeKey(position, yaw, pitch, T.MathUtils.radToDeg(2 * Math.atan(range / 30)))
  }
  const stations: Key[] = walk.map(({ from, to }) => {
    const position = new T.Vector3(...from), { yaw, pitch } = aim(position, new T.Vector3(...to))
    return makeKey(position, yaw - (mobile ? 0 : halfWidth * .27), pitch, cityFov)
  })
  // Keep yaw continuous, so turning never takes the long way round.
  stations.forEach((station, i) => {
    const previous = i ? stations[i - 1].yaw : 0
    station.yaw = previous + Math.atan2(Math.sin(station.yaw - previous), Math.cos(station.yaw - previous))
  })
  const closed = opening(0), opened = opening(1)
  // Wide view of the open egg with every photo circling around it.
  const farewell = ((): Key => {
    const position = new T.Vector3(0, mobile ? 62 : 86, 330), { yaw, pitch } = aim(position, new T.Vector3(0, 24, 0))
    return makeKey(position, yaw, pitch, T.MathUtils.radToDeg(2 * Math.atan(Math.max(118, 74 / aspect) / 330)))
  })()

  const spline = (a: number, b: number, c: number, d: number, t: number): number =>
    b + .5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
  const write = (view: View, x: number, y: number, z: number, yaw: number, pitch: number, fov: number): void => {
    view.position.set(x, y, z); view.quaternion.setFromEuler(euler.set(pitch, yaw, 0)); view.fov = fov
  }
  const between = (view: View, a: Key, b: Key, f: number): void => {
    const mix = (from: number, to: number): number => T.MathUtils.lerp(from, to, f)
    write(view, mix(a.position.x, b.position.x), mix(a.position.y, b.position.y), mix(a.position.z, b.position.z), mix(a.yaw, b.yaw), mix(a.pitch, b.pitch), mix(a.fov, b.fov))
  }

  const sample = (s: number, view: View): void => {
    // Only the first frame leaves room for the title.
    const title = 1 - phase(s, .05, .85)
    view.shiftX = mobile ? 0 : .15 * title; view.shiftY = mobile ? .075 * title : 0
    if (s <= 2) {
      between(view, opening(openingTime(s)), closed, 0)
      if (mobile) view.fov *= 1 + .14 * title
      return
    }
    if (s <= FIRST_MEMORY) return between(view, opened, stations[0], phase(s, 2, FIRST_MEMORY))
    if (s >= SWARM) return between(view, farewell, closed, phase(s, SWARM + .3, CLOSED))
    if (s >= LAST_MEMORY) return between(view, stations[stations.length - 1], farewell, phase(s, LAST_MEMORY, SWARM - .1))
    const i = Math.floor(s) - FIRST_MEMORY, f = s - Math.floor(s)
    const b = stations[i], c = stations[i + 1], a = stations[i - 1] ?? b, d = stations[i + 2] ?? c
    const curve = (read: (key: Key) => number): number => spline(read(a), read(b), read(c), read(d), f)
    write(view, curve(k => k.position.x), curve(k => k.position.y), curve(k => k.position.z), curve(k => k.yaw), curve(k => k.pitch), cityFov)
  }
  return { sample, station: (memory: number): Key => stations[memory], mobile }
}
export type CameraPath = ReturnType<typeof buildCamera>

// Every scene-wide change in one place. The shell never disappears: we shrink
// into the open egg, the lid closes above us, the walk happens inside, and the
// same steps run backwards before the egg is shut again.
export interface Cues {
  hinge: number; shellScale: number; inside: number; gilding: number; lights: number; ground: number
  city: number; vault: number; swarmRise: number; swarmGather: number; shine: number
}
export const cues = (s: number): Cues => {
  const out = s - LAST_MEMORY, back = s - SWARM
  const inside = phase(s, 2.3, 2.84) * (1 - phase(out, .3, .74))
  // The lid moves over the lower half of the hinge range, see hinge.ts.
  const lid = phase(s, 2.66, 2.95) * (1 - phase(out, .1, .42))
  return {
    hinge: s < 2 ? openingTime(s) : back > 0 ? 1 - .5 * phase(back, .45, .97) : 1 - .5 * lid,
    shellScale: EGG_SCALE * (INNER_SCALE / EGG_SCALE) ** inside, inside,
    gilding: phase(s, 2.08, 2.32) * (1 - phase(out, .76, .96)),
    lights: phase(s, 1.96, 2.4) * (1 - phase(back, .16, .42)),
    ground: phase(s, 2.2, 2.42) * (1 - phase(out, .66, .82)),
    city: phase(s, 2.36, 2.95) * (1 - phase(out, .32, .72)),
    vault: phase(s, 2.9, 3) * (1 - phase(out, .06, .14)),
    swarmRise: phase(out, .66, 1), swarmGather: phase(back, .1, .56),
    shine: pose(openingTime(s)).shine * (1 - phase(back, .62, .94)),
  }
}

import '@fontsource/old-standard-tt/400.css'
import './style.css'
import * as T from 'three'
import { createAtmosphere } from './atmosphere'
import { createCity } from './city'
import { byId } from './dom'
import { createEgg } from './egg'
import { createLightbox } from './lightbox'
import { createMusic } from './music'
import { createNavigation } from './navigation'
import { phase } from './motion'
import { createPhotos } from './photos'
import { createFullPost, createLitePost, type Detail } from './post'
import { InputMotion } from './scroll'
import { libraryIndex, stations } from './story'
import { createSwarm } from './swarm'
import { createVault } from './vault'
import { buildCamera, CLOSED, cues, ease, FIRST_MEMORY, LAST_MEMORY, scrollToStop, STOP_COUNT, stopToScroll, SWARM, totalLength, type View } from './timeline'

const MOTION_KEY = 'jade23.motion', LIGHTEST_KEY = 'jade23.lightest'
const clamp = (x: number): number => Math.max(0, Math.min(1, x))

// Android hides its address bar while scrolling, which changes the window height
// again and again. The scene keeps the tallest size and only follows the width.
const viewport = { width: 1, height: 1, range: 1 }
const measure = (): boolean => {
  const touch = matchMedia('(pointer: coarse)').matches
  if (touch && viewport.width === innerWidth && Math.abs(innerHeight - viewport.height) < 180) return false
  const probe = document.createElement('div'); probe.style.cssText = 'position:fixed;top:0;height:100lvh;width:0;visibility:hidden'
  document.body.append(probe)
  viewport.width = innerWidth; viewport.height = touch ? Math.max(innerHeight, probe.offsetHeight) : innerHeight
  probe.remove()
  viewport.range = Math.max(1, document.body.scrollHeight - viewport.height)
  return true
}
const range = (): number => viewport.range
const scrollProgress = (): number => clamp(scrollY / range())

function readMotion(): boolean {
  try {
    const saved = localStorage.getItem(MOTION_KEY)
    if (saved) return saved === 'reduce'
  } catch { /* private mode: fall back to the system setting */ }
  return matchMedia('(prefers-reduced-motion: reduce)').matches
}

const loadScreen = byId('load', HTMLDivElement)
const fail = (error: unknown): void => {
  console.error(error)
  loadScreen.classList.remove('done'); loadScreen.classList.add('failed')
  loadScreen.textContent = 'Không mở được cảnh 3D. Hãy tải lại trang, hoặc dùng Chrome hay Edge bản mới.'
}

async function start(): Promise<void> {
  document.body.style.height = `${100 + totalLength * 100}svh`
  measure()
  let reduced = readMotion(), current = 0
  const music = createMusic(), lightbox = createLightbox(active => music.duck(active))

  // ---- film mode: the page scrolls itself, pausing on every stop ----
  const film = { on: false, stop: 0, elapsed: 0, from: 0, travel: 0 }
  const filmButton = byId('film', HTMLButtonElement), soundButton = byId('sound', HTMLButtonElement), motionButton = byId('motion', HTMLButtonElement)
  const label = (button: HTMLButtonElement, pressed: boolean, text: string): void => {
    button.setAttribute('aria-pressed', String(pressed)); button.ariaLabel = text
  }
  const setFilm = (on: boolean): void => {
    film.on = on; film.elapsed = film.travel = 0; film.stop = film.from = scrollToStop(scrollProgress())
    if (on && film.stop > STOP_COUNT - 1.05) { film.stop = film.from = 0; scrollTo({ top: 0, behavior: 'instant' }) }
    label(filmButton, on, on ? 'Dừng tự chạy' : 'Tự chạy như phim')
  }
  const toggleSound = (on: boolean): void => {
    label(soundButton, on, on ? 'Tắt nhạc' : 'Bật nhạc')
    const change = async (): Promise<void> => {
      try { await (on ? music.start() : music.stop()) } catch (error) { console.error(error); label(soundButton, false, 'Bật nhạc') }
    }
    void change()
  }
  const labelMotion = (): void => label(motionButton, !reduced, reduced ? 'Bật chuyển động' : 'Giảm chuyển động')
  const go = (stop: number): void => {
    setFilm(false)
    scrollTo({ top: stopToScroll(Math.max(0, Math.min(STOP_COUNT - 1, stop))) * range(), behavior: 'smooth' })
  }
  label(filmButton, false, 'Tự chạy như phim'); label(soundButton, false, 'Bật nhạc'); labelMotion()
  filmButton.onclick = () => { setFilm(!film.on); if (film.on && !music.playing) toggleSound(true) }
  soundButton.onclick = () => toggleSound(!music.playing)
  motionButton.onclick = () => {
    reduced = !reduced; labelMotion()
    try { localStorage.setItem(MOTION_KEY, reduced ? 'reduce' : 'smooth') } catch { /* not persisted */ }
  }
  for (const event of ['wheel', 'touchmove'] as const)
    addEventListener(event, () => { if (film.on && !lightbox.open) setFilm(false) }, { passive: true })
  const navigation = createNavigation(go)
  const back = byId('back', HTMLButtonElement), next = byId('next', HTMLButtonElement)
  back.onclick = () => go(current - 1); next.onclick = () => go(current + 1)
  addEventListener('keydown', event => {
    if (lightbox.open) return
    const station = stations[current - FIRST_MEMORY]
    if (event.key === 'ArrowRight') go(current + 1)
    else if (event.key === 'ArrowLeft') go(current - 1)
    else if (event.key === 'Enter' && event.target === document.body && station) lightbox.show(libraryIndex(station.photos[0]))
    else if (film.on && ['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' '].includes(event.key)) setFilm(false)
  })

  // ---- renderer ----
  const canvas = byId('stage', HTMLCanvasElement)
  const mobile = Math.min(innerWidth, innerHeight) < 600 || matchMedia('(pointer: coarse)').matches
  const renderer = new T.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance' })
  renderer.toneMapping = T.NeutralToneMapping; renderer.toneMappingExposure = 1.06
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(36, 1, .8, 3400)
  const overlay = mobile ? new T.Scene() : scene
  // A phone that runs out of graphics memory drops the picture: start again, lighter.
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault()
    if (sessionStorage.getItem(LIGHTEST_KEY)) return fail(new Error('WebGL context lost twice'))
    sessionStorage.setItem(LIGHTEST_KEY, '1'); location.reload()
  })
  const report = (message: string): void => console.error(message)
  const [egg] = await Promise.all([createEgg(scene, renderer, mobile), document.fonts.load('40px "Old Standard TT"')])
  const city = createCity(scene, renderer, mobile), atmosphere = createAtmosphere(scene, mobile)
  const vault = createVault(scene, renderer, mobile)
  const photos = createPhotos(overlay, renderer, mobile, report), swarm = createSwarm(scene, renderer, mobile, report)

  await Promise.all([photos.preload(), swarm.preload()])

  // Detail levels, from the strongest device to the weakest. The right one is
  // measured behind the loading screen, never by stuttering in front of the viewer.
  const levels: Detail[] = mobile ? [
    { scene: 1.5, canvas: 2, samples: 4, bulbs: 1, mirror: 0, bloom: 1 },
    { scene: 1.15, canvas: 2, samples: 4, bulbs: .75, mirror: 0, bloom: 1 },
    { scene: .9, canvas: 1.6, samples: 4, bulbs: .55, mirror: 0, bloom: 1 },
    { scene: .7, canvas: 1.4, samples: 0, bulbs: .45, mirror: 0, bloom: 1 },
  ] : [
    { scene: 1.65, canvas: 1.65, samples: 4, bulbs: 1, mirror: 1024, bloom: 1 },
    { scene: 1.25, canvas: 1.25, samples: 4, bulbs: .7, mirror: 512, bloom: .5 },
    { scene: 1, canvas: 1, samples: 4, bulbs: .6, mirror: 384, bloom: .6 },
    { scene: .85, canvas: .85, samples: 0, bulbs: .45, mirror: 0, bloom: .5 },
  ]
  const post = mobile ? createLitePost(renderer, scene, overlay, camera) : createFullPost(renderer, scene, camera)
  let level = 0, path = buildCamera(1), pixelRatio = 1, slow = 0
  const resize = (): void => {
    const { width, height } = viewport, wanted = levels[level]
    const detail = { ...wanted, scene: Math.min(devicePixelRatio, wanted.scene), canvas: Math.min(devicePixelRatio, wanted.canvas) }
    pixelRatio = detail.scene
    renderer.setPixelRatio(detail.canvas); renderer.setSize(width, height, false)
    canvas.style.height = `${height}px`
    post.configure(detail, width, height)
    camera.aspect = width / height; path = buildCamera(camera.aspect); photos.layout(path, camera.aspect)
  }
  const setLevel = (next: number): void => {
    level = next; city.setDetail(levels[level].bulbs); egg.setMirror(levels[level].mirror); resize()
  }
  addEventListener('resize', () => { if (measure()) resize() })

  // ---- pointer: gentle parallax and picking ----
  const pointer = new T.Vector2(), sway = new T.Vector2(), press = new T.Vector2()
  const pick = (event: MouseEvent): number => {
    pointer.set(event.clientX / viewport.width * 2 - 1, 1 - event.clientY / viewport.height * 2)
    const memory = photos.hit(pointer, camera)
    if (memory >= 0) return memory
    const photo = swarm.hit(pointer, camera)
    return photo < 0 ? -1 : libraryIndex(photo)
  }
  canvas.onpointerdown = event => press.set(event.clientX, event.clientY)
  canvas.onpointermove = event => { if (event.pointerType === 'mouse') canvas.style.cursor = pick(event) >= 0 ? 'zoom-in' : '' }
  canvas.onclick = event => {
    if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10) return
    const index = pick(event)
    if (index >= 0) lightbox.show(index)
  }

  // ---- frame loop ----
  const motion = new InputMotion(scrollProgress())
  const view: View = { position: new T.Vector3(), quaternion: new T.Quaternion(), fov: 36, shiftX: 0, shiftY: 0 }
  const nudge = new T.Quaternion(), euler = new T.Euler()
  let before = 0, lastStop = 0, restless = 0, painted = 0
  const advanceFilm = (seconds: number): void => {
    if (film.from >= STOP_COUNT - 1) return setFilm(false)
    film.elapsed += seconds
    const segment = Math.floor(film.from + 1e-6), hold = film.from < .01 ? 1.4 : segment === 1 ? 0 : segment === SWARM ? 5 : 2.6 + (stations[segment - FIRST_MEMORY]?.photos.length ?? 1) * .7
    if (film.elapsed < hold) return
    // One continuous take from the closed egg to the open one, then photo by photo.
    const to = segment === 0 ? 2 : segment + 1
    const length = (stopToScroll(to) - stopToScroll(film.from)) * totalLength
    film.travel = Math.min(1, film.travel + seconds / (1.4 + length * 1.35))
    film.stop = scrollToStop(T.MathUtils.lerp(stopToScroll(film.from), stopToScroll(to), phase(film.travel, 0, 1)))
    if (film.travel >= 1) { film.stop = film.from = to; film.elapsed = film.travel = 0 }
    scrollTo({ top: stopToScroll(film.stop) * range(), behavior: 'instant' })
  }
  const render = (s: number, time: number, elapsed: number): void => {
    const cue = cues(s), ending = s > SWARM - .5
    path.sample(s, view)
    const calm = reduced || mobile ? 0 : 1, scale = Math.min(1, view.position.length() / 330)
    sway.lerp(pointer, 1 - Math.exp(-elapsed / 420))
    camera.position.copy(view.position)
    nudge.setFromEuler(euler.set(sway.y * .012 * calm, -sway.x * .018 * calm, 0)); camera.quaternion.copy(view.quaternion).multiply(nudge)
    camera.position.x += (sway.x * 9 * scale ** 3 + Math.sin(time * .31) * .05) * calm
    camera.position.y += Math.sin(time * .43) * .03 * calm
    camera.fov = view.fov
    camera.setViewOffset(viewport.width, viewport.height, -view.shiftX * viewport.width, view.shiftY * viewport.height, viewport.width, viewport.height)
    camera.updateMatrixWorld()
    const pixels = viewport.height * pixelRatio / (2 * Math.tan(T.MathUtils.degToRad(camera.fov / 2)))

    const rotation = egg.update(s, cue, time, ending, camera)
    city.update(cue, time, rotation, pixels, pixelRatio)
    atmosphere.update(cue, time, camera, pixels, pixelRatio)
    photos.update(s, camera); swarm.update(cue, time, camera.aspect < .8); vault.update(cue, time)
    post.render(T.MathUtils.lerp(.3, .5, cue.inside))
  }
  const draw = (now: number): void => {
    requestAnimationFrame(draw)
    const elapsed = now - before; before = now
    if (document.hidden || lightbox.open) return
    if (film.on) advanceFilm(Math.min(.1, elapsed / 1000))
    // Safety net if the machine slows down later, for example on battery.
    if (elapsed < 160) {
      slow = Math.max(0, slow + (elapsed > (mobile ? 36 : 24) ? 1 : -.5))
      if (slow > 50 && level < levels.length - 1) { slow = 0; setLevel(level + 1) }
    }
    // Wheel smoothing follows the viewer's own hand, so it stays on even when
    // ambient motion is reduced; without it every notch is a visible jump.
    const smoothed = motion.sample(scrollProgress(), now, false)
    const s = ease(film.on ? film.stop : scrollToStop(smoothed))
    current = navigation.update(s); back.disabled = current === 0; next.disabled = current === CLOSED
    // Nothing moves except twinkling lights: half the frames save heat and battery.
    if (Math.abs(s - lastStop) > 1e-5) restless = now
    if (mobile && now - restless > 500 && now - painted < 30) return
    const passed = now - painted; painted = now
    // The bell rings as the egg opens and again as it closes.
    for (const mark of [1.4, SWARM + .9]) if (lastStop < mark && s >= mark && s - lastStop < .5) music.bell()
    lastStop = s
    render(s, reduced ? 0 : now * .001, passed)
  }

  // Visit every kind of scene once, so all shaders and buffers are ready.
  const pixel = new Uint8Array(4), gl = renderer.getContext()
  const finish = (): void => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
  const rounds = mobile ? 2 : 4, budget = mobile ? 14 : 11
  const cost = (s: number): number => {
    render(s, 0, 16); finish()
    const from = performance.now()
    for (let i = 0; i < rounds; i++) { render(s, i * .02, 16); finish() }
    return (performance.now() - from) / rounds
  }
  const breathe = (): Promise<void> => new Promise(resolve => setTimeout(resolve))
  setLevel(mobile && sessionStorage.getItem(LIGHTEST_KEY) ? levels.length - 1 : 0)
  for (const s of [0, 1.7, 2.2, 2.6, 2.95, 4, 7, 11, LAST_MEMORY + .2, LAST_MEMORY + .6, SWARM, SWARM + .3, SWARM + .7]) { render(s, 0, 16); await breathe() }
  const scenes = mobile ? [.8, 2.55, 9] : [.6, 1.9, 2.6, 5, 11, SWARM]
  while (level < levels.length - 1) {
    const worst = Math.max(...scenes.map(cost)); await breathe()
    if (worst <= budget) break
    // Far too slow: skip a step instead of measuring every one of them.
    setLevel(Math.min(levels.length - 1, level + (worst > budget * 2.2 ? 2 : 1)))
  }
  document.documentElement.dataset.detail = String(level)
  loadScreen.classList.add('done')
  requestAnimationFrame(draw)
}

start().catch(fail)

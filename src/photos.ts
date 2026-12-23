import * as T from 'three'
import { asset } from './assets'
import { phase } from './motion'
import { aspectOf, library, mediaUrl, stations, type MediaId } from './story'
import { FIRST_MEMORY, type CameraPath } from './timeline'

const DISTANCE = 8, GAP = .2, MARGIN = 2.4

const vertex = 'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}'
// A photo first appears as rows of coloured bulbs, like the cathedral itself,
// then resolves into the real picture.
const pictureFragment = /* glsl */`
  varying vec2 v;uniform sampler2D map;uniform float develop,opacity,mirror,isVideo;uniform vec2 cells;
  vec3 pick(vec2 p){vec3 c=texture2D(map,p).rgb;return isVideo>.5?sRGBTransferEOTF(vec4(c,1.)).rgb:c;}
  void main(){
   vec2 uv=mirror>.5?vec2(v.x+.004*sin(v.y*120.),v.y):v;
   vec2 id=floor(uv*cells),local=fract(uv*cells)-.5;
   vec3 sharp=pick(uv);
   if(develop>=1.&&mirror<.5){gl_FragColor=vec4(sharp*.94,opacity);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    return;}
   vec3 coarse=pick((id+.5)/cells);
   float bulb=exp(-dot(local,local)*16.);
   float sweep=smoothstep(0.,.32,develop*1.32-(1.-uv.y)*.62-fract(sin(dot(id,vec2(12.98,78.23)))*43758.5)*.38);
   vec3 color=mix(coarse*bulb*2.1,sharp*.94,sweep);
   float alpha=mix(max(bulb*.9,.3),1.,sweep)*opacity;
   if(mirror>.5)alpha*=.34*pow(1.-uv.y,2.5);
   gl_FragColor=vec4(color,alpha);
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
  }`
// A jeweller's frame: bevelled gold, a fine inner thread and a cabochon on top,
// after the folding miniatures hidden inside imperial Easter eggs.
const frameFragment = /* glsl */`
  varying vec2 v;uniform vec2 size;uniform float opacity;uniform vec3 aura,gem;
  void main(){
   vec2 p=(v-.5)*(size+${MARGIN.toFixed(1)});vec2 q=abs(p)-size*.5;
   float d=length(max(q,0.))+min(max(q.x,q.y),0.),aa=fwidth(d);
   float band=smoothstep(-aa,0.,d)*(1.-smoothstep(.062,.062+aa,d));
   float bevel=sin(clamp(d/.062,0.,1.)*3.14159);
   float sheen=.62+.38*sin((p.x*.9+p.y*1.4)*2.3+1.);
   vec3 gold=mix(vec3(.34,.17,.045),vec3(1.,.74,.36),bevel*sheen);
   float thread=1.-smoothstep(.004,.004+aa,abs(d-.088));
   vec2 g=p-vec2(0.,size.y*.5+.055);
   float stone=length(g*vec2(1.,1.25)),mount=1.-smoothstep(.098,.098+aa,stone),jewel=1.-smoothstep(.066,.066+aa,stone);
   float glint=exp(-dot(g-vec2(-.02,.02),g-vec2(-.02,.02))*2600.);
   float halo=exp(-max(d,0.)*3.6)*(1.-smoothstep(.7,1.1,d));
   float solid=max(max(band,mount),thread*.75);
   vec3 color=mix(aura*halo*.38,gold,max(band,thread*.75));
   color=mix(color,vec3(.85,.58,.25),mount);
   color=mix(color,gem*(.55+2.2*exp(-stone*stone*420.))+glint*1.2,jewel);
   float back=1.-smoothstep(0.,aa,d);
   gl_FragColor=vec4(color,max(max(solid,back*.96),halo*.3)*opacity);
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
  }`

type Quad = T.Mesh<T.PlaneGeometry, T.ShaderMaterial>
interface Panel { id: MediaId; station: number; order: number; count: number; group: T.Group; picture: Quad; mirror: Quad; frame: Quad; ratio: number; home: T.Quaternion; lean: number }

/** Rows of photos that fill a box: tries every row length and keeps the largest photos. */
export function arrange(ratios: number[], width: number, height: number): { x: number; y: number; h: number }[] {
  const plans = ratios.map((_, k) => {
    const rows = Array.from({ length: Math.ceil(ratios.length / (k + 1)) }, (_, r) => ratios.slice(r * (k + 1), (r + 1) * (k + 1)))
    const h = Math.min(...rows.map(row => (width - GAP * (row.length - 1)) / row.reduce((sum, ratio) => sum + ratio, 0)), (height - GAP * (rows.length - 1)) / rows.length)
    return { rows, h }
  })
  const { rows, h } = plans.reduce((best, plan) => plan.h > best.h * 1.02 ? plan : best)
  return rows.flatMap((row, r) => {
    let x = -(row.reduce((sum, ratio) => sum + ratio * h, 0) + GAP * (row.length - 1)) / 2
    const y = ((rows.length - 1) / 2 - r) * (h + GAP)
    return row.map(ratio => { const slot = { x: x + ratio * h / 2, y, h }; x += ratio * h + GAP; return slot })
  })
}

export function createPhotos(scene: T.Scene, renderer: T.WebGLRenderer, lite: boolean, onError: (message: string) => void) {
  const plane = new T.PlaneGeometry(1, 1), loader = new T.TextureLoader()
  const blank = new T.DataTexture(new Uint8Array([8, 12, 20, 255]), 1, 1); blank.needsUpdate = true
  const video = document.createElement('video')
  Object.assign(video, { muted: true, loop: true, playsInline: true, preload: lite ? 'none' : 'auto', src: asset('memories/night.mp4') })
  const film = new T.VideoTexture(video); film.colorSpace = T.SRGBColorSpace
  const gems = ['#0a9a5c', '#c4102f', '#1b3be0', '#ff9d12', '#09a897'].map(hex => new T.Color(hex))

  const panels: Panel[] = stations.flatMap(({ photos }, station) => photos.map((id, order) => {
    const ratio = aspectOf(id), columns = ratio > 1 ? 96 : 46
    const quad = (fragmentShader: string, uniforms: Record<string, T.IUniform>, renderOrder: number, side: T.Side = T.FrontSide): Quad => {
      const mesh = new T.Mesh(plane, new T.ShaderMaterial({ uniforms, vertexShader: vertex, fragmentShader, transparent: true, depthWrite: false, side }))
      mesh.renderOrder = renderOrder; return mesh
    }
    const pictureUniforms = (mirror: number): Record<string, T.IUniform> => ({
      map: { value: blank }, develop: { value: 0 }, opacity: { value: 0 }, mirror: { value: mirror }, isVideo: { value: 0 },
      cells: { value: new T.Vector2(columns, Math.round(columns / ratio)) },
    })
    const group = new T.Group(); group.visible = false; scene.add(group)
    const picture = quad(pictureFragment, pictureUniforms(0), 12), mirror = quad(pictureFragment, pictureUniforms(1), -.5, T.BackSide)
    const frame = quad(frameFragment, {
      size: { value: new T.Vector2(1, 1) }, opacity: { value: 0 }, gem: { value: gems[(station + order) % gems.length] },
      aura: { value: new T.Color(station >= 4 && station <= 6 ? '#d9a455' : '#4a62e8') },
    }, 11)
    frame.position.z = -.02; group.add(frame, picture); if (!lite) group.add(mirror)
    return { id, station, order, count: photos.length, group, picture, mirror, frame, ratio, home: new T.Quaternion(), lean: 0 }
  }))

  const assign = (panel: Panel, texture: T.Texture): void => {
    for (const mesh of [panel.picture, panel.mirror]) mesh.material.uniforms.map.value = texture
  }
  // Upload everything up front: decoding a photo while scrolling drops frames.
  const preload = async (): Promise<void> => {
    await Promise.all(panels.map(async panel => {
      try {
        const texture = await loader.loadAsync(mediaUrl(panel.id, lite ? 'tiny' : 'small'))
        texture.colorSpace = T.SRGBColorSpace; texture.anisotropy = lite ? 2 : 8
        renderer.initTexture(texture); assign(panel, texture)
      } catch { onError(`Không tải được ảnh ${panel.id}.`) }
    }))
  }

  const layout = (path: CameraPath, aspect: number): void => {
    const right = new T.Vector3(), up = new T.Vector3(), forward = new T.Vector3()
    stations.forEach((_, station) => {
      const { position, quaternion, fov } = path.station(station)
      const viewHeight = 2 * DISTANCE * Math.tan(T.MathUtils.degToRad(fov / 2)), viewWidth = viewHeight * aspect
      forward.set(0, 0, -1).applyQuaternion(quaternion); right.set(1, 0, 0).applyQuaternion(quaternion); up.set(0, 1, 0).applyQuaternion(quaternion)
      const members = panels.filter(panel => panel.station === station)
      const slots = arrange(members.map(panel => panel.ratio), viewWidth * (path.mobile ? .88 : .55), viewHeight * (path.mobile ? .72 : .75))
      const span = Math.max(...slots.map((slot, i) => slot.x + slot.h * members[i].ratio / 2))
      // The set hangs from the right margin on wide screens and is centred on phones.
      const centre = path.mobile ? 0 : viewWidth * .465 - span
      members.forEach((panel, i) => {
        const { x, y, h } = slots[i], w = h * panel.ratio
        panel.group.position.copy(position).addScaledVector(forward, DISTANCE).addScaledVector(right, centre + x).addScaledVector(up, y + viewHeight * .015)
        panel.home.copy(quaternion); panel.lean = span > .01 ? T.MathUtils.clamp(x / span, -1, 1) : 0
        panel.picture.scale.set(w, h, 1); panel.mirror.scale.set(w, -h, 1)
        panel.mirror.position.y = -2 * panel.group.position.y
        panel.frame.scale.set(w + MARGIN, h + MARGIN, 1)
        panel.frame.material.uniforms.size.value.set(w, h)
      })
    })
  }

  let filmPlaying = false
  const caster = new T.Raycaster(), fold = new T.Quaternion(), axis = new T.Vector3(0, 1, 0)
  const cinema = panels.find(panel => panel.id === 'night')
  const roll = async (): Promise<void> => {
    if (!cinema) return
    try {
      await video.play(); assign(cinema, film)
      for (const mesh of [cinema.picture, cinema.mirror]) mesh.material.uniforms.isVideo.value = 1
    } catch { /* autoplay refused: the poster stays */ }
  }
  return {
    layout, preload,
    update(s: number, camera: T.Camera): void {
      for (const panel of panels) {
        // Panels of one set unfold one after another, like a jewelled screen.
        const late = panel.count > 1 ? panel.order / (panel.count - 1) * .16 : 0
        const offset = s - (FIRST_MEMORY + panel.station), near = camera.position.distanceTo(panel.group.position)
        const opacity = (offset < 0 ? phase(offset, -.8 + late, -.46 + late) : 1 - phase(offset, .4, .8)) * phase(near, 1.5, 4.5) * (1 - phase(near, 14, 30))
        panel.group.visible = opacity > .002
        if (!panel.group.visible) continue
        const open = offset < 0 ? phase(offset, -.66 + late, -.12 + late * .5) : 1 - phase(offset, .3, .84)
        panel.group.quaternion.copy(panel.home).multiply(fold.setFromAxisAngle(axis, (1 - open) * 1.25 * (panel.order % 2 ? -1 : 1) - panel.lean * .1 * (panel.count > 1 ? 1 : 0)))
        const develop = offset < 0 ? phase(offset, -.56 + late, -.1) : 1 - .85 * phase(offset, .4, .8)
        for (const mesh of [panel.picture, panel.mirror]) {
          mesh.material.uniforms.develop.value = develop; mesh.material.uniforms.opacity.value = opacity
        }
        panel.frame.material.uniforms.opacity.value = opacity
      }
      const wanted = !!cinema && Math.abs(s - FIRST_MEMORY - cinema.station) < .7 && !document.querySelector('dialog[open]')
      // On phones the video is fetched one stop ahead instead of at the start.
      if (cinema && video.preload === 'none' && Math.abs(s - FIRST_MEMORY - cinema.station) < 1.6) { video.preload = 'auto'; video.load() }
      if (wanted === filmPlaying) return
      filmPlaying = wanted
      if (wanted) void roll(); else video.pause()
    },
    /** Index in the lightbox library of the photo under the pointer, or -1. */
    hit(pointer: T.Vector2, camera: T.Camera): number {
      caster.setFromCamera(pointer, camera)
      const visible = panels.filter(panel => panel.group.visible && panel.picture.material.uniforms.opacity.value > .5)
      const [first] = caster.intersectObjects(visible.map(panel => panel.picture), false)
      const found = first && visible.find(panel => panel.picture === first.object)
      return found ? library.findIndex(item => item.id === found.id) : -1
    },
  }
}
export type Photos = ReturnType<typeof createPhotos>

import * as T from 'three'
import atlas from './atlas.json'
import { asset } from './assets'
import { phase } from './motion'
import { EGG_SCALE, INNER_SCALE, type Cues } from './timeline'
import { wallRadius } from './vault'

// All photos as miniatures. They hang around the inner wall of the egg during
// the walk, spiral out of the open egg at the end, then return inside it.
const WALL_Y = 50, WALL_H = 46

export function createSwarm(scene: T.Scene, renderer: T.WebGLRenderer, lite: boolean, onError: (message: string) => void) {
  const count = atlas.length, geometry = new T.PlaneGeometry(1, 1)
  geometry.setAttribute('rect', new T.InstancedBufferAttribute(new Float32Array(atlas.flatMap(({ u, v, w, h }) => [u, v, w, h])), 4))
  const fade = new T.InstancedBufferAttribute(new Float32Array(count), 1); geometry.setAttribute('fade', fade)
  const uniforms = { map: { value: null as T.Texture | null }, warmth: { value: 0 }, gain: { value: 1 } }
  const mesh = new T.InstancedMesh(geometry, new T.ShaderMaterial({
    uniforms, transparent: true, side: T.DoubleSide,
    vertexShader: 'attribute vec4 rect;attribute float fade;varying vec2 vUv2,edge;varying float vFade,vMid;void main(){edge=uv;vMid=rect.x+rect.z*.5;vFade=fade;vUv2=rect.xy+uv*rect.zw;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}',
    fragmentShader: /* glsl */`uniform sampler2D map;uniform float warmth,gain;varying vec2 vUv2,edge;varying float vFade,vMid;
    void main(){
     vec3 c=texture2D(map,gl_FrontFacing?vUv2:vec2(2.*vMid-vUv2.x,vUv2.y)).rgb;vec2 q=min(edge,1.-edge);
     float line=1.-smoothstep(0.,1.,min(q.x/fwidth(edge.x),q.y/fwidth(edge.y))/2.2);
     if(!gl_FrontFacing)c*=.8;
     c=mix(c*gain,vec3(1.2,.8,.38)*mix(.7,1.,gain),clamp(line*.85+warmth*.7,0.,1.));
     if(vFade<.01)discard;gl_FragColor=vec4(c,vFade);
    }`,
  }), count)
  mesh.frustumCulled = false; scene.add(mesh)
  const position = new T.Vector3(), wall = new T.Vector3(), scale = new T.Vector3(), matrix = new T.Matrix4()
  const look = new T.Object3D(), inward = new T.Quaternion()
  const caster = new T.Raycaster()
  let clickable = false
  return {
    async preload(): Promise<void> {
      try {
        const texture = await new T.TextureLoader().loadAsync(asset(lite ? 'memories/atlas-xs.webp' : 'memories/atlas.webp'))
        texture.colorSpace = T.SRGBColorSpace; texture.anisotropy = 8
        renderer.initTexture(texture); uniforms.map.value = texture
      } catch { onError('Không tải được bộ ảnh cuối.') }
    },
    update(cue: Cues, time: number, mobile: boolean): void {
      const present = Math.max(cue.vault, cue.swarmRise)
      mesh.visible = present > .001 && cue.swarmGather < .999
      clickable = cue.swarmRise > .7 && cue.swarmGather < .3
      if (!mesh.visible) return
      mesh.renderOrder = cue.swarmRise > .001 ? 8 : -9
      const shrink = cue.shellScale / INNER_SCALE, small = EGG_SCALE / INNER_SCALE
      for (let i = 0; i < count; i++) {
        const { aspect } = atlas[i], wide = aspect > 1, order = i / count
        // Seat between two ribs of the vault, facing the cathedral.
        const seat = (i + .5) / count * Math.PI * 2
        const radius = (wallRadius(WALL_Y) - 5) * shrink
        wall.set(Math.sin(seat) * radius, WALL_Y * shrink, -Math.cos(seat) * radius)
        look.position.copy(wall); look.lookAt(0, wall.y, 0); inward.copy(look.quaternion)
        const wallSize = (wide ? 33 / aspect : WALL_H) * shrink
        // Two turns of a rising spiral around the open egg.
        const rise = phase(cue.swarmRise, order * .45, .55 + order * .45), gather = phase(cue.swarmGather, (1 - order) * .42, .58 + (1 - order) * .42)
        const out = rise * (1 - gather)
        const angle = order * Math.PI * 4 + time * .09 + (1 - out) * -2.6
        const reach = (mobile ? 58 : 122) * Math.sin(out * Math.PI / 2), height = T.MathUtils.lerp(mobile ? -58 : -34, mobile ? 118 : 84, order)
        position.set(Math.sin(angle) * reach, T.MathUtils.lerp(6, height, out ** 1.4) + Math.sin(out * Math.PI) * 26, Math.cos(angle) * reach)
        look.position.copy(position); look.lookAt(position.x * 2, position.y, position.z * 2)
        const size = (mobile ? 26 : 41) * (.12 + .88 * out) * (wide ? .62 : 1)
        const hang = cue.swarmRise > 0 ? 1 - phase(rise, 0, .08) : 1
        position.lerp(wall, hang); look.quaternion.slerp(inward, hang)
        const h = T.MathUtils.lerp(size, wallSize, hang)
        scale.set(h * aspect, h, 1)
        mesh.setMatrixAt(i, matrix.compose(position, look.quaternion, scale))
        const travelling = phase(shrink, small * 1.02, small * 2.2)
        fade.setX(i, Math.max(hang * Math.max(cue.vault, travelling * (cue.vault > 0 ? 1 : 0)), phase(rise, .05, .3)) * (1 - phase(gather, .8, 1)))
      }
      uniforms.gain.value = .5 + .5 * cue.swarmRise
      uniforms.warmth.value = phase(cue.swarmGather, .3, 1)
      mesh.instanceMatrix.needsUpdate = true; fade.needsUpdate = true
    },
    hit(pointer: T.Vector2, camera: T.Camera): number {
      if (!mesh.visible || !clickable) return -1
      mesh.computeBoundingSphere(); caster.setFromCamera(pointer, camera)
      const front = caster.intersectObject(mesh, false)[0]
      return front?.instanceId === undefined ? -1 : atlas[front.instanceId].id
    },
  }
}

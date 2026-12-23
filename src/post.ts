import * as T from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'

export interface Detail {
  /** Resolution of the 3D scene, in pixels per CSS pixel. */
  scene: number
  /** Resolution of the canvas. Phones draw the photos at this size, above the scene. */
  canvas: number
  samples: number; bulbs: number; mirror: number; bloom: number
}
export interface Post {
  configure(detail: Detail, width: number, height: number): void
  render(bloomStrength: number): void
}

/** Desktop: HDR buffer and the full bloom chain. */
export function createFullPost(renderer: T.WebGLRenderer, scene: T.Scene, camera: T.Camera): Post {
  let composer: EffectComposer | null = null, bloom: UnrealBloomPass, samples = -1
  return {
    configure(detail, width, height) {
      if (!composer || samples !== detail.samples) {
        composer?.passes.forEach(pass => pass.dispose()); composer?.dispose()
        samples = detail.samples
        composer = new EffectComposer(renderer, new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, samples }))
        bloom = new UnrealBloomPass(new T.Vector2(1, 1), .5, .62, .92)
        composer.addPass(new RenderPass(scene, camera)); composer.addPass(bloom); composer.addPass(new OutputPass())
      }
      composer.setPixelRatio(detail.scene); composer.setSize(width, height)
      bloom.setSize(width * detail.scene * detail.bloom, height * detail.scene * detail.bloom)
    },
    render(strength) { bloom.strength = strength; composer?.render() },
  }
}

const VERTEX = 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}'

/**
 * Phones: a 32-bit sRGB buffer (blending stays linear in hardware), a three-step
 * bloom at a quarter of the size and below, and one final pass to the canvas.
 * `overlay` is then drawn straight onto the canvas, so photos stay sharp even
 * when the world behind them is rendered small.
 */
export function createLitePost(renderer: T.WebGLRenderer, scene: T.Scene, overlay: T.Scene, camera: T.Camera): Post {
  const target = (samples = 0, depthBuffer = false): T.WebGLRenderTarget =>
    new T.WebGLRenderTarget(1, 1, { samples, depthBuffer, colorSpace: T.SRGBColorSpace, generateMipmaps: false })
  let world = target(4, true)
  const chain = [target(), target(), target()]
  const quadScene = new T.Scene(), quadCamera = new T.Camera(), quad = new T.Mesh(new T.PlaneGeometry(2, 2))
  quad.frustumCulled = false; quadScene.add(quad)
  const pass = (fragmentShader: string, uniforms: Record<string, T.IUniform>, blending: T.Blending = T.NoBlending): T.ShaderMaterial =>
    new T.ShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms: { map: { value: null }, texel: { value: new T.Vector2() }, ...uniforms }, depthTest: false, depthWrite: false, blending, transparent: blending !== T.NoBlending, toneMapped: false })
  const bright = pass(`varying vec2 v;uniform sampler2D map;uniform vec2 texel;
    vec3 tap(vec2 o){vec3 c=texture2D(map,v+o*texel).rgb;float m=max(c.r,max(c.g,c.b));return c*smoothstep(.5,1.,m);}
    void main(){gl_FragColor=vec4((tap(vec2(-1.))+tap(vec2(1.,-1.))+tap(vec2(-1.,1.))+tap(vec2(1.)))*.25,1.);}`, {})
  const down = pass(`varying vec2 v;uniform sampler2D map;uniform vec2 texel;
    void main(){vec3 c=texture2D(map,v).rgb*4.;c+=texture2D(map,v+texel).rgb+texture2D(map,v-texel).rgb+texture2D(map,v+vec2(texel.x,-texel.y)).rgb+texture2D(map,v-vec2(texel.x,-texel.y)).rgb;gl_FragColor=vec4(c*.125,1.);}`, {})
  const up = pass(`varying vec2 v;uniform sampler2D map;uniform vec2 texel;
    void main(){vec2 d=texel;vec3 c=(texture2D(map,v+d).rgb+texture2D(map,v-d).rgb+texture2D(map,v+vec2(d.x,-d.y)).rgb+texture2D(map,v-vec2(d.x,-d.y)).rgb)*2.
      +texture2D(map,v+vec2(d.x*2.,0.)).rgb+texture2D(map,v-vec2(d.x*2.,0.)).rgb+texture2D(map,v+vec2(0.,d.y*2.)).rgb+texture2D(map,v-vec2(0.,d.y*2.)).rgb;gl_FragColor=vec4(c/12.,.75);}`, {}, T.CustomBlending)
  up.blendSrc = T.SrcAlphaFactor; up.blendDst = T.OneFactor
  const output = pass(`varying vec2 v;uniform sampler2D map,glow;uniform float strength;
    void main(){gl_FragColor=vec4(texture2D(map,v).rgb+texture2D(glow,v).rgb*strength,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }`, { glow: { value: chain[0].texture }, strength: { value: 0 } })
  output.toneMapped = true

  const draw = (material: T.ShaderMaterial, source: T.WebGLRenderTarget, into: T.WebGLRenderTarget | null): void => {
    quad.material = material; material.uniforms.map.value = source.texture
    material.uniforms.texel.value.set(1 / source.width, 1 / source.height)
    renderer.setRenderTarget(into); renderer.render(quadScene, quadCamera)
  }
  let glowing = true
  return {
    configure(detail, width, height) {
      if (world.samples !== detail.samples) { world.dispose(); world = target(detail.samples, true) }
      const w = Math.round(width * detail.scene), h = Math.round(height * detail.scene)
      world.setSize(w, h); glowing = detail.bloom > 0
      chain.forEach((level, i) => level.setSize(Math.max(8, w >> (i + 2)), Math.max(8, h >> (i + 2))))
    },
    render(strength) {
      renderer.autoClear = true
      renderer.setRenderTarget(world); renderer.render(scene, camera)
      if (glowing) {
        draw(bright, world, chain[0]); draw(down, chain[0], chain[1]); draw(down, chain[1], chain[2])
        renderer.autoClear = false
        draw(up, chain[2], chain[1]); draw(up, chain[1], chain[0])
      }
      output.uniforms.strength.value = glowing ? strength : 0
      renderer.autoClear = false
      draw(output, world, null)
      renderer.render(overlay, camera)
      renderer.autoClear = true
    },
  }
}

/** Draw a mesh once into a mipmapped texture; its shader decides where it lands. */
export function bake(renderer: T.WebGLRenderer, mesh: T.Mesh, width: number, height: number): T.Texture {
  const target = new T.WebGLRenderTarget(width, height, {
    depthBuffer: false, colorSpace: T.SRGBColorSpace, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter,
    wrapS: T.RepeatWrapping, anisotropy: 4,
  })
  const scene = new T.Scene(), camera = new T.Camera(); camera.position.set(0, 1e5, 0); camera.updateMatrixWorld()
  mesh.frustumCulled = false; scene.add(mesh)
  renderer.setRenderTarget(target); renderer.clear(); renderer.render(scene, camera); renderer.setRenderTarget(null)
  return target.texture
}

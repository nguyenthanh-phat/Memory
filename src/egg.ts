import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { asset } from './assets'
import { noise } from './glsl'
import { makeHinge } from './hinge'
import { phase, pose } from './motion'
import { EGG_SCALE, SWARM, type Cues } from './timeline'

const FLOOR = 2.53 // height of the raised cathedral's floor in the model, kept at y = 0
const EGG_DROP = -FLOOR * EGG_SCALE

/** Radius of the egg shell, in metres, at world height y. */
export const eggRadius = (y: number): number => {
  const row = (94.4 - y) * 10
  return 36.6 * Math.sqrt(Math.max(0, 1 - ((row - 849) / (row < 849 ? 673 : 558)) ** 2))
}

// Softboxes for the polished gold: warm key, cool rim and hints of LED colour.
function studio(renderer: T.WebGLRenderer): T.Texture {
  const scene = new T.Scene(), box = new T.BoxGeometry()
  scene.add(new T.Mesh(new T.SphereGeometry(30, 32, 16), new T.ShaderMaterial({
    side: T.BackSide, vertexShader: 'varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'varying vec3 d;void main(){gl_FragColor=vec4(mix(vec3(.05,.04,.026),vec3(.12,.13,.12),smoothstep(-.5,1.,d.y)),1.);}',
  })))
  const panel = (color: number, gain: number, at: [number, number, number], size: [number, number]): void => {
    const mesh = new T.Mesh(box, new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(gain), side: T.DoubleSide }))
    mesh.position.set(...at); mesh.scale.set(size[0], size[1], .05); mesh.lookAt(0, 0, 0); scene.add(mesh)
  }
  panel(0xffe6bd, 7.5, [-12, 7, 9], [2.2, 15]); panel(0xfff1da, 5, [-7.5, 8, 14], [.7, 12])
  panel(0xbfd8ff, 7, [15, 4, 1], [1.8, 16]); panel(0xffd39a, 5, [0, 17, 3], [9, 4])
  panel(0x5a66ff, 5, [13, 1, -11], [3, 9]); panel(0x1fd59a, 2.6, [-15, -1, -8], [2.5, 8])
  panel(0xffd9a0, 1.1, [2, 1, 19], [11, 2.4])
  const generator = new T.PMREMGenerator(renderer), target = generator.fromScene(scene, .012)
  generator.dispose(); return target.texture
}

const diamondShader = (uniforms: Record<string, T.IUniform>): T.ShaderMaterial => new T.ShaderMaterial({
  uniforms,
  vertexShader: /* glsl */`varying vec3 vWorld,vLocal,vNormalW;
  void main(){vLocal=position;vec4 w=modelMatrix*vec4(position,1.);vWorld=w.xyz;vNormalW=normalize(mat3(modelMatrix)*normal);gl_Position=projectionMatrix*viewMatrix*w;}`,
  fragmentShader: /* glsl */`${noise}
  varying vec3 vWorld,vLocal,vNormalW;uniform float time,dissolve;
  // A tiny light rig evaluated analytically, so refracted rays stay crisp.
  float rig(vec3 d){
   float a=atan(d.x,d.z);
   return 5.*smoothstep(.16,.02,abs(a+.75))*smoothstep(-.3,.1,d.y)+3.2*smoothstep(.1,.02,abs(a-1.4))+4.*smoothstep(.9,.97,d.y)
    +1.7*smoothstep(.07,.01,abs(a+1.9))+2.2*smoothstep(.06,.01,abs(a-2.6))+.05+.12*max(0.,d.y);
  }
  void main(){
   if(noise3(vWorld*.16)<dissolve*1.15-.08)discard;
   vec3 view=normalize(vWorld-cameraPosition),flat3=normalize(cross(dFdx(vWorld),dFdy(vWorld)));
   if(dot(flat3,view)>0.)flat3=-flat3;
   vec3 cut=floor(vLocal*13.+.5);
   vec3 jitter=vec3(hash13(cut),hash13(cut+7.1),hash13(cut+13.7))-.5;
   vec3 n=normalize(flat3+jitter*.5);
   vec3 color=vec3(0.);
   for(int c=0;c<3;c++){
    vec3 r=refract(view,n,1./(2.38+float(c)*.05));
    vec3 inner=normalize(vec3(hash13(cut+2.3),hash13(cut+5.9),hash13(cut+9.2))-.5+r*.2);
    r=reflect(r,inner);r=reflect(r,normalize(inner.zxy-flat3*.4));
    color[c]=rig(normalize(r));
   }
   float fresnel=.06+.94*pow(1.-max(0.,-dot(view,flat3)),4.);
   color=color*vec3(.86,.94,1.)*.52+rig(reflect(view,flat3))*fresnel*.6;
   float spark=pow(max(0.,sin(time*1.4+hash13(cut)*40.+dot(view,vec3(37.,51.,29.)))),60.);
   gl_FragColor=vec4(min(color+spark*vec3(3.4,3.2,3.),vec3(4.)),1.);
  }`,
})

export async function createEgg(scene: T.Scene, renderer: T.WebGLRenderer, mobile: boolean) {
  scene.environment = studio(renderer); scene.environmentIntensity = 1
  const draco = new DRACOLoader().setDecoderPath(asset('draco/'))
  const model = await new GLTFLoader().setDRACOLoader(draco).loadAsync(asset(mobile ? 'Jade23-phone.glb' : 'Jade23.glb'))
  draco.dispose()
  const root = model.scene, rig = new T.Group()
  rig.scale.setScalar(EGG_SCALE); rig.position.y = EGG_DROP; rig.add(root); scene.add(rig)
  const mixer = new T.AnimationMixer(root)
  for (const clip of model.animations) {
    const action = mixer.clipAction(clip); action.clampWhenFinished = true; action.setLoop(T.LoopOnce, 1).play()
  }
  const applyHinge = makeHinge(root, mixer)

  const dissolve = { value: 0 }, time = { value: 0 }
  const still = { value: 0 }
  // Only the small golden church melts into bulbs; the shell itself is untouched.
  const erode = <M extends T.Material>(material: M, melts: boolean): M => {
    if (!melts) {
      material.onBeforeCompile = shader => {
        shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight=min(outgoingLight,vec3(3.2));\n#include <opaque_fragment>')
      }
      return material
    }
    material.onBeforeCompile = shader => {
      shader.uniforms.dissolve = dissolve
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vErode;')
        .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 erodeAt=vec4(transformed,1.);
        #ifdef USE_INSTANCING
         erodeAt=instanceMatrix*erodeAt;
        #endif
        vErode=(modelMatrix*erodeAt).xyz;`)
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vErode;uniform float dissolve;${noise}`)
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        float erodeEdge=1.;
        if(dissolve>0.){
         erodeEdge=noise3(vErode*.16)*.8+noise3(vErode*.7)*.2-(dissolve*1.15-.08);
         if(erodeEdge<0.)discard;
        }`)
        .replace('#include <opaque_fragment>', `outgoingLight=min(outgoingLight,vec3(3.2));
        outgoingLight+=vec3(3.2,1.7,.55)*smoothstep(.055,0.,erodeEdge)*smoothstep(0.,.04,dissolve);
        #include <opaque_fragment>`)
    }
    return material
  }

  const petals: { material: T.MeshStandardMaterial; base: number }[] = []
  const diamond = diamondShader({ dissolve: still, time }), cache = new Map<string, T.Material>()
  const upgrade = (source: T.MeshStandardMaterial, melts: boolean): T.Material => {
    const name = source.name + (melts ? ' church' : ''), known = cache.get(name)
    if (known) return known
    // Phones skip the clear-coat layer, which costs a second full lighting pass.
    const make = ({ clearcoat, clearcoatRoughness, specularIntensity, ...options }: T.MeshPhysicalMaterialParameters): T.MeshStandardMaterial => {
      const common = { color: source.color, metalness: source.metalness, roughness: source.roughness, map: source.map, side: source.side, ...options }
      return mobile ? new T.MeshStandardMaterial({ ...common, roughness: Math.min(common.roughness, clearcoat ? .2 : 1) })
        : new T.MeshPhysicalMaterial({ ...common, clearcoat: clearcoat ?? 0, clearcoatRoughness: clearcoatRoughness ?? 0, specularIntensity: specularIntensity ?? 1 })
    }
    const gem = (color: string, glow: number): T.MeshStandardMaterial => {
      const material = make({ color: new T.Color(color), emissive: new T.Color(color), emissiveIntensity: glow, metalness: .35, roughness: .12, clearcoat: 1, clearcoatRoughness: .03, flatShading: true })
      petals.push({ material, base: glow }); return material
    }
    const recipes: Record<string, () => T.Material> = {
      'Jade lacquer': () => make({ metalness: .1, roughness: .34, clearcoat: 1, clearcoatRoughness: .035, color: new T.Color(3, 5.4, 8.5), specularIntensity: .6 }),
      Garnet: () => gem('#c1002b', .22), Lagoon: () => gem('#00a896', .16), Amber: () => gem('#ffa60d', .1),
      Sapphire: () => gem('#1236e0', .22), Emerald: () => gem('#049458', .18), Diamond: () => diamond,
      Champagne: () => make({ color: new T.Color(1, .66, .3), metalness: .86, roughness: .34 }),
      'Polished rim': () => make({ color: new T.Color(1, .78, .45), metalness: 1, roughness: .13 }),
      'Light core': () => make({ emissive: new T.Color('#ffb24d'), emissiveIntensity: .9 }),
    }
    const material = recipes[source.name]?.() ?? make({})
    material.name = source.name
    cache.set(name, material === diamond ? diamond : erode(material, melts))
    return material
  }
  const church = root.getObjectByName('05_Cathedral'), churchParts = new Set<T.Object3D>()
  church?.traverse(node => churchParts.add(node))
  const seeds = new Map<T.Object3D, T.Mesh<T.BufferGeometry, T.Material>[]>()
  root.traverse(node => {
    if (!(node instanceof T.Mesh)) return
    node.frustumCulled = false
    if (node.material instanceof T.MeshStandardMaterial) node.material = upgrade(node.material, churchParts.has(node))
    if (node.name.startsWith('Seed') && node.parent) seeds.set(node.parent, [...seeds.get(node.parent) ?? [], node])
  })
  for (const [parent, stones] of seeds) {
    const batch = new T.InstancedMesh(stones[0].geometry, stones[0].material, stones.length)
    stones.forEach((stone, i) => { stone.updateMatrix(); batch.setMatrixAt(i, stone.matrix); parent.remove(stone) })
    batch.frustumCulled = false; parent.add(batch)
  }

  const key = new T.DirectionalLight(0xffe2b8, 2), rim = new T.DirectionalLight(0x8fb4ff, 1.6)
  key.position.set(-5, 9, 6); rim.position.set(6, 4, -6)
  const lamp = new T.PointLight(0xffb052, 0, 160, 1.6); lamp.position.set(0, 26, 24)
  scene.add(key, rim, lamp)
  const glowUniforms = { amount: { value: 0 } }
  const glow = new T.Mesh(new T.PlaneGeometry(260, 260), new T.ShaderMaterial({
    depthWrite: false, transparent: true, blending: T.AdditiveBlending, uniforms: glowUniforms,
    vertexShader: 'varying vec2 v;void main(){v=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'varying vec2 v;uniform float amount;void main(){float r=length(v);float a=atan(v.y,v.x);float f=.5*exp(-11.*r)+.13*exp(-6.*r)*pow(.5+.5*cos(17.*a+sin(11.*a)),5.);gl_FragColor=vec4(vec3(1.,.6,.2)*amount*f*(1.-smoothstep(.36,.5,r)),1.);}',
  }))
  glow.position.set(0, 14, 40); scene.add(glow)

  // Phones get a soft pool of light instead of a true mirror, which would draw the egg twice.
  const pool = new T.Mesh(new T.CircleGeometry(330, 48).rotateX(-Math.PI / 2), new T.ShaderMaterial({
    uniforms: { amount: { value: 1 } }, transparent: true, depthWrite: false,
    vertexShader: 'varying vec2 p;void main(){p=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec2 p;uniform float amount;void main(){float r=length(p);float base=smoothstep(30.,40.,r);
     vec3 c=vec3(.15,.075,.02)*exp(-max(r-38.,0.)*.055)*base+vec3(.010,.022,.018)*exp(-r*r/9000.);
     gl_FragColor=vec4(c,amount*(1.-smoothstep(30.,330.,r)*.98));}`,
  }))
  pool.position.y = EGG_DROP; pool.renderOrder = -6; pool.visible = mobile; scene.add(pool)
  // Black polished table under the egg.
  const table = new Reflector(new T.CircleGeometry(420, 80), {
    textureWidth: mobile ? 384 : 1024, textureHeight: mobile ? 384 : 1024, multisample: 0,
    shader: {
      name: 'Table', uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, amount: { value: 1 } },
      vertexShader: 'uniform mat4 textureMatrix;varying vec4 vUv4;varying vec2 p;void main(){p=position.xy;vUv4=textureMatrix*vec4(position,1.);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: /* glsl */`${noise}
      uniform sampler2D tDiffuse;uniform float amount;varying vec4 vUv4;varying vec2 p;
      void main(){
       vec2 uv=vUv4.xy/vUv4.w;float r=length(p);
       vec3 c=vec3(0.);float spread=.0012+.00004*r;
       for(int i=0;i<9;i++){vec2 o=(vec2(hash12(p*9.+float(i)),hash12(p*7.-float(i)*3.1))-.5)*spread*vec2(1.6,7.);c+=min(texture2D(tDiffuse,uv+o).rgb,vec3(3.));}
       c/=9.;
       float fade=exp(-r*r/16000.);
       gl_FragColor=vec4(c*.34*fade+vec3(.010,.022,.018)*exp(-r*r/9000.),amount*(1.-smoothstep(30.,330.,r)));
      }`,
    },
  })
  const tableMaterial = table.material as T.ShaderMaterial
  tableMaterial.transparent = true; tableMaterial.depthWrite = false
  table.rotation.x = -Math.PI / 2; table.position.y = EGG_DROP; table.renderOrder = -6; scene.add(table)

  let mirrored = true
  return {
    setMirror(size: number): void { mirrored = size > 0; if (size) table.getRenderTarget().setSize(size, size) },
    /** Returns the egg's rotation so the LED cathedral can stay glued to it. */
    update(s: number, cue: Cues, seconds: number, ending: boolean, camera: T.Camera): number {
      const t = applyHinge(cue.hinge), { near, arc, turn } = pose(cue.hinge)
      const settle = 1 - phase(s, 2, 2.34)
      const drift = .12 * Math.sin(seconds * .36) * (ending ? phase(s, SWARM + .5, SWARM + 1) : 1 - phase(s, .2, .9))
      const rotation = s >= 2.34 ? drift * .8 : (drift - .45 * arc + .105 * near - .54 * turn) * settle
      dissolve.value = cue.gilding; time.value = seconds
      // Fully inside, the vault replaces the shell and the model can rest.
      rig.visible = cue.vault < .999
      rig.scale.setScalar(cue.shellScale); rig.position.y = -FLOOR * cue.shellScale; rig.rotation.y = rotation
      table.position.y = pool.position.y = rig.position.y
      pool.visible = mobile && cue.inside < .3; pool.material.uniforms.amount.value = 1 - phase(cue.inside, 0, .3)
      table.visible = mirrored && cue.inside < .3
      tableMaterial.uniforms.amount.value = 1 - phase(cue.inside, 0, .3)
      scene.environmentIntensity = 1 - .72 * cue.inside
      key.intensity = 2 - 1.7 * cue.inside; rim.intensity = 1.6 - 1.3 * cue.inside
      const lit = cue.shine * (1 - cue.inside)
      lamp.intensity = lit * (1 - .75 * cue.gilding) * 420 * (1.2 - .3 * phase(t, .8, 1))
      glowUniforms.amount.value = lit * .2 * (1 - cue.gilding); glow.visible = glowUniforms.amount.value > .001; glow.quaternion.copy(camera.quaternion)
      const closeUp = ending ? 0 : phase(s, .3, .95) * (1 - phase(s, 1.15, 1.7))
      petals.forEach(({ material, base }, i) => {
        material.emissiveIntensity = base * (1 + closeUp * (.9 + .9 * Math.sin(seconds * 1.5 + i * 1.7)))
      })
      if (church) church.visible = cue.hinge > .53 && cue.gilding < .995
      return rotation
    },
  }
}
export type Egg = Awaited<ReturnType<typeof createEgg>>

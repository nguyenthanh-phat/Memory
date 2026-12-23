import * as T from 'three'
import { hangCathedral, solidCathedral } from './cathedral'
import { noise } from './glsl'
import { bake } from './post'
import { bulbMaterial, bulbUniforms, createBulbs, type Bulbs } from './lights'
import type { Cues } from './timeline'

const OFFICE = { x: 165, z: 10, width: 96, height: 30 }
const tint = (hex: string, gain: number): T.Color => new T.Color(hex).multiplyScalar(gain)

function plantStreet(bulbs: Bulbs, density: number): void {
  const amber = tint('#ff9a3d', 2.4), leafA = tint('#4e8f3a', .5), leafB = tint('#b88a35', .55), window = tint('#ffd9a0', .8)
  const lamps: [number, number][] = [[-52, 94], [-18, 94], [22, 94], [54, 92], [-52, 66], [48, 66], [74, 40], [74, 4], [74, -34], [98, 44], [98, -36], [-74, 30], [-74, -10], [-74, -52], [-92, 96], [96, 98]]
  for (const [x, z] of lamps) {
    bulbs.add(x, 8.6, z, amber, 1.5, 0)
    for (let i = 0; i < 26; i++) bulbs.add(x, .4 + i * .31, z, tint('#7c5a35', .3), .11, 0)
  }
  const trees: [number, number, number][] = [[-44, 40, 9], [-46, 12, 11], [-45, -20, 10], [-44, -52, 12], [47, 34, 9], [48, -6, 11], [47, -34, 10], [46, -62, 12], [-78, 74, 13], [82, 118, 12], [-66, 128, 12], [-100, 30, 14], [128, 62, 12], [128, -46, 12], [-34, 150, 11]]
  for (const [x, z, height] of trees) {
    for (let i = 0; i < 620 * density; i++) {
      const a = Math.random() * 6.283, r = Math.cbrt(Math.random()) * height * .46, b = Math.acos(2 * Math.random() - 1)
      bulbs.add(x + r * Math.sin(b) * Math.cos(a), height + r * .72 * Math.cos(b), z + r * Math.sin(b) * Math.sin(a),
        Math.random() < .13 ? window : Math.random() < .55 ? leafA : leafB, .2)
    }
    for (let i = 0; i < 44; i++) bulbs.add(x + Math.sin(i) * .28, i * height * .017, z + Math.cos(i) * .28, amber, .12)
  }
  // Skyline: rows of lit windows, far enough away to stay quiet.
  for (let i = 0; i < 46; i++) {
    const a = i / 46 * 6.283 + Math.random() * .08, r = 186 + Math.random() * 16
    const cx = Math.sin(a) * r, cz = Math.cos(a) * r - 10
    const floors = 3 + Math.floor(Math.random() ** 2 * 7), bays = 4 + Math.floor(Math.random() * 6)
    const color = Math.random() < .3 ? tint('#9fc7ff', .9) : tint('#ffca82', .85)
    for (let y = 0; y < floors; y++) for (let k = 0; k < bays; k++) if (Math.random() < .4) {
      const u = (k - bays / 2) * 3.1
      bulbs.add(cx + Math.cos(a) * u, 4 + y * 3.4, cz - Math.sin(a) * u, color, .6)
    }
    if (floors > 8) for (let k = 0; k < bays * 3; k++) {
      const u = (k / 3 - bays / 2) * 3.1
      bulbs.add(cx + Math.cos(a) * u, 6 + floors * 3.4, cz - Math.sin(a) * u, tint('#cfe4ff', 1.6), .8, 0)
    }
  }
  // Garlands along the Post Office cornices.
  for (const y of [15.6, 22.4]) {
    const half = y > 20 ? 15 : OFFICE.width / 2
    for (let u = -half; u < half; u += .6) bulbs.add(OFFICE.x - (y > 20 ? 1.9 : .8), y, OFFICE.z + u, tint('#ffe2b0', 1.1), .2)
  }
}

function drawPostOffice(): T.CanvasTexture {
  const canvas = document.createElement('canvas'); canvas.width = 2048; canvas.height = 640
  const c = canvas.getContext('2d')
  if (!c) throw new Error('Canvas 2D is unavailable')
  const scale = canvas.width / OFFICE.width, X = (u: number): number => canvas.width / 2 + u * scale, Y = (y: number): number => canvas.height - y * scale
  const wash = (x: number, y: number, w: number, h: number): void => {
    const g = c.createLinearGradient(0, Y(y), 0, Y(y + h))
    g.addColorStop(0, '#fff0c4'); g.addColorStop(.35, '#ecd9a4'); g.addColorStop(.8, '#b9ae86'); g.addColorStop(1, '#dcd6b4')
    c.fillStyle = g; c.fillRect(X(x), Y(y + h), w * scale, h * scale)
  }
  const band = (x: number, w: number, y: number, h: number, color = '#fff8de'): void => {
    c.fillStyle = color; c.fillRect(X(x), Y(y + h), w * scale, h * scale)
    c.fillStyle = '#5d6b50'; c.fillRect(X(x), Y(y), w * scale, 2)
  }
  const arch = (x: number, y: number, w: number, h: number, fill: string, trim = '#fff9e2'): void => {
    const path = (grow: number): void => {
      c.beginPath(); c.moveTo(X(x - w / 2 - grow), Y(y)); c.lineTo(X(x - w / 2 - grow), Y(y + h - w / 2))
      c.arc(X(x), Y(y + h - w / 2), (w / 2 + grow) * scale, Math.PI, 0); c.lineTo(X(x + w / 2 + grow), Y(y)); c.closePath()
    }
    c.fillStyle = trim; path(.32); c.fill(); c.fillStyle = fill; path(0); c.fill()
  }
  wash(-48, 0, 96, 15); wash(-15, 0, 30, 21.5)
  for (let x = -44.5; x < 46; x += 5.9) {
    if (Math.abs(x) < 15.5) continue
    arch(x, 1.2, 2.5, 5.2, '#23433d'); arch(x, 8.3, 2.3, 4.7, '#1c3a37')
    c.fillStyle = '#ffd68d66'; c.fillRect(X(x - 1), Y(4.4), 2 * scale, 2.6 * scale)
    c.fillStyle = '#fffbe8'; c.fillRect(X(x + 2.6), Y(14.4), .5 * scale, 13.6 * scale)
  }
  band(-48, 96, 7, .55); band(-48, 96, 14.4, .9); band(-15, 30, 14.6, .7); band(-15.6, 31.2, 20.8, 1.1)
  for (let x = -12.5; x <= 12.6; x += 3.57) { c.fillStyle = '#20403b'; c.fillRect(X(x - .85), Y(19.8), 1.7 * scale, 3.4 * scale); band(x - 1.1, 2.2, 19.9, .3) }
  for (const x of [-12, 12]) { arch(x, 1.2, 2.6, 5.4, '#23433d'); arch(x, 8.3, 2.4, 4.8, '#1c3a37') }
  arch(0, 0, 15, 14.2, '#d9ca97'); arch(0, 0, 13.4, 13.2, '#1d302b')
  // Clock and radiating iron fan above the doors.
  c.strokeStyle = '#efe3b8'; c.lineWidth = 2.5
  for (let i = 0; i <= 18; i++) {
    const a = Math.PI * i / 18
    c.beginPath(); c.moveTo(X(2 * Math.cos(a)), Y(7.2 + 2 * Math.sin(a))); c.lineTo(X(6.3 * Math.cos(a)), Y(6.6 + 6.3 * Math.sin(a))); c.stroke()
  }
  band(-6.7, 13.4, 5.6, .7)
  c.fillStyle = '#ffb765'; for (const x of [-4.4, 0, 4.4]) c.fillRect(X(x - 1.6), Y(4.6), 3.2 * scale, 4.6 * scale)
  c.fillStyle = '#7d2b1c'; c.fillRect(X(-.9), Y(4.2), 1.8 * scale, 4.2 * scale)
  c.fillStyle = '#fff7da'; c.beginPath(); c.arc(X(0), Y(8.8), 2 * scale, 0, 7); c.fill()
  c.strokeStyle = '#35433a'; c.lineWidth = 5; c.stroke(); c.lineWidth = 4; c.lineCap = 'round'
  for (const [a, r] of [[-Math.PI * .5 + 7.55 * Math.PI / 6, 1], [-Math.PI * .5 + 33 * Math.PI / 30, 1.5]]) {
    c.beginPath(); c.moveTo(X(0), Y(8.8)); c.lineTo(X(r * Math.cos(a)), Y(8.8 - r * Math.sin(a))); c.stroke()
  }
  const texture = new T.CanvasTexture(canvas); texture.colorSpace = T.SRGBColorSpace; texture.anisotropy = 8
  return texture
}

// Redraw the painted facade with bulbs, so it belongs to the same world as the cathedral.
function stippleOffice(bulbs: Bulbs, canvas: HTMLCanvasElement, gap: number): void {
  const pixels = canvas.getContext('2d')?.getImageData(0, 0, canvas.width, canvas.height).data
  if (!pixels) return
  const color = new T.Color()
  for (let y = gap / 2; y < 22; y += gap) for (let u = -OFFICE.width / 2 + gap / 2; u < OFFICE.width / 2; u += gap) {
    const px = Math.floor((u / OFFICE.width + .5) * canvas.width), py = Math.floor(canvas.height - y / OFFICE.width * canvas.width)
    const k = (py * canvas.width + px) * 4
    if (pixels[k + 3] < 200) continue
    color.setRGB(pixels[k] / 255, pixels[k + 1] / 255, pixels[k + 2] / 255, T.SRGBColorSpace)
    const uplight = .27 + .3 * Math.exp(-(y % 14.6) * .22)
    bulbs.add(OFFICE.x - .3, y, OFFICE.z + u, color.multiplyScalar(uplight).clone(), gap * .95, u * .1 + y * .2)
  }
}

function buildTraffic(count: number, uniforms: ReturnType<typeof bulbUniforms>, mirrored: boolean, seed: Float32Array): T.Points {
  const TRAIL = 14, geometry = new T.BufferGeometry()
  const lane: number[] = [], look: number[] = []
  for (let i = 0; i < count; i++) {
    const [a, b, c, d] = seed.subarray(i * 4, i * 4 + 4)
    const sideStreet = i % 3 === 0, forward = a < .5 ? 1 : -1, car = b < .24
    const across = forward * (1.8 + c * 5) , speed = forward * (7 + d * 9)
    for (const half of car ? [-.7, .7] : [0]) for (const front of [0, 1]) for (let k = 0; k < TRAIL; k++) {
      lane.push(b * 997, across + half, sideStreet ? 1 : 0)
      look.push(speed, front, k / TRAIL)
    }
  }
  geometry.setAttribute('position', new T.Float32BufferAttribute(lane, 3))
  geometry.setAttribute('look', new T.Float32BufferAttribute(look, 3))
  const points = new T.Points(geometry, new T.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: T.AdditiveBlending, defines: mirrored ? { MIRRORED: '' } : {},
    vertexShader: /* glsl */`
    attribute vec3 look;varying vec3 vColor;uniform float time,reveal,limit,power,pixels,dpr;
    void main(){
     float along=mod(position.x*3.1+look.x*time,420.)-210.;
     float dir=sign(look.x),front=look.y;
     along+=dir*(front*1.7-look.z*(front>.5?1.2:3.2));
     vec3 p=position.z>.5?vec3(83.+position.y,.85,along):vec3(along,.85,80.+position.y);
     float fade=1.-smoothstep(150.,208.,abs(along));
     vec3 color=front>.5?vec3(1.9,1.6,1.15):vec3(2.3,.13,.04);
     float glow=.75*pow(1.-look.z,2.6)*fade*smoothstep(120.,260.,reveal)*(1.-smoothstep(limit*.88,limit*.96,length(p.xz)));
     float size=front>.5?.66:.6;
     #ifdef MIRRORED
      p.y=-p.y-look.z*1.6;p.x+=sin(time*2.+p.z)*.08;glow*=.55;size*=1.7;
     #endif
     vec4 mv=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;
     float wanted=size*pixels/max(.1,-mv.z);gl_PointSize=clamp(wanted,1.6*dpr,46.*dpr);
     vColor=color*glow*power*clamp(wanted*wanted/(gl_PointSize*gl_PointSize),.3,1.)*smoothstep(2.,7.,-mv.z);
    }`,
    fragmentShader: `varying vec3 vColor;void main(){float r=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(vColor*(exp(-r*r*5.)+exp(-r*r*30.))*(1.-smoothstep(.8,1.,r)),1.);}`,
  }))
  points.frustumCulled = false
  return points
}

const billboard = /* glsl */`varying vec2 v;uniform vec2 size;void main(){v=uv*2.-1.;vec4 c=modelViewMatrix*vec4(0.,0.,0.,1.);c.xy+=position.xy*size;gl_Position=projectionMatrix*c;}`

export function createCity(scene: T.Scene, renderer: T.WebGLRenderer, mobile: boolean) {
  const city = new T.Group(); scene.add(city)
  const uniforms = bulbUniforms(), traffic = bulbUniforms()
  const bulbs = createBulbs()
  const density = mobile ? .5 : 1.15
  hangCathedral(bulbs, density); plantStreet(bulbs, mobile ? .5 : 1)
  const facade = drawPostOffice()
  stippleOffice(bulbs, facade.image as HTMLCanvasElement, mobile ? .5 : .32)
  const geometry = bulbs.build()
  const below = new T.Group(), street = new T.Group()
  const lit = new T.Points(geometry, bulbMaterial(uniforms, false)), reflected = new T.Points(geometry, bulbMaterial(uniforms, true))
  lit.frustumCulled = reflected.frustumCulled = false
  const seed = Float32Array.from({ length: 4 * 90 }, () => Math.random())
  city.add(lit); lit.renderOrder = 4
  below.add(reflected, buildTraffic(mobile ? 50 : 90, traffic, true, seed)); below.renderOrder = -3
  street.add(buildTraffic(mobile ? 50 : 90, traffic, false, seed))
  street.children[0].renderOrder = 4
  below.children.forEach(child => { child.renderOrder = -3 })
  city.add(below, street)

  const dark = new T.ShaderMaterial({
    uniforms: { limit: uniforms.limit }, side: T.DoubleSide,
    vertexShader: 'varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'varying vec3 p;uniform float limit;void main(){if(length(p.xz)>limit)discard;gl_FragColor=vec4(.0033,.0052,.0296,1.);}',
  })
  const solidShape = solidCathedral()
  const solid = new T.Mesh(solidShape, dark), solidBelow = new T.Mesh(solidShape, dark)
  solidBelow.scale.y = -1; solidBelow.renderOrder = -4; solid.renderOrder = -1
  city.add(solid); below.add(solidBelow)

  const officeMaterial = new T.MeshBasicMaterial({ map: facade, transparent: true, opacity: 0, color: 0x5d5646 })
  const officeShape = new T.PlaneGeometry(OFFICE.width, OFFICE.height)
  const office = new T.Mesh(officeShape, officeMaterial), officeBelow = new T.Mesh(officeShape, officeMaterial.clone())
  officeBelow.material.color.setHex(0x4a3f2c); officeBelow.material.side = T.BackSide
  office.rotation.y = officeBelow.rotation.y = -Math.PI / 2
  office.position.set(OFFICE.x, OFFICE.height / 2, OFFICE.z); officeBelow.position.set(OFFICE.x, -OFFICE.height / 2, OFFICE.z)
  officeBelow.scale.y = -1; officeBelow.renderOrder = -4; office.renderOrder = -1
  street.add(office); below.add(officeBelow)

  // The star that hangs between the towers.
  const starUniforms = { power: { value: 0 }, time: { value: 0 }, size: { value: new T.Vector2(15, 24) } }
  const star = new T.Mesh(new T.PlaneGeometry(1, 1), new T.ShaderMaterial({
    uniforms: starUniforms, transparent: true, depthWrite: false, blending: T.AdditiveBlending, vertexShader: billboard,
    fragmentShader: /* glsl */`varying vec2 v;uniform float power,time;
    float ray(vec2 p,float w,float l){return smoothstep(w,0.,abs(p.x)+w*abs(p.y)/l)*step(abs(p.y),l);}
    void main(){
     vec2 p=v*vec2(1.,1.6);p.y-=.38;
     vec2 q=mat2(.7071,-.7071,.7071,.7071)*p;
     float core=ray(p,.1,p.y<0.?1.05:.42)+ray(p.yx,.1,.4)+.8*ray(q,.07,.25)+.8*ray(q.yx,.07,.25);
     float r=length(p);float halo=.24*exp(-r*5.)*(1.+.1*sin(time*1.7));
     gl_FragColor=vec4((vec3(1.,.8,.42)*min(core,1.4)*2.4+vec3(1.,.6,.25)*halo)*power*smoothstep(1.,.6,length(v)),1.);
    }`,
  }))
  star.position.set(0, 23, 14); star.renderOrder = 6; star.frustumCulled = false; city.add(star)
  const hazeUniforms = { power: { value: 0 }, size: { value: new T.Vector2(170, 110) } }
  const haze = new T.Mesh(star.geometry, new T.ShaderMaterial({
    uniforms: hazeUniforms, transparent: true, depthWrite: false, blending: T.AdditiveBlending, vertexShader: billboard,
    fragmentShader: `varying vec2 v;uniform float power;void main(){float r=length(v);float f=pow(max(0.,1.-r),2.4);gl_FragColor=vec4(mix(vec3(.09,.1,.38),vec3(.12,.19,.36),v.y*.5+.5)*f*power,1.);}`,
  }))
  haze.position.set(0, 24, -40); haze.renderOrder = -2; haze.frustumCulled = false; city.add(haze)

  const groundUniforms = { amount: { value: 0 }, time: uniforms.time, reveal: uniforms.reveal, limit: uniforms.limit }
  const asphalt = new T.ShaderMaterial({
    uniforms: groundUniforms, transparent: true, depthWrite: true,
    vertexShader: 'varying vec3 w;void main(){w=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: /* glsl */`${noise}
    varying vec3 w;uniform float amount,time,reveal,limit;
    float pool(vec2 p,float r){return exp(-dot(p,p)/(r*r));}
    void main(){
     vec2 p=w.xz;float r=length(p);
     float wet=smoothstep(.36,.68,noise2(p*.11)*.65+noise2(p*.43)*.35);
     float grain=noise2(p*5.)*.5+noise2(p*17.)*.5;
     bool plaza=abs(p.x)<40.&&p.y<66.&&p.y>-90.||p.x>94.;
     vec2 tile=abs(fract(p/(plaza?1.6:900.))-.5);
     float joint=plaza?smoothstep(.485,.5,max(tile.x,tile.y))*(1.-smoothstep(30.,110.,distance(cameraPosition.xz,p))):0.;
     vec3 base=mix(vec3(.011,.012,.016),vec3(.022,.021,.023),grain)*(1.-.45*joint);
     vec2 q=abs(p-vec2(0.,-24.))-vec2(16.,38.);float d=length(max(q,0.));
     float rise=smoothstep(0.,120.,reveal);
     vec3 light=vec3(.055,.075,.24)*exp(-d*.055)+vec3(.11,.14,.2)*exp(-abs(length(max(abs(p-vec2(0.,-22.))-vec2(32.,52.),0.)))*.35)*step(16.,abs(p.x)+abs(p.y+24.)*.0);
     light+=vec3(.34,.25,.12)*exp(-max(0.,163.-p.x)*.05)*smoothstep(64.,34.,abs(p.y-10.));
     for(int i=0;i<4;i++){float x=-52.+float(i)*36.;light+=vec3(.34,.17,.05)*pool(p-vec2(x,94.),15.);}
     light+=vec3(.34,.17,.05)*(pool(p-vec2(74.,40.),13.)+pool(p-vec2(74.,4.),13.)+pool(p-vec2(98.,44.),13.)+pool(p-vec2(-74.,30.),13.)+pool(p-vec2(48.,66.),13.)+pool(p-vec2(-52.,66.),13.));
     float kerb=smoothstep(.35,.0,abs(abs(p.y-80.)-9.2))*step(abs(p.x),200.);
     float dash=smoothstep(.14,.0,abs(p.y-80.))*step(.55,fract(p.x/7.));
     vec3 color=base+(light*(.32+.68*grain)+vec3(.2,.15,.09)*(kerb*.35+dash*.35))*rise*(1.-.55*wet);
     float alpha=mix(.93,.66,wet);
     float edge=1.-smoothstep(limit*.985,limit,r);
     gl_FragColor=vec4(color,alpha*edge*amount);
     if(gl_FragColor.a<.004)discard;
    }`,
  })
  const lightMap = (): T.ShaderMaterial => {
    const brush = asphalt.clone()
    Object.assign(brush, { blending: T.NoBlending, depthTest: false, depthWrite: false, side: T.DoubleSide })
    brush.uniforms.amount.value = 1; brush.uniforms.reveal.value = brush.uniforms.limit.value = 1e4
    brush.vertexShader = 'varying vec3 w;void main(){w=vec3(position.x*226.,0.,position.y*226.);gl_Position=vec4(position.xy,0.,1.);}'
    const map = bake(renderer, new T.Mesh(new T.PlaneGeometry(2, 2), brush), 1024, 1024)
    const speck = new T.DataTexture(Uint8Array.from({ length: 64 * 64 }, () => Math.random() * 255), 64, 64, T.RedFormat)
    speck.wrapS = speck.wrapT = T.RepeatWrapping; speck.magFilter = T.LinearFilter; speck.minFilter = T.LinearMipmapLinearFilter
    speck.generateMipmaps = true; speck.needsUpdate = true
    return new T.ShaderMaterial({
      uniforms: { ...groundUniforms, map: { value: map }, speck: { value: speck } }, transparent: true,
      vertexShader: asphalt.vertexShader,
      fragmentShader: /* glsl */`varying vec3 w;uniform sampler2D map,speck;uniform float amount,reveal,limit;
      void main(){
       vec4 c=texture2D(map,w.xz/452.+.5);
       float grain=texture2D(speck,w.xz*.09).r;
       float edge=1.-smoothstep(limit*.985,limit,length(w.xz));
       gl_FragColor=vec4(c.rgb*(.42+.52*grain)*(.35+.65*smoothstep(0.,120.,reveal)),c.a*edge*amount);
       if(gl_FragColor.a<.004)discard;
      }`,
    })
  }
  const ground = new T.Mesh(new T.CircleGeometry(mobile ? 226 : 620, 72).rotateX(-Math.PI / 2), mobile ? lightMap() : asphalt)
  ground.renderOrder = -1.5; city.add(ground)

  return {
    /** Draw only part of the bulbs, a little brighter, on slower GPUs. */
    setDetail(share: number): void {
      geometry.setDrawRange(0, Math.floor(geometry.attributes.position.count * share))
      uniforms.boost.value = share ** -.3
    },
    update(cue: Cues, time: number, rotation: number, pixels: number, dpr: number): void {
      city.visible = cue.lights > .001
      if (!city.visible) return
      city.rotation.y = rotation
      // Bulbs switch on from the cathedral door outwards.
      uniforms.reveal.value = 78 * cue.lights + 460 * cue.city
      uniforms.power.value = .35 + .65 * cue.lights
      uniforms.limit.value = traffic.limit.value = cue.shellScale * 1.78
      traffic.reveal.value = uniforms.reveal.value; traffic.power.value = cue.city
      for (const set of [uniforms, traffic]) { set.time.value = time; set.pixels.value = pixels; set.dpr.value = dpr }
      groundUniforms.amount.value = cue.ground; ground.visible = below.visible = cue.ground > .004
      street.visible = cue.city > .002
      const roomy = T.MathUtils.smoothstep(cue.shellScale, 100, 118)
      officeMaterial.opacity = roomy; officeBelow.material.opacity = roomy * .8
      starUniforms.power.value = T.MathUtils.smoothstep(cue.lights, .55, 1); starUniforms.time.value = time
      hazeUniforms.power.value = cue.inside * .8
      solid.visible = cue.gilding > .1
    },
  }
}
export type City = ReturnType<typeof createCity>

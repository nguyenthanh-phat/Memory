import * as T from 'three'
import { noise } from './glsl'
import type { Cues } from './timeline'

// Night sky, out-of-focus city bokeh behind the egg, and drifting gold dust.
export function createAtmosphere(scene: T.Scene, mobile: boolean) {
  const sky = { night: { value: 0 }, warm: { value: 0 } }
  const dome = new T.Mesh(new T.SphereGeometry(1500, 32, 20), new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, uniforms: sky,
    vertexShader: 'varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: /* glsl */`${noise}varying vec3 d;uniform float night,warm;
    void main(){
     float y=max(0.,d.y);
     float cloud=noise2(d.xz/(y+.28)*2.2)*.6+noise2(d.xz/(y+.28)*5.)*.4;
     vec3 city=mix(vec3(.058,.036,.027),vec3(.010,.012,.024),smoothstep(0.,.36,y))*(.55+.8*cloud);
     vec3 room=vec3(.004,.011,.010)+vec3(.012,.042,.034)*exp(-7.*dot(d.xy-vec2(0.,-.02),d.xy-vec2(0.,-.02)));
     vec3 c=mix(room,city,night)+warm*vec3(.022,.012,.004)*exp(-8.*dot(d.xy,d.xy));
     gl_FragColor=vec4(c+(hash12(gl_FragCoord.xy)-.5)*.004,1.);
    }`,
  }))
  dome.renderOrder = -20; dome.frustumCulled = false; scene.add(dome)

  const pointer = { time: { value: 0 }, amount: { value: 1 }, pixels: { value: 800 }, dpr: { value: 1 } }
  const palette = ['#2b49ff', '#12b97a', '#7a45ff', '#ff9440', '#ffbe6b', '#46c6ff'].map(hex => new T.Color(hex))
  const spots = Array.from({ length: mobile ? 46 : 80 }, (_, i) => ({
    at: [(Math.random() - .5) * 760, -46 + Math.random() ** 2.2 * 210, -330 - Math.random() * 260], color: palette[i % palette.length], size: 16 + Math.random() * 34 }))
  const bokehShape = new T.BufferGeometry()
  bokehShape.setAttribute('position', new T.Float32BufferAttribute(spots.flatMap(spot => spot.at), 3))
  bokehShape.setAttribute('tint', new T.Float32BufferAttribute(spots.flatMap(spot => spot.color.toArray()), 3))
  bokehShape.setAttribute('size', new T.Float32BufferAttribute(spots.map(spot => spot.size), 1))
  const bokeh = new T.Points(bokehShape, new T.ShaderMaterial({
    uniforms: pointer, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    vertexShader: 'attribute vec3 tint;attribute float size;varying vec3 c;uniform float time,pixels,amount;void main(){c=tint*(.034+.02*sin(time*.5+size*9.))*amount;vec4 m=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*m;gl_PointSize=size*pixels/-m.z;}',
    fragmentShader: 'varying vec3 c;void main(){float r=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(c*(1.-smoothstep(.72,1.,r))*(.7+.4*smoothstep(.4,.9,r)),1.);}',
  }))
  bokeh.renderOrder = -19; bokeh.frustumCulled = false; scene.add(bokeh)

  const motes = { time: { value: 0 }, box: { value: 300 }, pixels: pointer.pixels, dpr: pointer.dpr, gain: { value: 1 }, burst: { value: 0 } }
  const dustShape = new T.BufferGeometry(), total = mobile ? 420 : 900
  dustShape.setAttribute('position', new T.Float32BufferAttribute(Array.from({ length: total * 3 }, () => Math.random()), 3))
  const dust = new T.Points(dustShape, new T.ShaderMaterial({
    uniforms: motes, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    vertexShader: /* glsl */`uniform float time,box,pixels,dpr,gain,burst;varying float a;
    void main(){
     // Wrap a small cloud around the camera so dust exists at every scale.
     vec3 drift=vec3(sin(time*.11+position.z*20.),time*(.35+burst),cos(time*.09+position.x*20.))*.03;
     vec3 p=(fract(position+drift-cameraPosition/box)-.5)*box+cameraPosition;
     vec4 m=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*m;
     float size=box*.0016*(.4+position.x)*pixels/max(.1,-m.z);
     gl_PointSize=clamp(size,1.4*dpr,9.*dpr);
     a=gain*(.35+.65*sin(time*(.5+position.y)+position.z*50.))*smoothstep(.5,.3,length(p-cameraPosition)/box)*smoothstep(.02,.09,-m.z/box);
    }`,
    fragmentShader: 'varying float a;void main(){float r=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(vec3(1.,.72,.34)*max(0.,a)*exp(-r*r*4.),1.);}',
  }))
  dust.renderOrder = 9; dust.frustumCulled = false; scene.add(dust)
  return {
    update(cue: Cues, time: number, camera: T.Camera, pixels: number, dpr: number): void {
      dome.position.copy(camera.position); dome.quaternion.identity()
      sky.night.value = 0; sky.warm.value = cue.shine * (1 - cue.inside)
      pointer.time.value = time; pointer.pixels.value = pixels; pointer.dpr.value = dpr
      pointer.amount.value = 1 - cue.inside; bokeh.visible = cue.inside < .99
      motes.time.value = time; motes.gain.value = .5 + cue.shine * .3 - cue.inside * .35
      motes.box.value = cue.inside > .9 ? 36 : 320
    },
  }
}

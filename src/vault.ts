import * as T from 'three'
import { noise } from './glsl'
import { eggRadius } from './egg'
import { bake } from './post'
import { EGG_SCALE, INNER_SCALE, type Cues } from './timeline'

// The inside of the closed egg: night-blue enamel, gold ribs that meet at the
// top, engraved stars, and the rose window of the shell seen from within.
const GROWTH = INNER_SCALE / EGG_SCALE
export const wallRadius = (y: number): number => eggRadius(y / GROWTH) * GROWTH * .96

export function createVault(scene: T.Scene, renderer: T.WebGLRenderer, lite: boolean) {
  const profile = Array.from({ length: 72 }, (_, i) => {
    const f = i / 71, y = T.MathUtils.lerp(-40, 93.7 * GROWTH * .985, lite ? f ** 1.6 : 1 - (1 - f) ** 1.6)
    return new T.Vector2(Math.max(.01, wallRadius(y)), y)
  })
  const uniforms = { alpha: { value: 0 }, time: { value: 0 }, lit: { value: 1 } }
  const painted = new T.ShaderMaterial({
    uniforms, side: T.BackSide, transparent: true,
    vertexShader: 'varying vec3 w;void main(){w=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: /* glsl */`${noise}
    varying vec3 w;uniform float alpha,time,lit;
    const float TAU=6.2831853;
    float grain;
    float line(float d,float width){float aa=grain;return 1.-smoothstep(width,width+aa*1.5,abs(d));}
    vec3 rose(vec2 p,out float cover){
     grain=max(length(dFdx(p)),length(dFdy(p)));
     float r=length(p),a=atan(p.x,p.y);
     float id=floor(a/TAU*12.+.5),local=(fract(a/TAU*12.+.5)-.5)*TAU/12.;
     float across=abs(sin(local))*r,along=(r-.22)/.62;
     float petal=smoothstep(0.,.02,.155*pow(max(0.,sin(3.14159*pow(clamp(along,0.,1.),.62))),.55)*smoothstep(.0,.35,along+.12)-across)*step(0.,along)*step(along,1.);
     float k=mod(id+12.,4.);
     vec3 glass=k<.5?vec3(0.,.62,.5):k<1.5?vec3(.1,.2,.95):k<2.5?vec3(1.,.55,.06):vec3(.85,.03,.12);
     float vein=.8+.2*sin(along*22.+across*34.);
     float gold=line(r-.93,.028)+line(r-.86,.008)+line(r-.19,.02)+line(r-.985,.009);
     for(int i=0;i<1;i++){float b=(fract(a/TAU*24.)-.5)*TAU/24.;gold+=line(length(vec2(sin(b)*.895,r-.895)),.016);}
     cover=1.-smoothstep(1.,1.01,r);
     vec3 c=glass*petal*vein*(1.15-.5*r)+vec3(1.,.7,.32)*min(gold,1.)*.62;
     return c+vec3(1.,.75,.4)*exp(-r*r*70.)*.7;
    }
    void main(){
     float a=atan(w.x,-w.z),r=length(w.xz),h=w.y;
     float metres=max(length(dFdx(w)),length(dFdy(w)));grain=metres;
     float top=clamp(h/${(94 * GROWTH).toFixed(1)},0.,1.);
     vec3 enamel=mix(vec3(.012,.022,.075),vec3(.006,.055,.05),smoothstep(.05,.7,top));
     enamel*=.75+.5*noise2(vec2(a*14.,h*.03));
     // City light climbs the wall from the plaza.
     vec3 c=enamel+vec3(.024,.03,.105)*exp(-max(h,0.)*.013)*lit+vec3(.10,.055,.018)*exp(-max(h,0.)*.05);
     float rib=(fract(a/TAU*24.+.5)-.5)*TAU/24.*r;
     float ribs=line(rib,.85)+.55*line(abs(rib)-2.6,.22);
     float flank=exp(-abs(rib)*.28);
     float bands=line(h-88.,1.1)+.6*line(h-84.,.25)+.6*line(h-92.,.25)+line(h-196.,1.)+.6*line(h-200.,.25)+line(h-330.,1.);
     float bead=(fract(a/TAU*192.)-.5)*TAU/192.*r;
     bands+=.8*(1.-smoothstep(1.2,1.6,length(vec2(bead,h-96.))));
     // Pointed arches between the ribs, like the frames of small icons.
     float bay=abs(rib);float half_=TAU/48.*r;float x=half_-bay;
     float arch=line(length(vec2(bay-half_+x*0.,0.))*0.+length(vec2(x+9.,max(h-58.,0.)))-half_*.86-4.5,.42)*step(4.,h)*step(h,86.);
     vec2 cell=vec2(a*46.,h*.105);vec2 id=floor(cell),q=fract(cell)-.5;
     float star=step(.72,hash12(id))*smoothstep(100.,130.,h);
     q-=(vec2(hash12(id+3.1),hash12(id+7.7))-.5)*.5;
     float tw=.55+.45*sin(time*(.6+hash12(id)*1.8)+hash12(id+1.)*40.);
     float spark=star*(max(0.,1.-abs(q.x)*22.)*max(0.,1.-abs(q.y)*7.)+max(0.,1.-abs(q.y)*22.)*max(0.,1.-abs(q.x)*7.))*tw*(1.-smoothstep(.6,.85,top));
     float metal=.55+.45*sin(h*.05+a*9.+1.3);
     vec3 gold=mix(vec3(.38,.2,.06),vec3(1.,.72,.34),metal);
     c+=vec3(.05,.03,.012)*flank;
     c=mix(c,gold*(.32+.42*exp(-max(h,0.)*.006)),clamp(ribs+bands+arch,0.,1.)*.85);
     c+=vec3(1.,.8,.46)*spark*.95;
     float cover;
     for(int i=0;i<4;i++){
      float side=float(i)*TAU/4.;float d=mod(a-side+TAU*.5,TAU)-TAU*.5;
      vec2 p=vec2(d*r,h-148.)/43.;
      if(dot(p,p)<9.){
       vec3 glass=rose(p,cover);
       c=mix(c,glass+vec3(.01,.012,.03),cover);
       c+=vec3(.22,.17,.3)*exp(-max(length(p)-1.,0.)*3.4)*(1.-cover)*.55;
      }
     }
     c=mix(vec3(.004,.006,.014),c,smoothstep(-1.5,0.,h));
     c+=(hash12(gl_FragCoord.xy)-.5)*.006;
     gl_FragColor=vec4(max(c,0.),alpha);
    }`,
  })
  // The ornament repeats every quarter turn, so one quarter is painted into a
  // texture and the phone only looks it up.
  const quarter = (): T.ShaderMaterial => {
    const rows = profile.length, columns = 33, position: number[] = [], place: number[] = [], index: number[] = []
    profile.forEach(({ x: radius, y }, j) => {
      for (let i = 0; i < columns; i++) {
        const u = i / (columns - 1), a = (u - .5) * Math.PI / 2
        position.push(Math.sin(a) * radius, y, -Math.cos(a) * radius); place.push(u * 2 - 1, j / (rows - 1) * 2 - 1)
        if (i && j) { const k = j * columns + i; index.push(k - columns - 1, k - columns, k, k - columns - 1, k, k - 1) }
      }
    })
    const sheet = new T.BufferGeometry(); sheet.setIndex(index)
    sheet.setAttribute('position', new T.Float32BufferAttribute(position, 3)); sheet.setAttribute('place', new T.Float32BufferAttribute(place, 2))
    const brush = painted.clone(); brush.uniforms.alpha.value = 1; brush.uniforms.time.value = 2
    brush.side = T.DoubleSide; brush.blending = T.NoBlending; brush.depthTest = false
    brush.vertexShader = 'attribute vec2 place;varying vec3 w;void main(){w=position;gl_Position=vec4(place,0.,1.);}'
    const map = bake(renderer, new T.Mesh(sheet, brush), 1024, 2048)
    return new T.ShaderMaterial({
      uniforms: { map: { value: map }, alpha: uniforms.alpha }, side: T.BackSide, transparent: true,
      vertexShader: 'varying vec2 v;void main(){v=vec2(2.5-4.*uv.x,uv.y);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: 'varying vec2 v;uniform sampler2D map;uniform float alpha;void main(){gl_FragColor=vec4(texture2D(map,v).rgb,alpha);}',
    })
  }
  const shell = new T.Mesh(new T.LatheGeometry(profile, lite ? 72 : 128), lite ? quarter() : painted)
  shell.renderOrder = -10; shell.frustumCulled = false; scene.add(shell)
  // Closes the vault below the street, where only reflections are visible.
  const base = new T.Mesh(new T.CircleGeometry(230, 64).rotateX(-Math.PI / 2), new T.ShaderMaterial({
    uniforms: { alpha: uniforms.alpha }, transparent: true,
    vertexShader: 'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'uniform float alpha;void main(){gl_FragColor=vec4(.004,.006,.014,alpha);}',
  }))
  base.position.y = -39.5; base.renderOrder = -10; scene.add(base)
  return {
    update(cue: Cues, time: number): void {
      shell.visible = base.visible = cue.vault > .001
      uniforms.alpha.value = cue.vault; uniforms.time.value = time; uniforms.lit.value = cue.lights
    },
  }
}

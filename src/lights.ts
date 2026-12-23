import * as T from 'three'

// Every bulb in the city is one point. Points are generated once on the CPU
// and animated entirely in the vertex shader.
export interface Bulbs { add(x: number, y: number, z: number, color: T.Color, size?: number, phase?: number, outline?: boolean): void; build(): T.BufferGeometry }

export const createBulbs = (): Bulbs => {
  const position: number[] = [], color: number[] = [], info: number[] = [], order: number[] = []
  return {
    add(x, y, z, tint, size = .17, strand = Math.random() * 6.283, outline = false) {
      position.push(x, y, z); color.push(tint.r, tint.g, tint.b); info.push(size, strand, Math.random()); order.push(Math.random() - (outline ? 1 : 0))
    },
    build() {
      // Outlines first, then the curtains in random order: any prefix of the
      // buffer is a complete drawing with evenly thinned strings.
      const ranked = order.map((_, i) => i).sort((a, b) => order[a] - order[b])
      const arrange = (list: number[]): number[] => ranked.flatMap(i => [list[i * 3], list[i * 3 + 1], list[i * 3 + 2]])
      const geometry = new T.BufferGeometry()
      geometry.setAttribute('position', new T.Float32BufferAttribute(arrange(position), 3))
      geometry.setAttribute('tint', new T.Float32BufferAttribute(arrange(color), 3))
      geometry.setAttribute('info', new T.Float32BufferAttribute(arrange(info), 3))
      return geometry
    },
  }
}

export interface BulbUniforms {
  [name: string]: T.IUniform
  time: T.IUniform<number>; boost: T.IUniform<number>; reveal: T.IUniform<number>; limit: T.IUniform<number>; power: T.IUniform<number>
  pixels: T.IUniform<number>; dpr: T.IUniform<number>
}
export const bulbUniforms = (): BulbUniforms =>
  ({ time: { value: 0 }, boost: { value: 1 }, reveal: { value: 0 }, limit: { value: 1e4 }, power: { value: 1 }, pixels: { value: 800 }, dpr: { value: 1 } })

export const bulbMaterial = (uniforms: BulbUniforms, mirrored: boolean): T.ShaderMaterial => new T.ShaderMaterial({
  uniforms, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
  defines: mirrored ? { MIRRORED: '' } : {},
  vertexShader: /* glsl */`
  attribute vec3 tint;attribute vec3 info;varying vec3 vColor;
  uniform float boost,time,reveal,limit,power,pixels,dpr;
  void main(){
   vec3 p=position;float size=info.x;
   float outside=max(step(34.,abs(p.x)),max(step(32.,p.z),step(p.z,-76.)));
   float travel=length(p.xz)*.8+p.y*1.15+outside*55.;
   float on=smoothstep(travel,travel+16.,reveal)*(1.-smoothstep(limit*.94,limit,length(p.xz)));
   float front=on*(1.-smoothstep(travel+16.,travel+60.,reveal));
   float wave=.5+.5*sin(p.y*.42-time*1.5+info.y);
   float twinkle=.62+.38*sin(time*(1.2+3.4*info.z)+info.z*91.);
   float glow=(1.5+2.3*wave*wave)*twinkle+front*3.;
   #ifdef MIRRORED
    float depth=p.y;p.y=-p.y;
    p.x+=sin(depth*.9+time*1.1+p.z*.7)*(.1+depth*.018);
    p.z+=sin(depth*.6-time*.9+p.x*.5)*(.1+depth*.018);
    glow*=.55*exp(-depth*.022);size*=1.75;
   #endif
   vec4 mv=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;
   float wanted=size*sqrt(boost)*pixels/max(.1,-mv.z);
   float drawn=clamp(wanted,1.7*dpr,26.*dpr);
   gl_PointSize=drawn;
   float coverage=clamp(wanted*wanted/(drawn*drawn),.34,1.);
   vColor=tint*boost*glow*on*power*coverage*smoothstep(.5,3.,-mv.z);
  }`,
  fragmentShader: /* glsl */`
  varying vec3 vColor;
  void main(){
   float r=length(gl_PointCoord-.5)*2.;
   float a=exp(-r*r*3.6)*(1.-smoothstep(.75,1.,r));
   gl_FragColor=vec4(vColor*(a+.9*exp(-r*r*18.)),1.);
  }`,
})

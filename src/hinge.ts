import * as T from 'three'
import {pose} from './motion'

// Retain Blender's pivot and poses. Parameterize the move by projected travel
// of the finial and front lip, with short acceleration and braking zones.
export function makeHinge(root:T.Group,mixer:T.AnimationMixer){
 const lid=root.getObjectByName('04_Upper')!
 const church=root.getObjectByName('05_Cathedral')!
 mixer.setTime(0)
 const shut=lid.quaternion.clone(),low=church.position.clone()
 mixer.setTime(3.85)
 const opened=lid.quaternion.clone(),high=church.position.clone()
 mixer.setTime(0)
 const count=192,table=[0]
 const a=new T.Vector3(),b=new T.Vector3(),tip=new T.Vector3(),lip=new T.Vector3()
 const spin=new T.Quaternion(),axis=new T.Vector3(0,1,0)
 const view=new T.Quaternion(),side=new T.Vector3(1,0,0)
 const pivot=lid.position,center=new T.Vector3(),q=new T.Quaternion()
 for(let i=0;i<=count;i++){
  const f=i/count,u=.535+f*.265
  const {near,arc,turn,lid:lift}=pose(u)
  q.slerpQuaternions(shut,opened,f*f*(3-2*f))
  spin.setFromAxisAngle(axis,-.45*arc+.105*near-.54*turn)
  view.setFromAxisAngle(side,Math.atan((1.1+turn*6+near*1.55)/19))
  center.set(0,3.55+near*.34-.22*lift,-turn*.68)
  tip.set(0,4.7,1.855);lip.set(0,0,3.66)
  for(const v of [tip,lip]){
   v.applyQuaternion(q).add(pivot).applyQuaternion(spin).sub(center).applyQuaternion(view).multiplyScalar(1/(1-near*.36))
   v.x+=(-.035*turn+.016*arc)*16;v.y-=.18*near;v.z=0
  }
  if(i)table.push(table[i-1]+.90*a.distanceTo(tip)+.10*b.distanceTo(lip)+.55/count)
  a.copy(tip);b.copy(lip)
 }
 function retime(t:number){
  const f=T.MathUtils.clamp((t-.535)/.265,0,1)
  const travel=table[count]*f
  let l=0,r=count
  while(r-l>1){const mid=(l+r)>>1;if(table[mid]>travel)r=mid;else l=mid}
  const v=(l+(travel-table[l])/(table[r]-table[l]))/count
  const edge=Math.min(1,f*7,(1-f)*7); const blend=.965*edge*edge*(3-2*edge)
  return .535+.265*(f+(v-f)*blend)
 }
 return (t:number)=>{
  const u=t>.535&&t<.8?retime(t):t
  const f=T.MathUtils.clamp((u-.535)/.265,0,1)
  const h=T.MathUtils.clamp((u-.8)/.176,0,1)
  lid.quaternion.slerpQuaternions(shut,opened,f*f*(3-2*f))
  church.position.lerpVectors(low,high,h*h*(3-2*h))
  return u
 }
}


type Input='wheel'|'touch'|'trackpad'|'native'
export class InputMotion {
 private kind:Input='native'
 private position:number
 private filtered:number
 private velocity=0
 private cruise=0
 private lastFrame=0
 private lastWheel=-Infinity
 private lastInput=-Infinity
 private untilFine=0
 private sign=0
 private cadence=.44
 private second=false
 constructor(initial:number){
  this.position=this.filtered=initial
  const use=(kind:Input)=>{this.kind=kind;this.lastInput=performance.now()}
  // Wheel notches update one destination; animation never restarts per event.
  window.addEventListener('wheel',e=>{
   if(e.defaultPrevented||e.ctrlKey||e.metaKey||e.shiftKey||!e.deltaY||Math.abs(e.deltaX)>Math.abs(e.deltaY))return
   const now=performance.now(),gap=(now-this.lastWheel)/1000
   const mode=e.deltaMode,delta=Math.abs(e.deltaY)
   if(mode===0&&(e.deltaX!==0||(delta<26&&gap<.07)||(!Number.isInteger(delta)&&gap<.024)))this.untilFine=now+190
   this.lastWheel=now
   if(mode===0&&now<this.untilFine){use('trackpad');return}
   const sign=Math.sign(e.deltaY)
   const range=Math.max(1,document.body.scrollHeight-innerHeight)
   const step=Math.min(.25,delta*(mode===1?36:mode===2?innerHeight:1)/range)
   const fresh=this.kind!=='wheel'||gap>.86||sign!==this.sign
   if(fresh){
    this.cadence=.44
    this.cruise=step/.58;this.second=true
   }else{
    const period=Math.min(.64,Math.max(.033,gap))
    this.cadence=this.second?Math.max(.12,period):this.cadence+(period-this.cadence)*(period<.14?.55:.23)
    this.cruise+=(step/this.cadence-this.cruise)*(this.second?.97:period<.14?.5:.35);this.second=false
   }
   this.sign=sign
   use('wheel')
  },{passive:true})
  window.addEventListener('touchstart',()=>use('touch'),{passive:true})
  window.addEventListener('touchmove',()=>use('touch'),{passive:true})
  window.addEventListener('pointerdown',e=>use(e.pointerType==='touch'?'touch':'native'),{passive:true})
  window.addEventListener('keydown',()=>use('native'))
  window.addEventListener('resize',()=>use('native'))
 }
 sample(goal:number,ms:number,reduced:boolean){
  const elapsed=ms-this.lastFrame
  const dt=Math.min(.05,Math.max(.0001,elapsed/1000))
  this.lastFrame=ms
  if(reduced||elapsed>350){
   this.velocity=0
   return this.position=this.filtered=goal
  }
  if(this.kind==='wheel'&&ms-this.lastInput<1800){
   this.filtered=goal
   const distance=goal-this.position,remaining=Math.abs(distance)
   if(remaining<.000002){this.velocity=0;return this.position=goal}
   // Hold speed during the space between ticks. Limit backlog on fast flicks,
   // then brake according to the actual distance left, including after reversal.
   const limit=Math.max(this.cruise,remaining/Math.max(.4,this.cadence+.25))
   const speed=Math.min(limit,remaining*7.4)
   const desired=Math.sign(distance)*speed
   const reversing=desired*this.velocity<0
   const response=reversing?.036:remaining*7.4<limit?.034:.105
   const blend=1-Math.exp(-dt/response)
   this.velocity+=(desired-this.velocity)*blend
   const travel=this.velocity*dt
   if(travel*distance>0&&Math.abs(travel)>=remaining){this.position=goal;this.velocity=0}
   else this.position=Math.max(0,Math.min(1,this.position+travel))
  }else{
   this.velocity=0
   const lag=this.kind==='touch'?.018:this.kind==='trackpad'?.02:.026
   const weight=Math.exp(-dt/lag)
   this.filtered=goal+(this.filtered-goal)*weight
   this.position=this.filtered+(this.position-this.filtered)*weight
   if(Math.abs(this.position-goal)<.000001)this.position=goal
  }
  return this.position
 }
}



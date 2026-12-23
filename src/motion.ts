export function phase(t:number,a:number,b:number){
 const v=Math.min(1,Math.max(0,(t-a)/(b-a)))
 return v*v*(3-2*v)
}
export function pose(t:number){
 const near=phase(t,.025,.35)-phase(t,.405,.665)
 const arc=phase(t,.02,.285)-phase(t,.28,.615)
 const turn=phase(t,.435,.885)
 const lid=phase(t,.535,.814)
 const rise=phase(t,.795,.976)
 const shine=phase(t,.574,.795)
 return {near,arc,turn,lid,rise,shine}
}



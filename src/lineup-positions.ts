export const shortPositions:Record<string,string>={GK:'GOALKEEPER',DF:'DEFENDER',MD:'MIDFIELDER',FD:'FORWARD'};
export function parsePlayerLine(line:string){
 const match=line.trim().match(/^(.*?)\s*(?:[-,:|]\s*|\s+|\(\s*)(GK|DF|MD|FD)\s*\)?$/i);
 return match&&match[1].trim()?{name:match[1].trim(),position:shortPositions[match[2].toUpperCase()]}:{name:line.trim(),position:'UTILITY'};
}
export type Positioned={registrationId:string;preferredPosition:string;position:string;side:string;starter:boolean;x:number;y:number};
export function formationSlots(value:string,side:string){
 const rows=[1,...value.split('-').map(Number)];
 return rows.flatMap((count,row)=>Array.from({length:count},(_,col)=>({side,starter:true,position:row===0?'GOALKEEPER':row===rows.length-1?'FORWARD':row===1?'DEFENDER':'MIDFIELDER',x:100*(col+1)/(count+1),y:88-row*74/(rows.length-1)})));
}
// Reserve every preferred-position slot before using anyone as a fallback.
export function fillSlots<T extends Positioned>(players:T[],slots:ReturnType<typeof formationSlots>):{assigned:T[];remaining:T[]}{
 const pool=[...players],filled=new Map<number,T>();
 slots.forEach((slot,i)=>{const index=pool.findIndex(p=>p.preferredPosition===slot.position);if(index>=0)filled.set(i,{...pool.splice(index,1)[0],...slot})});
 slots.forEach((slot,i)=>{if(!filled.has(i)&&pool.length)filled.set(i,{...pool.shift()!,...slot})});
 return {assigned:[...filled.values()],remaining:pool};
}
export function balancePlayers<T extends Positioned>(players:T[],home:string,away:string):T[]{
 const a=formationSlots(home,'HOME'),b=formationSlots(away,'AWAY');
 const slots=Array.from({length:Math.max(a.length,b.length)},(_,i)=>[a[i],b[i]]).flat().filter(Boolean);
 const {assigned,remaining}=fillSlots(players,slots);
 const counts={HOME:assigned.filter(p=>p.side==='HOME').length,AWAY:assigned.filter(p=>p.side==='AWAY').length};
 const bench=remaining.map(p=>{const side=counts.HOME<=counts.AWAY?'HOME':'AWAY';counts[side]++;return {...p,side,starter:false}});
 const byId=new Map([...assigned,...bench].map(p=>[p.registrationId,p]));return players.map(p=>byId.get(p.registrationId)!);
}

// ---- Ratings (1–10, set by organisers). Unrated players count as an average 5. ----
export const DEFAULT_RATING=5;
export type Rated=Positioned&{rating:number|null};

// A player out of their preferred line counts for less; keepers in or out of goal count for much less.
export function effectiveRating(rating:number|null|undefined,preferred:string,slotPosition:string){
 const base=rating??DEFAULT_RATING;
 if(preferred===slotPosition||preferred==='UTILITY')return base;
 return base-(preferred==='GOALKEEPER'||slotPosition==='GOALKEEPER'?2:1);
}

// Strongest players first, each one added to whichever team is currently weaker,
// in their preferred line when a spot is free. Leftovers alternate between benches.
export function balanceByRating<T extends Rated>(players:T[],home:string,away:string):T[]{
 type S='HOME'|'AWAY';
 const slots:Record<S,ReturnType<typeof formationSlots>>={HOME:formationSlots(home,'HOME'),AWAY:formationSlots(away,'AWAY')};
 const taken:Record<S,Set<number>>={HOME:new Set(),AWAY:new Set()};
 const total:Record<S,number>={HOME:0,AWAY:0},benchCount:Record<S,number>={HOME:0,AWAY:0};
 const placed=new Map<string,T>();
 const freeSlots=(side:S)=>slots[side].map((slot,i)=>({slot,i})).filter(o=>!taken[side].has(o.i));
 const seat=(p:T,side:S,o:{slot:ReturnType<typeof formationSlots>[number];i:number})=>{
  taken[side].add(o.i);total[side]+=effectiveRating(p.rating,p.preferredPosition,o.slot.position);placed.set(p.registrationId,{...p,...o.slot});
 };
 const ordered=[...players].sort((a,b)=>(b.rating??DEFAULT_RATING)-(a.rating??DEFAULT_RATING));
 const benched:T[]=[];
 for(const p of ordered){
  const order:S[]=total.HOME<=total.AWAY?['HOME','AWAY']:['AWAY','HOME'];
  // Their own position on the weaker team, then on the other team, then any outfield spot.
  const own=order.map(s=>({s,o:freeSlots(s).find(o=>o.slot.position===p.preferredPosition)})).find(x=>x.o);
  const any=p.preferredPosition==='GOALKEEPER'?undefined:order.map(s=>({s,o:freeSlots(s).find(o=>o.slot.position!=='GOALKEEPER')})).find(x=>x.o);
  const choice=own??any;
  if(choice)seat(p,choice.s,choice.o!);else benched.push(p);
 }
 // Nobody prefers a spot that is still open (often the keeper): use the strongest benched player.
 for(const side of ['HOME','AWAY'] as S[])for(const o of freeSlots(side)){const p=benched.shift();if(p)seat(p,side,o)}
 for(const p of benched){const side:S=benchCount.HOME<=benchCount.AWAY?'HOME':'AWAY';benchCount[side]++;placed.set(p.registrationId,{...p,side,starter:false})}
 return players.map(p=>placed.get(p.registrationId)??p);
}

// ---- Player profiles: first/second preferred line, 1–10 level and 1–5 skills. ----
export type Profiled=Rated&{secondaryPosition?:string|null;attack?:number|null;defence?:number|null;passing?:number|null;fitness?:number|null;canPlayGoalkeeper?:boolean};
type Side='HOME'|'AWAY';
type FormationSlot=ReturnType<typeof formationSlots>[number];
const SIDES:Side[]=['HOME','AWAY'];

// One number per player on the 1–10 scale: the organiser's level, blended with the 1–5 skills when they are filled in.
export function strength(p:Profiled){
 const level=p.rating??DEFAULT_RATING;
 const skills=[p.attack,p.defence,p.passing,p.fitness].filter((v):v is number=>typeof v==='number');
 return skills.length?.6*level+.4*(skills.reduce((a,b)=>a+b,0)/skills.length)*2:level;
}
const keeperChoice=(p:Profiled)=>p.preferredPosition==='GOALKEEPER'?2:p.secondaryPosition==='GOALKEEPER'||p.canPlayGoalkeeper?1:0;
// How much a player loses in a spot: none in their first choice, a little in their second, more elsewhere, most in or out of goal.
export function positionPenalty(p:Profiled,slot:string){
 if(p.preferredPosition===slot||p.preferredPosition==='UTILITY')return 0;
 if(slot==='GOALKEEPER')return keeperChoice(p)?.5:2;
 if(p.secondaryPosition===slot)return .5;
 return p.preferredPosition==='GOALKEEPER'?2:1;
}
export const effectiveStrength=(p:Profiled,slot:string)=>strength(p)-positionPenalty(p,slot);

// Seat one team: the keeper in goal, then everyone in their first choice, then their second, then any open spot.
// The strongest player wins a contested spot; anyone left over is a substitute.
function seat<T extends Profiled>(team:T[],slots:FormationSlot[],keeper:T|undefined){
 const free=new Set(slots.map((_,i)=>i)),placed=new Map<string,{p:T;slot:FormationSlot}>();
 const put=(p:T,i:number)=>{free.delete(i);placed.set(p.registrationId,{p,slot:slots[i]})};
 const goal=slots.findIndex(s=>s.position==='GOALKEEPER');
 if(keeper&&goal>=0)put(keeper,goal);
 const rest=team.filter(p=>!placed.has(p.registrationId)).sort((a,b)=>strength(b)-strength(a));
 const outfield=(i:number)=>slots[i].position!=='GOALKEEPER';
 for(const pick of [(p:T,i:number)=>slots[i].position===p.preferredPosition,(p:T,i:number)=>slots[i].position===p.secondaryPosition,(_:T,i:number)=>outfield(i)])
  for(const p of rest){if(placed.has(p.registrationId))continue;const i=[...free].find(i=>pick(p,i));if(i!==undefined)put(p,i)}
 // Still no keeper: the most willing remaining player, else the weakest outfielder.
 if(goal>=0&&free.has(goal)){
  const spare=rest.filter(p=>!placed.has(p.registrationId)).sort((a,b)=>keeperChoice(b)-keeperChoice(a))[0];
  const fallback=spare??[...placed.values()].map(x=>x.p).sort((a,b)=>keeperChoice(b)-keeperChoice(a)||strength(a)-strength(b))[0];
  if(fallback){const old=[...placed.entries()].find(([id])=>id===fallback.registrationId);if(old){placed.delete(old[0]);free.add(slots.indexOf(old[1].slot))}put(fallback,goal)}
 }
 const starters=[...placed.values()];
 const bench=team.filter(p=>!placed.has(p.registrationId));
 return {starters,bench,penalty:starters.reduce((n,x)=>n+positionPenalty(x.p,x.slot.position),0)};
}

/**
 * Pair-by-pair draft: the two best keepers go one to each side; then, strongest first, each pair of
 * near-equal players is split, the better one joining whichever team is currently weaker.
 * A final pass swaps similar players between the teams when that narrows the gap or puts people in their preferred lines.
 */
export function balanceTeams<T extends Profiled>(players:T[],home:string,away:string):T[]{
 const slots:Record<Side,FormationSlot[]>={HOME:formationSlots(home,'HOME'),AWAY:formationSlots(away,'AWAY')};
 const team:Record<Side,T[]>={HOME:[],AWAY:[]};
 const total=(side:Side)=>team[side].reduce((n,p)=>n+strength(p),0);
 const weaker=():Side=>{const a=total('HOME'),b=total('AWAY');return a<b||(a===b&&team.HOME.length<=team.AWAY.length)?'HOME':'AWAY'};
 const keepers=[...players].filter(p=>keeperChoice(p)>0).sort((a,b)=>keeperChoice(b)-keeperChoice(a)||strength(b)-strength(a)).slice(0,2);
 const keeperOf:Partial<Record<Side,T>>={};
 keepers.sort((a,b)=>strength(b)-strength(a)).forEach(k=>{const s=weaker();team[s].push(k);keeperOf[s]=k});
 const rest=players.filter(p=>!keepers.includes(p)).sort((a,b)=>strength(b)-strength(a));
 for(let i=0;i<rest.length;i+=2){
  const first=weaker();team[first].push(rest[i]);
  if(rest[i+1])team[first==='HOME'?'AWAY':'HOME'].push(rest[i+1]);
 }
 const cost=()=>Math.abs(total('HOME')-total('AWAY'))+.35*SIDES.reduce((n,s)=>n+seat(team[s],slots[s],keeperOf[s]).penalty,0);
 for(let round=0;round<40;round++){
  let best=cost(),swap:[number,number]|null=null;
  team.HOME.forEach((a,i)=>team.AWAY.forEach((b,j)=>{
   if(a===keeperOf.HOME||b===keeperOf.AWAY||Math.abs(strength(a)-strength(b))>1.5)return;
   team.HOME[i]=b;team.AWAY[j]=a;const c=cost();team.HOME[i]=a;team.AWAY[j]=b;
   if(c<best-.01){best=c;swap=[i,j]}
  }));
  if(!swap)break;
  const [i,j]=swap as [number,number];[team.HOME[i],team.AWAY[j]]=[team.AWAY[j],team.HOME[i]];
 }
 const placed=new Map<string,T>();
 for(const s of SIDES){
  const {starters,bench}=seat(team[s],slots[s],keeperOf[s]);
  starters.forEach(({p,slot})=>placed.set(p.registrationId,{...p,...slot,side:s,starter:true}));
  bench.forEach(p=>placed.set(p.registrationId,{...p,side:s,starter:false}));
 }
 return players.map(p=>placed.get(p.registrationId)??p);
}

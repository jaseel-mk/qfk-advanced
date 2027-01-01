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

type Draft<T>={slots:Record<Side,FormationSlot[]>;team:Record<Side,T[]>;keeperOf:Partial<Record<Side,T>>};
const teamTotal=(team:Profiled[])=>team.reduce((n,p)=>n+strength(p),0);
// Lower is better: the gap between the teams, plus a smaller charge for people out of their preferred lines.
const draftCost=<T extends Profiled>({slots,team,keeperOf}:Draft<T>)=>Math.abs(teamTotal(team.HOME)-teamTotal(team.AWAY))+.35*SIDES.reduce((n,s)=>n+seat(team[s],slots[s],keeperOf[s]).penalty,0);

/**
 * Pair-by-pair draft: the two best keepers go one to each side; then, strongest first, each pair of
 * near-equal players is split, the better one joining whichever team is currently weaker.
 * A final pass swaps similar players between the teams when that narrows the gap or puts people in their preferred lines.
 */
function draftTeams<T extends Profiled>(players:T[],home:string,away:string):Draft<T>{
 const slots:Record<Side,FormationSlot[]>={HOME:formationSlots(home,'HOME'),AWAY:formationSlots(away,'AWAY')};
 const team:Record<Side,T[]>={HOME:[],AWAY:[]};
 const total=(side:Side)=>teamTotal(team[side]);
 const weaker=():Side=>{const a=total('HOME'),b=total('AWAY');return a<b||(a===b&&team.HOME.length<=team.AWAY.length)?'HOME':'AWAY'};
 const keepers=[...players].filter(p=>keeperChoice(p)>0).sort((a,b)=>keeperChoice(b)-keeperChoice(a)||strength(b)-strength(a)).slice(0,2);
 const keeperOf:Partial<Record<Side,T>>={};
 keepers.sort((a,b)=>strength(b)-strength(a)).forEach(k=>{const s=weaker();team[s].push(k);keeperOf[s]=k});
 const rest=players.filter(p=>!keepers.includes(p)).sort((a,b)=>strength(b)-strength(a));
 for(let i=0;i<rest.length;i+=2){
  const first=weaker();team[first].push(rest[i]);
  if(rest[i+1])team[first==='HOME'?'AWAY':'HOME'].push(rest[i+1]);
 }
 const cost=()=>draftCost({slots,team,keeperOf});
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
 return {slots,team,keeperOf};
}
// Put a draft on the pitch, keeping the original player order.
function layOut<T extends Profiled>(players:T[],{slots,team,keeperOf}:Draft<T>):T[]{
 const placed=new Map<string,T>();
 for(const s of SIDES){
  const {starters,bench}=seat(team[s],slots[s],keeperOf[s]);
  starters.forEach(({p,slot})=>placed.set(p.registrationId,{...p,...slot,side:s,starter:true}));
  bench.forEach(p=>placed.set(p.registrationId,{...p,side:s,starter:false}));
 }
 return players.map(p=>placed.get(p.registrationId)??p);
}
export const balanceTeams=<T extends Profiled>(players:T[],home:string,away:string):T[]=>layOut(players,draftTeams(players,home,away));

/** Who plays with whom, ignoring which of the two teams is called home. Null until everyone is on a team. */
export function splitKey(players:Positioned[]):string|null{
 if(!players.length||players.some(p=>p.side!=='HOME'&&p.side!=='AWAY'))return null;
 const ids=[...players].sort((a,b)=>a.registrationId<b.registrationId?-1:1);
 return ids.map(p=>p.side===ids[0].side?'1':'0').join('');
}
// How many players change teams between two splits, whichever way round the teams are named.
function splitDistance(a:string,b:string){const n=[...a].filter((c,i)=>c!==b[i]).length;return Math.min(n,a.length-n)}
// The gap shown on the scoreboard: average effective strength of each team's starters.
function startersGap<T extends Profiled>({slots,team,keeperOf}:Draft<T>){
 const [a,b]=SIDES.map(s=>{const {starters}=seat(team[s],slots[s],keeperOf[s]);return starters.length?starters.reduce((n,x)=>n+effectiveStrength(x.p,x.slot.position),0)/starters.length:0});
 return Math.abs(a-b);
}

/**
 * Smart balance first, then other splits of the same players that are about as even.
 * Each alternative trades a few similar-level players between the teams (keepers stay split), and is kept only
 * if it stays close to the Smart balance score. Clearly different splits are preferred over one-player changes.
 * The same players always give the same list.
 */
export function balancedOptions<T extends Profiled>(players:T[],home:string,away:string,limit=6):T[][]{
 const base=draftTeams(players,home,away),{slots,team,keeperOf}=base,first=layOut(players,base),firstKey=splitKey(first);
 if(!firstKey)return [first];
 const maxCost=draftCost(base)+.75,maxGap=Math.max(.3,startersGap(base)),gap=teamTotal(team.HOME)-teamTotal(team.AWAY);
 const pairs=team.HOME.flatMap((a,i)=>team.AWAY.flatMap((b,j)=>a===keeperOf.HOME||b===keeperOf.AWAY||Math.abs(strength(a)-strength(b))>1.5?[]:[{i,j,shift:2*(strength(b)-strength(a))}]));
 if(!pairs.length)return [first];
 let seed=1;const random=(n:number)=>{seed=(seed*48271)%2147483647;return seed%n};
 const maxTrades=Math.max(1,Math.ceil(Math.min(team.HOME.length,team.AWAY.length)/2));
 const tried=new Set([firstKey]),found:{key:string;cost:number;lineup:T[]}[]=[];
 for(let n=0;n<6000&&found.length<150;n++){
  const trades:typeof pairs=[];
  for(let k=1+random(maxTrades);k>0;k--){const t=pairs[random(pairs.length)];if(!trades.some(x=>x.i===t.i||x.j===t.j))trades.push(t)}
  if(Math.abs(gap+trades.reduce((sum,t)=>sum+t.shift,0))>maxCost)continue;
  const next:Draft<T>={slots,keeperOf,team:{HOME:[...team.HOME],AWAY:[...team.AWAY]}};
  for(const {i,j} of trades){next.team.HOME[i]=team.AWAY[j];next.team.AWAY[j]=team.HOME[i]}
  const side=new Map(SIDES.flatMap(s=>next.team[s].map(p=>[p.registrationId,s] as const)));
  const key=splitKey(players.map(p=>({...p,side:side.get(p.registrationId)!})))!;
  if(tried.has(key))continue;
  tried.add(key);
  const cost=draftCost(next);
  if(cost<=maxCost&&startersGap(next)<=maxGap)found.push({key,cost,lineup:layOut(players,next)});
 }
 found.sort((a,b)=>a.cost-b.cost);
 const chosen=[{key:firstKey,lineup:first}];
 for(let apart=Math.max(2,Math.floor(players.length/3));apart>0&&chosen.length<limit;apart--)
  for(const option of found)if(chosen.length<limit&&chosen.every(c=>splitDistance(c.key,option.key)>=apart))chosen.push(option);
 return chosen.map(c=>c.lineup);
}

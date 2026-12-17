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

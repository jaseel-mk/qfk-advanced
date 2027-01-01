import {useEffect,useId,useMemo,useState} from 'react';
import {balancedOptions,DEFAULT_RATING,effectiveStrength,fillSlots,formationSlots,splitKey} from './lineup-positions';
import {exportPoster} from './lineup-poster';
import {KEEPER_KIT,KIT_FONT,SHIRT_BODY,SHIRT_COLLAR,SHIRT_CUFFS,inkOn,shade,trimOn} from './lineup-kit';
import {api} from './api-client';
import {Download,RotateCcw,Save,Scale,Search,Settings as SettingsIcon,Shuffle,X} from 'lucide-react';
import type {Row} from './operations';
import './lineup-builder.css';

type Side='HOME'|'AWAY';
type Player={registrationId:string;name:string;guest:boolean;side:string;position:string;preferredPosition:string;starter:boolean;x:number;y:number;shirtNumber:number;rating:number|null;secondaryPosition:string|null;attack:number|null;defence:number|null;passing:number|null;fitness:number|null;canPlayGoalkeeper:boolean};
type Settings={starterLimit:number;homeName:string;awayName:string;homeColor:string;awayColor:string;homeFormation:string;awayFormation:string};
type Slot=ReturnType<typeof formationSlots>[number];
type Target={side:Side;slot:number}|{side:Side;bench:true}|null;
// A lineup belongs to a match or to a team sheet (players picked without a match).
type Props={match:Row;matchId?:string;sheetId?:string;players:Row[];busy:boolean;onSaved:()=>void};
const num=(v:unknown)=>v==null||v===''?null:Number(v);

const SIDES:Side[]=['HOME','AWAY'];
const defaults:Settings={starterLimit:7,homeName:'Home squad',awayName:'Away squad',homeColor:'#801735',awayColor:'#475463',homeFormation:'2-3-1',awayFormation:'2-3-1'};
const presets:Record<number,string[]>={2:['1'],3:['1-1'],4:['1-1-1','2-1'],5:['1-2-1','2-1-1'],6:['2-2-1','1-3-1'],7:['2-3-1','3-2-1'],8:['2-3-2','3-2-2'],9:['3-3-2','3-2-3'],10:['3-3-3','4-3-2'],11:['4-3-3','4-4-2','3-5-2']};
const validFormation=(value:string,limit:number)=>/^[1-9](?:-[1-9]){0,5}$/.test(value)&&value.split('-').reduce((n,v)=>n+Number(v),0)===limit-1;
const SHORT:Record<string,string>={GOALKEEPER:'GK',DEFENDER:'DEF',MIDFIELDER:'MID',FORWARD:'FWD',UTILITY:'UTL'};
const LINES=['GOALKEEPER','DEFENDER','MIDFIELDER','FORWARD'];
const FILTERS=['ALL',...LINES];
const near=(a:number,b:number)=>Math.abs(a-b)<0.5;
const firstName=(name:string)=>name.trim().split(/\s+/)[0];
const average=(values:number[])=>values.length?values.reduce((a,b)=>a+b,0)/values.length:0;
// Saved positions are per team, portrait (GK at y≈88). The pitch shows both teams facing each other:
// side by side on wide screens, home at the bottom and away at the top on phones.
function toPitch(side:Side,x:number,y:number,upright:boolean){
 // Keeper (y 88) near the goal line, forwards (y 14) a step short of halfway so the teams never overlap.
 const depth=6+Math.max(0,88-y)*(32/74);
 // Upright: rows sit further apart (keeper 8%, forwards 44%) so names never touch the next row.
 const tall=8+Math.max(0,88-y)*(36/74);
 if(upright)return side==='HOME'?{left:x,top:100-tall}:{left:100-x,top:tall};
 return side==='HOME'?{left:depth,top:x}:{left:100-depth,top:100-x};
}
const PHONE='(max-width: 640px)';
function usePhone(){
 const [phone,setPhone]=useState(()=>typeof window!=='undefined'&&window.matchMedia(PHONE).matches);
 useEffect(()=>{const q=window.matchMedia(PHONE),on=()=>setPhone(q.matches);q.addEventListener('change',on);return()=>q.removeEventListener('change',on)},[]);
 return phone;
}

// Same kit as the match poster: shaded body, trim on collar and cuffs, condensed number.
function Shirt({fill,number,size=54}:{fill:string;number:number|string;size?:number}){
 const id='kit'+useId().replace(/[^a-zA-Z0-9]/g,'');
 return <svg className="lx-shirt" width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
  <defs><linearGradient id={id} x1=".1" y1="0" x2=".9" y2="1"><stop offset="0" stopColor={shade(fill,.25)}/><stop offset=".5" stopColor={fill}/><stop offset="1" stopColor={shade(fill,-.35)}/></linearGradient></defs>
  <path d={SHIRT_BODY} fill={`url(#${id})`} stroke={shade(fill,-.5)} strokeWidth="2.5" strokeLinejoin="round"/>
  <path d={SHIRT_CUFFS} fill="none" stroke={trimOn(fill)} strokeWidth="4" strokeLinecap="round"/>
  <path d={SHIRT_COLLAR} fill="none" stroke={trimOn(fill)} strokeWidth="5" strokeLinecap="round"/>
  <text x="50" y="66" textAnchor="middle" dominantBaseline="middle" fontSize="38" fontWeight="800" fontFamily={KIT_FONT} fill={inkOn(fill)}>{number}</text>
 </svg>;
}

export function SquadBoard({match,matchId,sheetId,players,busy,onSaved}:Props){
 const base=sheetId?`/operations/team-sheets/${sheetId}`:`/manage/matches/${matchId}/builder`;
 const [list,setList]=useState<Player[]>([]);
 const [settings,setSettings]=useState<Settings>(defaults);
 const [selected,setSelected]=useState<string|null>(null);
 const [dirty,setDirty]=useState(false),[saving,setSaving]=useState(false),[loading,setLoading]=useState(true),[exporting,setExporting]=useState(false);
 const [error,setError]=useState(''),[search,setSearch]=useState(''),[filter,setFilter]=useState('ALL'),[poster,setPoster]=useState('');
 const [custom,setCustom]=useState({HOME:'',AWAY:''});
 // Balanced splits for the current players, levels and formations; worked out when a balance button is pressed.
 const [balanced,setBalanced]=useState<{source:string;options:Player[][];at:number}|null>(null);
 const playerSnapshot=JSON.stringify(players);
 const upright=usePhone();

 useEffect(()=>{let active=true;setLoading(true);setDirty(false);setSelected(null);setError('');
  const initial:Player[]=players.map((r,i)=>({registrationId:String(r.id),name:String(r.player_name??r.full_name),guest:Boolean(r.guest_name),side:String(r.side??'UNASSIGNED'),position:String(r.position??'UTILITY'),preferredPosition:String(r.primary_position??r.preferred_position??'UTILITY'),secondaryPosition:r.secondary_position==null?null:String(r.secondary_position),attack:num(r.attack),defence:num(r.defence),passing:num(r.passing),fitness:num(r.fitness),canPlayGoalkeeper:r.can_play_goalkeeper===true,starter:r.starter!==false,x:Number(r.pitch_x??50),y:Number(r.pitch_y??50),shirtNumber:Number(r.shirt_number??i%99+1),rating:r.rating==null?null:Number(r.rating)}));
  setList(initial);
  api.operations<Row>(base).then(res=>{if(!active)return;const s=(sheetId?res.sheet:res) as Row;
   const saved=Number(s.starter_limit),limit=Math.min(11,Math.max(presets[saved]?saved:defaults.starterLimit,...SIDES.map(side=>initial.filter(p=>p.side===side&&p.starter).length)));
   const homeFormation=validFormation(String(s.home_formation),limit)?String(s.home_formation):presets[limit][0];
   const awayFormation=validFormation(String(s.away_formation),limit)?String(s.away_formation):presets[limit][0];
   setSettings({starterLimit:limit,homeName:String(s.home_name??defaults.homeName),awayName:String(s.away_name??defaults.awayName),homeColor:String(s.home_color??defaults.homeColor),awayColor:String(s.away_color??defaults.awayColor),homeFormation,awayFormation});
   // Starters saved off the formation grid (older free-placement lineups) are snapped onto it.
   let arranged=initial,changed=limit!==saved;
   for(const side of SIDES){const f=side==='HOME'?homeFormation:awayFormation,grid=formationSlots(f,side),starters=initial.filter(p=>p.side===side&&p.starter);
    if(starters.some(p=>!grid.some(g=>near(g.x,p.x)&&near(g.y,p.y)))){arranged=formation(side,f,arranged);changed=true}}
   if(changed){setList(arranged);setDirty(true)}
  }).catch(e=>{if(active)setError(e.message)}).finally(()=>{if(active)setLoading(false)});
  return()=>{active=false}},[base,playerSnapshot]);
 useEffect(()=>()=>{if(poster)URL.revokeObjectURL(poster)},[poster]);

 const disabled=busy||saving||loading;
 const formationOf=(side:Side)=>side==='HOME'?settings.homeFormation:settings.awayFormation;
 const nameOf=(side:Side)=>side==='HOME'?settings.homeName:settings.awayName;
 const colorOf=(side:Side)=>side==='HOME'?settings.homeColor:settings.awayColor;
 const slotsOf=(side:Side)=>formationSlots(formationOf(side),side);
 const occupant=(side:Side,slot:Slot,source=list)=>source.find(p=>p.side===side&&p.starter&&near(p.x,slot.x)&&near(p.y,slot.y));
 const picked=list.find(p=>p.registrationId===selected)??null;

 function update(next:Player[]){setList(next);setDirty(true);setError('')}
 function formation(side:string,value:string,base=list){const {assigned,remaining}=fillSlots(base.filter(p=>p.side===side&&p.starter),formationSlots(value,side));const mapped=new Map([...assigned,...remaining.map(p=>({...p,starter:false}))].map(p=>[p.registrationId,p]));return base.map(p=>mapped.get(p.registrationId)??p)}
 const balanceSource=JSON.stringify([settings.homeFormation,settings.awayFormation,list.map(p=>[p.registrationId,p.preferredPosition,p.secondaryPosition,p.rating,p.attack,p.defence,p.passing,p.fitness,p.canPlayGoalkeeper])]);
 const current=balanced?.source===balanceSource?balanced:null,split=splitKey(list);
 // Shown only while the board still holds that option, not after players are moved by hand.
 const showing=current&&splitKey(current.options[current.at])===split?current:null;
 function balance(other:boolean){
  const options=current?.options??balancedOptions(list,settings.homeFormation,settings.awayFormation);
  let at=0;
  if(other){
   const on=options.findIndex(o=>splitKey(o)===split);
   at=((on>=0?on:current?.at??-1)+1)%options.length;
  }
  const shirts=new Map(list.map(p=>[p.registrationId,p.shirtNumber]));
  setBalanced({source:balanceSource,options,at});setSelected(null);
  update(options[at].map(p=>({...p,shirtNumber:shirts.get(p.registrationId)??p.shirtNumber})));
 }
 function place(id:string,target:Target){
  const mover=list.find(p=>p.registrationId===id);if(!mover||disabled)return;
  let next:Player[];
  if(target&&'slot' in target){
   const slot=slotsOf(target.side)[target.slot],other=occupant(target.side,slot);
   next=list.map(p=>{
    if(p.registrationId===id)return {...p,side:target.side,starter:true,x:slot.x,y:slot.y,position:slot.position};
    // The player already there swaps into the mover's old place (pitch spot, bench or pool).
    if(other&&other.registrationId!==id&&p.registrationId===other.registrationId)return {...p,side:mover.side,starter:mover.starter,x:mover.x,y:mover.y,position:mover.starter?mover.position:p.position};
    return p;
   });
  }else if(target)next=list.map(p=>p.registrationId===id?{...p,side:target.side,starter:false}:p);
  else next=list.map(p=>p.registrationId===id?{...p,side:'UNASSIGNED',starter:false}:p);
  update(next);setSelected(null);
 }
 function changeSettings(p:Partial<Settings>){
  if(p.starterLimit){const limit=p.starterLimit,f=presets[limit][0],counts={HOME:0,AWAY:0};const next=list.map(q=>({...q,starter:q.side==='HOME'||q.side==='AWAY'?q.starter&&++counts[q.side]<=limit:q.starter}));setSettings(v=>({...v,...p,homeFormation:f,awayFormation:f}));setCustom({HOME:'',AWAY:''});update(formation('AWAY',f,formation('HOME',f,next)));return}
  setSettings(v=>({...v,...p}));setDirty(true);setError('');
 }
 function applyFormation(side:Side,value:string){const clean=value.trim();if(!validFormation(clean,settings.starterLimit)){setError(`Formation must total ${settings.starterLimit-1} outfield players, plus one goalkeeper. Example: ${presets[settings.starterLimit][0]}.`);return}changeSettings(side==='HOME'?{homeFormation:clean}:{awayFormation:clean});update(formation(side,clean))}
 async function rate(id:string,rating:number){
  const before=list.find(p=>p.registrationId===id)?.rating??null;
  setList(l=>l.map(p=>p.registrationId===id?{...p,rating}:p));setError('');
  try{await api.operations(sheetId?`/operations/players/${id}/rating`:`/manage/matches/${matchId}/registrations/${id}/rating`,'PUT',{rating})}
  catch(e){setList(l=>l.map(p=>p.registrationId===id?{...p,rating:before}:p));setError(e instanceof Error?e.message:'Unable to save rating')}
 }
 async function save(){setSaving(true);setError('');try{await api.operations(sheetId?base+'/lineup':base,'PUT',{...settings,players:list.map(({registrationId,side,position,starter,x,y,shirtNumber})=>sheetId?{memberId:registrationId,side,position,starter,x,y,shirtNumber}:{registrationId,side,position,starter,x,y,shirtNumber})});setDirty(false);onSaved()}catch(e){setError(e instanceof Error?e.message:'Unable to save lineup')}finally{setSaving(false)}}
 async function exportLineup(){setExporting(true);setError('');try{setPoster(await exportPoster(list,settings,match))}catch(e){setError(e instanceof Error?e.message:'Unable to export poster')}finally{setExporting(false)}}

 const stats=useMemo(()=>Object.fromEntries(SIDES.map(side=>{
  const filled=slotsOf(side).map(slot=>({slot,p:occupant(side,slot)})).filter(o=>o.p);
  const values=filled.map(o=>effectiveStrength(o.p!,o.slot.position));
  const lines=LINES.map(line=>{const v=filled.filter(o=>o.slot.position===line).map(o=>effectiveStrength(o.p!,line));return {line,value:v.length?average(v):null}});
  return [side,{count:filled.length,power:values.length?average(values):null,lines}];
 // eslint-disable-next-line react-hooks/exhaustive-deps
 })) as Record<Side,{count:number;power:number|null;lines:{line:string;value:number|null}[]}>,[list,settings]);
 const unrated=list.filter(p=>p.rating==null&&(p.side==='HOME'||p.side==='AWAY')).length;
 const a=stats.HOME.power,b=stats.AWAY.power,full=stats.HOME.count===settings.starterLimit&&stats.AWAY.count===settings.starterLimit;
 const diff=a!=null&&b!=null?Math.abs(a-b):0;
 const verdict=a==null&&b==null?'Place players to compare teams':!full?'Keep going · fill both teams':diff<=.3?'Evenly matched':`${a!>b!?settings.homeName:settings.awayName} stronger by ${diff.toFixed(1)}`;
 const pool=list.filter(p=>p.side==='UNASSIGNED'&&p.name.toLowerCase().includes(search.toLowerCase())&&(filter==='ALL'||p.preferredPosition===filter));
 const waiting=list.filter(p=>p.side==='UNASSIGNED').length;

 return <section className="lx" aria-label="Lineup builder">
  {error&&<p className="cc-error" role="alert">{error}</p>}
  {poster&&<div className="cc-modal-backdrop" onClick={()=>setPoster('')}><section className="lb-poster-preview" role="dialog" aria-modal="true" aria-label="Match poster preview" onClick={e=>e.stopPropagation()} onKeyDown={e=>{if(e.key==='Escape')setPoster('');if(e.key==='Tab'){const nodes=Array.from(e.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled),a[href]'));const first=nodes[0],last=nodes[nodes.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus()}}}}><header><h2>Match poster</h2><button autoFocus className="secondary" onClick={()=>setPoster('')}>Close</button><a className="primary" href={poster} download={sheetId?'qfk-teams-'+String(match.name??'sheet').replace(/[^a-z0-9]+/gi,'-').toLowerCase()+'.png':'qfk-match-'+String(match.match_number)+'.png'}>Download PNG</a></header><img src={poster} alt="Match poster with team players, positions, venue and Qatar date and time"/></section></div>}

  <header className="lx-top">
   <div><span className="lx-eyebrow">{sheetId?'TEAM SHEET':'MATCHDAY LINEUP'}</span><h2>{nameOf('HOME')} <span>vs</span> {nameOf('AWAY')}</h2></div>
   <div className="lx-actions">
    <span className={'lx-save '+(dirty?'pending':'done')}><i/>{loading?'Loading…':dirty?'Unsaved changes':'All changes saved'}</span>
    <label className="lx-limit">Per team<select aria-label="Players per team" disabled={disabled} value={settings.starterLimit} onChange={e=>changeSettings({starterLimit:Number(e.target.value)})}>{Array.from({length:10},(_,i)=>i+2).map(n=><option key={n} value={n}>{n}</option>)}</select></label>
    <button className="lx-btn ghost" disabled={disabled} onClick={()=>{update(list.map(p=>({...p,side:'UNASSIGNED',starter:false})));setSelected(null)}}><RotateCcw size={16}/>Reset</button>
    <button className="lx-btn outline" disabled={disabled||!dirty} onClick={()=>void save()}><Save size={16}/>{saving?'Saving…':'Save lineup'}</button>
    <button className="lx-btn gold" disabled={loading||exporting} onClick={()=>void exportLineup()}><Download size={16}/>{exporting?'Preparing…':'Export poster'}</button>
   </div>
  </header>

  <section className="lx-score" aria-label="Team balance">
   {SIDES.map(side=><div key={side} className={'lx-team-card '+side.toLowerCase()}>
    <Shirt fill={colorOf(side)} number="" size={52}/>
    <div><strong>{nameOf(side)}</strong><span>{stats[side].count} / {settings.starterLimit} starters · {formationOf(side)}</span></div>
    <div className="lx-power"><b>{stats[side].power==null?'–':stats[side].power.toFixed(1)}</b><small>TEAM RATING</small></div>
   </div>)}
   <div className="lx-balance">
    <span className={'lx-verdict'+(full&&diff<=.3?' good':'')}>{verdict}</span>
    <div className="lx-bar" role="img" aria-label={`Team strength: ${settings.homeName} ${a?.toFixed(1)??'none'}, ${settings.awayName} ${b?.toFixed(1)??'none'}`}><div style={{width:a!=null&&b!=null&&a+b>0?`${100*a/(a+b)}%`:'50%'}}/></div>
    {unrated>0&&<small>{unrated===1?'1 player is unrated and counts':`${unrated} players are unrated and count`} as {DEFAULT_RATING}. Select a player to rate them.</small>}
   </div>
  </section>

  <div className="lx-body">
   <aside className="lx-pool">
    <div className="lx-pool-head"><h3>Squad pool</h3><span>{waiting} waiting</span></div>
    <button className="lx-btn maroon wide" disabled={disabled||!list.length} onClick={()=>balance(false)}><Scale size={17}/>Smart balance</button>
    <button className="lx-btn outline wide" disabled={disabled||list.length<2} onClick={()=>balance(true)}><Shuffle size={17}/>Another balanced team</button>
    <p className="lx-option" role="status">{showing&&(showing.options.length>1?`Balanced option ${showing.at+1} of ${showing.options.length}`:'No other split of these players is as balanced.')}</p>
    <label className="lx-search"><Search size={15}/><input aria-label="Search players" placeholder="Search players…" value={search} onChange={e=>setSearch(e.target.value)}/></label>
    <div className="lx-filters" role="group" aria-label="Filter by position">{FILTERS.map(f=><button key={f} aria-pressed={filter===f} className={filter===f?'on':''} onClick={()=>setFilter(f)}>{f==='ALL'?'All':SHORT[f]}</button>)}</div>
    <div className="lx-pool-list">
     {pool.map(p=><button key={p.registrationId} disabled={disabled} aria-pressed={selected===p.registrationId} className={'lx-card'+(selected===p.registrationId?' on':'')} onClick={()=>setSelected(selected===p.registrationId?null:p.registrationId)}>
      <b className="lx-rating">{p.rating??'–'}</b>
      <span className="lx-card-name"><strong>{p.name}</strong><small>#{p.shirtNumber}{p.guest?' · Guest':''}{p.secondaryPosition?' · also '+SHORT[p.secondaryPosition]:''}</small></span>
      <i className={'lx-pos '+p.preferredPosition.toLowerCase()}>{SHORT[p.preferredPosition]??'UTL'}</i>
     </button>)}
     {!waiting&&list.length>0&&<p className="lx-done">Everyone has a place. Save the lineup, then export the poster.</p>}
     {waiting>0&&!pool.length&&<p className="lx-empty">No players match this filter.</p>}
    </div>
   </aside>

   <section className="lx-main">
    <div className={'lx-hint'+(picked?' active':'')} role="status">
     {picked?<>
      <span className="lx-hint-text">Placing <strong>{picked.name}</strong>. Tap a glowing spot or a bench.</span>
      <div className="lx-rate" role="group" aria-label={`Rating for ${picked.name}`}><span>Rating</span>{Array.from({length:10},(_,i)=>i+1).map(n=><button key={n} aria-pressed={picked.rating===n} className={picked.rating===n?'on':''} onClick={()=>void rate(picked.registrationId,n)}>{n}</button>)}</div>
      <label className="lx-num">Shirt<input type="number" min={1} max={99} disabled={disabled} value={picked.shirtNumber} onChange={e=>{const n=Number(e.target.value);if(n>=1&&n<=99)update(list.map(p=>p.registrationId===picked.registrationId?{...p,shirtNumber:n}:p))}}/></label>
      {picked.side!=='UNASSIGNED'&&<button className="lx-btn outline small" disabled={disabled} onClick={()=>place(picked.registrationId,null)}>Back to pool</button>}
      <button className="lx-icon" aria-label="Cancel selection" onClick={()=>setSelected(null)}><X size={18}/></button>
     </>:<span className="lx-hint-text">Tap a player, then a spot on the pitch. Tap a placed player to move or rate them. Or press <strong>Smart balance</strong>, then <strong>Another balanced team</strong> for a different split.</span>}
    </div>

    <div className="lx-controls">
     {SIDES.map(side=><div key={side} className="lx-control">
      <span className="lx-control-name"><i style={{background:colorOf(side)}}/>{nameOf(side)}</span>
      <select aria-label={'Formation for '+nameOf(side)} disabled={disabled} value={formationOf(side)} onChange={e=>applyFormation(side,e.target.value)}>{[...new Set([...presets[settings.starterLimit],formationOf(side)])].map(f=><option key={f} value={f}>{f}</option>)}</select>
      <details className="lx-pop"><summary aria-label={'Settings for '+nameOf(side)}><SettingsIcon size={16}/></summary>
       <div>
        <label>Team name<input maxLength={80} disabled={disabled} value={nameOf(side)} onChange={e=>changeSettings(side==='HOME'?{homeName:e.target.value}:{awayName:e.target.value})}/></label>
        <label>Shirt colour<input type="color" disabled={disabled} value={colorOf(side)} onChange={e=>changeSettings(side==='HOME'?{homeColor:e.target.value}:{awayColor:e.target.value})}/></label>
        <form onSubmit={e=>{e.preventDefault();applyFormation(side,custom[side])}}><label>Custom formation (defence to attack)<input value={custom[side]} disabled={disabled} placeholder={presets[settings.starterLimit][0]} maxLength={11} onChange={e=>setCustom(v=>({...v,[side]:e.target.value}))}/></label><button className="lx-btn outline small" disabled={disabled}>Apply</button></form>
       </div>
      </details>
     </div>)}
    </div>

    <div className={'lx-pitch'+(upright?' upright':'')}>
     {upright
      ?<svg className="lx-lines" viewBox="0 0 360 600" preserveAspectRatio="none" aria-hidden="true"><g fill="none" stroke="#ffffff80" strokeWidth="1.6"><rect x="12" y="12" width="336" height="576" rx="3"/><line x1="12" y1="300" x2="348" y2="300"/><circle cx="180" cy="300" r="44"/><rect x="92" y="12" width="176" height="74"/><rect x="140" y="12" width="80" height="26"/><rect x="92" y="514" width="176" height="74"/><rect x="140" y="562" width="80" height="26"/></g><circle cx="180" cy="300" r="3" fill="#ffffffaa"/></svg>
      :<svg className="lx-lines" viewBox="0 0 640 360" preserveAspectRatio="none" aria-hidden="true"><g fill="none" stroke="#ffffff80" strokeWidth="1.6"><rect x="14" y="14" width="612" height="332" rx="3"/><line x1="320" y1="14" x2="320" y2="346"/><circle cx="320" cy="180" r="46"/><rect x="14" y="96" width="78" height="168"/><rect x="14" y="140" width="28" height="80"/><rect x="548" y="96" width="78" height="168"/><rect x="598" y="140" width="28" height="80"/><path d="M92 150a34 34 0 0 1 0 60M548 150a34 34 0 0 0 0 60"/></g><circle cx="320" cy="180" r="3" fill="#ffffffaa"/></svg>}
     <span className="lx-vs" aria-hidden="true">VS</span>
     {SIDES.flatMap(side=>slotsOf(side).map((slot,i)=>{
      const p=occupant(side,slot),pos=toPitch(side,slot.x,slot.y,upright),isSel=!!p&&p.registrationId===selected;
      const fit=p&&(p.preferredPosition===slot.position||p.preferredPosition==='UTILITY'||p.secondaryPosition===slot.position);
      const label=p?`${nameOf(side)} ${SHORT[slot.position]}: ${p.name}`:`Empty ${SHORT[slot.position]} spot, ${nameOf(side)}`;
      return <button key={side+i} className={'lx-slot'+(p?'':' empty')+(isSel?' on':'')+(picked&&!p?' ready':'')} style={{left:pos.left+'%',top:pos.top+'%'}} disabled={disabled} aria-label={label}
       onClick={()=>{if(picked)place(picked.registrationId,{side,slot:i});else if(p)setSelected(p.registrationId)}}>
       {p?<>
        <span className="lx-token"><Shirt fill={slot.position==='GOALKEEPER'?KEEPER_KIT[side]:colorOf(side)} number={p.shirtNumber}/>{p.rating!=null?<b className={'lx-badge'+(fit?'':' off')} title={fit?'Rating · preferred position':'Rating · out of position'}>{p.rating}</b>:!fit&&<i className="lx-offdot" title="Out of position"/>}</span>
        <span className="lx-name">{firstName(p.name)}</span>
       </>:<span className="lx-open">{SHORT[slot.position]}</span>}
      </button>;
     }))}
    </div>

    <div className="lx-panels">
     {SIDES.map(side=>{const bench=list.filter(p=>p.side===side&&!p.starter);return <div key={side} className="lx-panel">
      <div className="lx-panel-head"><strong>{nameOf(side)} lines</strong><small>avg rating</small></div>
      {stats[side].lines.map(l=><div key={l.line} className="lx-line"><span>{SHORT[l.line]}</span><div><i className={l.line.toLowerCase()} style={{width:`${(l.value??0)*10}%`}}/></div><b>{l.value==null?'–':l.value.toFixed(1)}</b></div>)}
      <div className={'lx-bench'+(picked?' ready':'')}>
       <small>BENCH</small>
       {bench.map(p=><button key={p.registrationId} disabled={disabled} aria-pressed={selected===p.registrationId} className={'lx-sub'+(selected===p.registrationId?' on':'')} onClick={()=>setSelected(selected===p.registrationId?null:p.registrationId)}>{firstName(p.name)}</button>)}
       {picked&&!(picked.side===side&&!picked.starter)?<button className="lx-bench-drop" disabled={disabled} onClick={()=>place(picked.registrationId,{side,bench:true})}>+ Bench {firstName(picked.name)}</button>:!bench.length&&<em>No substitutes yet</em>}
      </div>
     </div>})}
    </div>
    <p className="lx-legend">Rating badge: gold means the player is in their preferred position; orange means out of position, which counts for less. Team strength blends the 1–10 level with attack, defence, passing and fitness; a second-choice position counts for slightly less. Ratings are saved per member{sheetId?'':', and per match for guests'}.</p>
   </section>
  </div>
 </section>;
}

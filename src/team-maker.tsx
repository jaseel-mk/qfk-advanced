import {useEffect,useMemo,useState} from 'react';
import {ArrowLeft,Pencil,Plus,Search,Trash2,UserPlus,Users} from 'lucide-react';
import {api} from './api-client';
import {Form,type Field,type Row} from './operations';
import {SquadBoard} from './squad-board';
import {strength} from './lineup-positions';
import './team-maker.css';

const LINES:[string,string][]=[['GOALKEEPER','Goalkeeper'],['DEFENDER','Defender'],['MIDFIELDER','Midfielder'],['FORWARD','Forward']];
const SHORT:Record<string,string>={GOALKEEPER:'GK',DEFENDER:'DEF',MIDFIELDER:'MID',FORWARD:'FWD'};
const range=(from:number,to:number):[string,string][]=>Array.from({length:to-from+1},(_,i)=>[String(from+i),String(from+i)]);
const text=(r:Row,k:string)=>String(r[k]??'');
const intOrNull=(v:unknown)=>v==null||v===''?null:Number(v);
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Qatar'}).format(new Date());
const nice=(d:string)=>d?new Date(d+'T12:00:00+03:00').toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short',year:'numeric'}):'No date';
const message=(e:unknown,fallback:string)=>e instanceof Error?e.message:fallback;

// Same strength score the balancer uses, so the list shows what Auto balance will see.
export function playerStrength(r:Row){
 return strength({registrationId:'',preferredPosition:'',position:'',side:'',starter:false,x:0,y:0,rating:intOrNull(r.rating),attack:intOrNull(r.attack),defence:intOrNull(r.defence),passing:intOrNull(r.passing),fitness:intOrNull(r.fitness)});
}

const playerFields:Field[]=[
 {key:'fullName',label:'Full name',max:160},
 {key:'nickname',label:'Nickname',optional:true,max:80},
 {key:'mobile',label:'Mobile',optional:true,max:40},
 {key:'primaryPosition',label:'First preferred position',options:LINES},
 {key:'secondaryPosition',label:'Second preferred position',options:LINES,optional:true},
 {key:'rating',label:'Overall level (1–10)',options:range(1,10),optional:true},
 {key:'attack',label:'Attack (1–5)',options:range(1,5),optional:true},
 {key:'defence',label:'Defence (1–5)',options:range(1,5),optional:true},
 {key:'passing',label:'Passing (1–5)',options:range(1,5),optional:true},
 {key:'fitness',label:'Fitness / pace (1–5)',options:range(1,5),optional:true},
 {key:'preferredFoot',label:'Preferred foot',options:[['RIGHT','Right'],['LEFT','Left'],['BOTH','Both']],optional:true},
 {key:'canPlayGoalkeeper',label:'Happy to play in goal',type:'checkbox'},
 {key:'active',label:'Active',type:'checkbox'},
 {key:'notes',label:'Notes',type:'textarea',optional:true,max:500},
];
const toBody=(d:Row)=>({...d,rating:intOrNull(d.rating),attack:intOrNull(d.attack),defence:intOrNull(d.defence),passing:intOrNull(d.passing),fitness:intOrNull(d.fitness)});
const toForm=(r:Row)=>({fullName:r.full_name,nickname:r.nickname,mobile:r.mobile,primaryPosition:r.primary_position,secondaryPosition:r.secondary_position,rating:r.rating,attack:r.attack,defence:r.defence,passing:r.passing,fitness:r.fitness,preferredFoot:r.preferred_foot,canPlayGoalkeeper:r.can_play_goalkeeper,active:r.active,notes:r.player_notes,id:r.id});

function Positions({r}:{r:Row}){
 const first=text(r,'primary_position'),second=text(r,'secondary_position');
 return <span className="tm-positions">{first?<i className={'tm-pos '+first.toLowerCase()}>{SHORT[first]}</i>:<i className="tm-pos none">—</i>}{second&&<i className={'tm-pos soft '+second.toLowerCase()}>{SHORT[second]}</i>}{r.can_play_goalkeeper===true&&first!=='GOALKEEPER'&&<i className="tm-pos soft goalkeeper" title="Happy to play in goal">GK✓</i>}</span>;
}
function Skills({r}:{r:Row}){
 return <span className="tm-skills">{(['attack','defence','passing','fitness'] as const).map(k=><span key={k} title={k}><small>{k.slice(0,3).toUpperCase()}</small><b>{r[k]==null?'–':String(r[k])}</b></span>)}</span>;
}

/** Permanent player list with positions, level and skills used for balancing. */
export function PlayersPanel(){
 const [rows,setRows]=useState<Row[]>([]),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false);
 const [error,setError]=useState(''),[notice,setNotice]=useState(''),[edit,setEdit]=useState<Row|null>(null);
 const [search,setSearch]=useState(''),[line,setLine]=useState('ALL'),[showInactive,setShowInactive]=useState(false),[refresh,setRefresh]=useState(0);
 useEffect(()=>{let active=true;setLoading(true);api.operations<Row[]>('/operations/players').then(x=>{if(active){setRows(x);setError('')}}).catch(e=>{if(active)setError(message(e,'Unable to load players.'))}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[refresh]);
 // Checked before saving, so the form can show the message (an error thrown later is lost).
 function check(data:Row){if(data.secondaryPosition&&data.secondaryPosition===data.primaryPosition)throw new Error('Second preference must differ from the first.')}
 async function save(data:Row){
  setBusy(true);setError('');setNotice('');
  try{await api.operations(edit?.id?`/operations/players/${edit.id}`:'/operations/players',edit?.id?'PUT':'POST',toBody(data));setNotice(edit?.id?'Player updated.':'Player saved.');setEdit(null);setRefresh(x=>x+1)}
  catch(e){setError(message(e,'Unable to save player.'))}finally{setBusy(false)}
 }
 const shown=rows.filter(r=>(showInactive||r.active!==false)&&(line==='ALL'||r.primary_position===line||(line==='NONE'&&!r.primary_position))&&[r.full_name,r.nickname,r.mobile].some(v=>String(v??'').toLowerCase().includes(search.toLowerCase())));
 const incomplete=rows.filter(r=>r.active!==false&&(!r.primary_position||r.rating==null)).length;
 return <section className="tm">
  {error&&<div className="form-error" role="alert">{error}</div>}{notice&&<div className="status-message success" role="status">{notice}</div>}
  <div className="tm-intro"><p>Players are saved permanently. Team maker uses each player's first and second position, overall level and skills to build balanced teams.{incomplete>0&&<> <strong>{incomplete} active {incomplete===1?'player has':'players have'} no position or level yet.</strong></>}</p>{!edit&&<button className="primary" onClick={()=>setEdit({active:true})}><UserPlus size={16}/>Add player</button>}</div>
  {edit&&<Form key={text(edit,'id')||'new'} title={edit.id?'Edit player':'Add player'} fields={playerFields} initial={edit} busy={busy} onCancel={()=>setEdit(null)} onSave={d=>{check(d);void save(d)}}/>}
  <div className="tm-toolbar">
   <label className="tm-search"><Search size={15}/><input aria-label="Search players" placeholder="Search players…" value={search} onChange={e=>setSearch(e.target.value)}/></label>
   <div className="tm-chips" role="group" aria-label="Filter by first position">{[['ALL','All'],...LINES.map(([k])=>[k,SHORT[k]]),['NONE','Not set']].map(([k,l])=><button key={k} aria-pressed={line===k} className={line===k?'on':''} onClick={()=>setLine(k)}>{l}</button>)}</div>
   <label className="tm-check"><input type="checkbox" checked={showInactive} onChange={e=>setShowInactive(e.target.checked)}/>Show inactive</label>
  </div>
  {loading?<div className="loading-card">Loading players…</div>:!shown.length?<p className="ops-empty">{rows.length?'No players match this filter.':'No players yet. Add your first player.'}</p>:
  <div className="ops-table ops-cards tm-table"><table><thead><tr><th>Player</th><th>Positions</th><th>Level</th><th>Skills</th><th>Strength</th><th>Foot</th><th>Team sheets</th><th>Actions</th></tr></thead><tbody>
   {shown.map(r=><tr key={text(r,'id')} className={r.active===false?'tm-inactive':''}>
    <td><strong>{text(r,'full_name')}</strong>{r.nickname?<small className="tm-sub"> “{text(r,'nickname')}”</small>:null}{r.active===false&&<small className="tm-sub"> · inactive</small>}</td>
    <td data-label="Positions"><Positions r={r}/></td>
    <td data-label="Level"><b className="tm-level">{r.rating==null?'–':String(r.rating)}</b></td>
    <td data-label="Skills"><Skills r={r}/></td>
    <td data-label="Strength">{playerStrength(r).toFixed(1)}</td>
    <td data-label="Foot">{text(r,'preferred_foot').toLowerCase()||'—'}</td>
    <td data-label="Team sheets">{text(r,'team_sheets')||'0'}</td>
    <td className="ops-row-actions"><button className="secondary" disabled={busy} onClick={()=>{setEdit(toForm(r));window.scrollTo({top:0,behavior:'smooth'})}}><Pencil size={14}/>Edit</button></td>
   </tr>)}
  </tbody></table></div>}
 </section>;
}

type Draft={id?:string;name:string;playedOn:string;venue:string;memberIds:string[]};

/** Pick available players, save them as a team sheet and build balanced teams without creating a match. */
export function TeamMaker(){
 const [sheets,setSheets]=useState<Row[]>([]),[players,setPlayers]=useState<Row[]>([]);
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[refresh,setRefresh]=useState(0);
 const [draft,setDraft]=useState<Draft|null>(null),[open,setOpen]=useState<string|null>(null);
 useEffect(()=>{let active=true;setLoading(true);Promise.all([api.operations<Row[]>('/operations/team-sheets'),api.operations<Row[]>('/operations/players')]).then(([s,p])=>{if(active){setSheets(s);setPlayers(p);setError('')}}).catch(e=>{if(active)setError(message(e,'Unable to load team sheets.'))}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[refresh]);

 async function editSheet(s:Row){
  setBusy(true);setError('');
  try{const d=await api.operations<{sheet:Row;players:Row[]}>(`/operations/team-sheets/${s.id}`);setDraft({id:text(s,'id'),name:text(d.sheet,'name'),playedOn:text(d.sheet,'played_on'),venue:text(d.sheet,'venue'),memberIds:d.players.map(p=>text(p,'id'))})}
  catch(e){setError(message(e,'Unable to open team sheet.'))}finally{setBusy(false)}
 }
 async function remove(s:Row){
  if(!window.confirm(`Delete the team sheet “${text(s,'name')}”? Players stay in the player list.`))return;
  setBusy(true);setError('');
  try{await api.operations(`/operations/team-sheets/${s.id}`,'DELETE');setRefresh(x=>x+1)}catch(e){setError(message(e,'Unable to delete.'))}finally{setBusy(false)}
 }

 if(open)return <SheetBoard id={open} onBack={()=>{setOpen(null);setRefresh(x=>x+1)}} onEdit={s=>{setOpen(null);void editSheet(s)}}/>;
 if(draft)return <SheetEditor draft={draft} players={players} onPlayers={setPlayers} onCancel={()=>setDraft(null)} onSaved={id=>{setDraft(null);setRefresh(x=>x+1);setOpen(id)}}/>;
 return <section className="tm">
  {error&&<div className="form-error" role="alert">{error}</div>}
  <div className="tm-intro"><p>Make teams without creating a match. Tick who is available, then press <strong>Smart balance</strong>: the strongest remaining player goes to the weaker team and the next player of similar level goes to the other side, keepers split first. Press <strong>Another balanced team</strong> to see other splits that are just as fair.</p><button className="primary" disabled={busy||loading} onClick={()=>setDraft({name:'Teams · '+nice(today()),playedOn:today(),venue:'',memberIds:[]})}><Plus size={16}/>New team sheet</button></div>
  {loading?<div className="loading-card">Loading team sheets…</div>:!sheets.length?<div className="ops-empty tm-empty"><Users size={28}/><h2>No team sheets yet</h2><p>Create one, pick the available players, and balance the teams in a click.</p></div>:
  <div className="tm-sheets">{sheets.map(s=><article key={text(s,'id')} className="tm-sheet">
   <small>{nice(text(s,'played_on'))}</small>
   <h2>{text(s,'name')}</h2>
   <p>{text(s,'player_count')} players{s.venue?' · '+text(s,'venue'):''}{s.home_name&&s.home_name!=='Home squad'?` · ${text(s,'home_name')} vs ${text(s,'away_name')}`:''}</p>
   <div className="tm-sheet-actions"><button className="primary" disabled={busy} onClick={()=>setOpen(text(s,'id'))}>Open teams</button><button className="secondary" disabled={busy} onClick={()=>void editSheet(s)}>Available players</button><button className="secondary tm-danger" aria-label={'Delete '+text(s,'name')} disabled={busy} onClick={()=>void remove(s)}><Trash2 size={14}/></button></div>
  </article>)}</div>}
 </section>;
}

function SheetEditor({draft,players,onPlayers,onCancel,onSaved}:{draft:Draft;players:Row[];onPlayers:(p:Row[])=>void;onCancel:()=>void;onSaved:(id:string)=>void}){
 const [form,setForm]=useState(draft),[search,setSearch]=useState(''),[line,setLine]=useState('ALL'),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [quick,setQuick]=useState({name:'',first:'',second:'',level:''}),[showQuick,setShowQuick]=useState(false);
 const chosen=useMemo(()=>new Set(form.memberIds),[form.memberIds]);
 const active=players.filter(p=>p.active!==false||chosen.has(text(p,'id')));
 const shown=active.filter(p=>(line==='ALL'||p.primary_position===line)&&[p.full_name,p.nickname].some(v=>String(v??'').toLowerCase().includes(search.toLowerCase())));
 const toggle=(id:string)=>setForm(f=>({...f,memberIds:chosen.has(id)?f.memberIds.filter(x=>x!==id):[...f.memberIds,id]}));
 const picked=active.filter(p=>chosen.has(text(p,'id')));
 const count=(l:string)=>picked.filter(p=>p.primary_position===l).length;
 const keepers=picked.filter(p=>p.primary_position==='GOALKEEPER'||p.can_play_goalkeeper===true).length;

 async function addQuick(){
  if(!quick.name.trim()||!quick.first){setError('Give the new player a name and a first position.');return}
  if(quick.second&&quick.second===quick.first){setError('Second preference must differ from the first.');return}
  setBusy(true);setError('');
  try{const p=await api.operations<Row>('/operations/players','POST',{fullName:quick.name.trim(),primaryPosition:quick.first,secondaryPosition:quick.second||null,rating:intOrNull(quick.level),active:true,canPlayGoalkeeper:false});
   onPlayers([...players,p]);setForm(f=>({...f,memberIds:[...f.memberIds,text(p,'id')]}));setQuick({name:'',first:'',second:'',level:''})}
  catch(e){setError(message(e,'Unable to add player.'))}finally{setBusy(false)}
 }
 async function save(){
  if(!form.name.trim()){setError('Name the team sheet.');return}
  if(form.memberIds.length<2){setError('Pick at least two available players.');return}
  setBusy(true);setError('');
  const body={name:form.name.trim(),playedOn:form.playedOn||null,venue:form.venue||null,memberIds:form.memberIds};
  try{if(form.id){await api.operations(`/operations/team-sheets/${form.id}`,'PUT',body);onSaved(form.id)}else{const s=await api.operations<Row>('/operations/team-sheets','POST',body);onSaved(text(s,'id'))}}
  catch(e){setError(message(e,'Unable to save team sheet.'))}finally{setBusy(false)}
 }
 return <section className="tm">
  <button className="secondary tm-back" onClick={onCancel}><ArrowLeft size={15}/>All team sheets</button>
  {error&&<div className="form-error" role="alert">{error}</div>}
  <div className="tm-editor">
   <div className="tm-details ops-form">
    <h2>{form.id?'Available players':'New team sheet'}</h2>
    <div className="ops-fields">
     <label>Name<input maxLength={120} value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label>
     <label>Date (optional)<input type="date" value={form.playedOn} onChange={e=>setForm({...form,playedOn:e.target.value})}/></label>
     <label>Venue (optional)<input maxLength={180} value={form.venue} onChange={e=>setForm({...form,venue:e.target.value})}/></label>
    </div>
    <div className="tm-summary" aria-live="polite"><b>{picked.length}</b><span>available</span>{LINES.map(([l])=><span key={l} className="tm-count"><i className={'tm-pos '+l.toLowerCase()}>{SHORT[l]}</i>{count(l)}</span>)}</div>
    {picked.length>=2&&keepers<2&&<p className="tm-warn">{keepers===0?'No goalkeeper':'Only one goalkeeper'} picked. An outfield player will be put in goal and counts for less.</p>}
    <div className="ops-actions"><button className="primary" disabled={busy} onClick={()=>void save()}>{busy?'Saving…':form.id?'Save and open teams':'Create and make teams'}</button><button className="secondary" onClick={onCancel}>Cancel</button></div>
   </div>
   <div className="tm-picker">
    <div className="tm-toolbar">
     <label className="tm-search"><Search size={15}/><input aria-label="Search players" placeholder="Search players…" value={search} onChange={e=>setSearch(e.target.value)}/></label>
     <div className="tm-chips" role="group" aria-label="Filter by first position">{[['ALL','All'],...LINES.map(([k])=>[k,SHORT[k]])].map(([k,l])=><button key={k} aria-pressed={line===k} className={line===k?'on':''} onClick={()=>setLine(k)}>{l}</button>)}</div>
     <button className="secondary" onClick={()=>setForm(f=>({...f,memberIds:[...new Set([...f.memberIds,...shown.map(p=>text(p,'id'))])]}))}>Select shown</button>
     <button className="secondary" disabled={!form.memberIds.length} onClick={()=>setForm(f=>({...f,memberIds:[]}))}>Clear</button>
     <button className="secondary" aria-expanded={showQuick} onClick={()=>setShowQuick(x=>!x)}><UserPlus size={14}/>New player</button>
    </div>
    {showQuick&&<div className="tm-quick">
     <input aria-label="New player name" placeholder="Full name" maxLength={160} value={quick.name} onChange={e=>setQuick({...quick,name:e.target.value})}/>
     <select aria-label="First position" value={quick.first} onChange={e=>setQuick({...quick,first:e.target.value})}><option value="">1st position…</option>{LINES.map(([k,l])=><option key={k} value={k}>{l}</option>)}</select>
     <select aria-label="Second position" value={quick.second} onChange={e=>setQuick({...quick,second:e.target.value})}><option value="">2nd (optional)</option>{LINES.map(([k,l])=><option key={k} value={k}>{l}</option>)}</select>
     <select aria-label="Level" value={quick.level} onChange={e=>setQuick({...quick,level:e.target.value})}><option value="">Level…</option>{range(1,10).map(([v])=><option key={v} value={v}>{v}</option>)}</select>
     <button className="primary" disabled={busy} onClick={()=>void addQuick()}>Save player</button>
     <small>Saved to the player list permanently. Add skills later under Players.</small>
    </div>}
    {!shown.length?<p className="ops-empty">{players.length?'No players match this filter.':'No players yet. Add one with New player.'}</p>:
    <div className="tm-grid">{shown.map(p=>{const id=text(p,'id'),on=chosen.has(id);return <button key={id} className={'tm-player'+(on?' on':'')} aria-pressed={on} onClick={()=>toggle(id)}>
     <span className="tm-tick" aria-hidden="true">{on?'✓':''}</span>
     <span className="tm-player-name"><strong>{text(p,'full_name')}</strong><Positions r={p}/></span>
     <span className="tm-player-level"><b>{p.rating==null?'–':String(p.rating)}</b><small>LVL</small></span>
    </button>})}</div>}
    <div className="tm-mobile-bar"><span><b>{picked.length}</b> available</span><button className="primary" disabled={busy} onClick={()=>void save()}>{busy?'Saving…':form.id?'Save and open':'Create teams'}</button></div>
   </div>
  </div>
 </section>;
}

function SheetBoard({id,onBack,onEdit}:{id:string;onBack:()=>void;onEdit:(s:Row)=>void}){
 const [data,setData]=useState<{sheet:Row;players:Row[]}|null>(null),[error,setError]=useState(''),[refresh,setRefresh]=useState(0);
 useEffect(()=>{let active=true;api.operations<{sheet:Row;players:Row[]}>(`/operations/team-sheets/${id}`).then(d=>{if(active){setData(d);setError('')}}).catch(e=>{if(active)setError(message(e,'Unable to load team sheet.'))});return()=>{active=false}},[id,refresh]);
 const s=data?.sheet;
 const posterInfo=useMemo(()=>s?{...s,match_number:null,date_only:true,starts_at:s.played_on?text(s,'played_on')+'T12:00:00+03:00':null,ends_at:null}:{},[s]);
 return <section className="tm tm-board">
  <div className="tm-board-head"><button className="secondary tm-back" onClick={onBack}><ArrowLeft size={15}/>All team sheets</button>{s&&<><div><h2>{text(s,'name')}</h2><small>{nice(text(s,'played_on'))}{s.venue?' · '+text(s,'venue'):''} · {data!.players.length} players</small></div><button className="secondary" onClick={()=>onEdit(s)}><Users size={14}/>Change available players</button></>}</div>
  {error&&<div className="form-error" role="alert">{error}</div>}
  {!data?<div className="loading-card">Loading team sheet…</div>:<SquadBoard match={posterInfo} sheetId={id} players={data.players} busy={false} onSaved={()=>setRefresh(x=>x+1)}/>}
 </section>;
}

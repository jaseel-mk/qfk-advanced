import {GOLD, KEEPER_KIT, KIT_FONT, SHIRT_BODY, SHIRT_COLLAR, SHIRT_CUFFS, inkOn, shade, trimOn} from './lineup-kit';

type Side='HOME'|'AWAY';
type PosterPlayer={name:string;side:string;starter:boolean;position:string;x:number;y:number;shirtNumber?:number|null};
type PosterSettings={homeName:string;awayName:string;homeFormation:string;awayFormation:string;homeColor?:string;awayColor?:string};
type MatchDetails=Record<string,unknown>;

// Portrait 3:4 matchday graphic, drawn at 2x for sharp text when shared on phones.
const W=1080,H=1440,SCALE=2;
const PITCH={x:52,y:412,w:976,h:840};
const INK='#F4F6F8',MUTED='#AEB8C2',NIGHT='#07090D';

// onload instead of image.decode(): decode() rejects with EncodingError for large images in some browsers (notably Safari/iOS).
function loadImage(src:string){return new Promise<HTMLImageElement>((resolve,reject)=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=()=>reject(new Error('Unable to load poster artwork. Check your connection and try again.'));image.src=src})}

// The crest artwork sits on a white square: clear the white that touches the edges so the shield floats on the poster.
function cutOutCrest(image:HTMLImageElement,size:number){
 const c=document.createElement('canvas');c.width=c.height=size;const g=c.getContext('2d')!;g.drawImage(image,0,0,size,size);
 const data=g.getImageData(0,0,size,size),px=data.data,seen=new Uint8Array(size*size),stack:number[]=[];
 const white=(i:number)=>px[i*4]>228&&px[i*4+1]>228&&px[i*4+2]>228;
 for(let i=0;i<size;i++)stack.push(i,(size-1)*size+i,i*size,i*size+size-1);
 while(stack.length){const i=stack.pop()!;if(seen[i]||!white(i))continue;seen[i]=1;px[i*4+3]=0;const x=i%size,y=(i-x)/size;if(x>0)stack.push(i-1);if(x<size-1)stack.push(i+1);if(y>0)stack.push(i-size);if(y<size-1)stack.push(i+size)}
 g.putImageData(data,0,0);return c;
}

export async function exportPoster(players:PosterPlayer[],settings:PosterSettings,match:MatchDetails){
 if(!players.some(p=>p.starter&&['HOME','AWAY'].includes(p.side)))throw new Error('Assign players to a team before exporting the poster.');
 const [crestImage]=await Promise.all([
  loadImage(`${import.meta.env.BASE_URL}qfk-crest.png`),
  // Canvas only uses a web font once it has loaded; fall back quietly if it can't.
  Promise.all(['800','700','600'].map(w=>document.fonts?.load(`${w} 40px "Barlow Condensed"`))).catch(()=>undefined),
 ]);
 const canvas=document.createElement('canvas');canvas.width=W*SCALE;canvas.height=H*SCALE;
 const ctx=canvas.getContext('2d')!;ctx.scale(SCALE,SCALE);
 const font=(weight:number,size:number)=>`${weight} ${size}px ${KIT_FONT}`;
 const tracking=(px:number)=>{if('letterSpacing' in ctx)(ctx as CanvasRenderingContext2D&{letterSpacing:string}).letterSpacing=`${px}px`};
 function text(value:string,x:number,y:number,o:{size:number;weight?:number;color?:string;align?:CanvasTextAlign;max?:number;track?:number}){
  let size=o.size;ctx.textAlign=o.align??'center';ctx.textBaseline='middle';ctx.fillStyle=o.color??INK;tracking(o.track??0);ctx.font=font(o.weight??700,size);
  while(o.max&&ctx.measureText(value).width>o.max&&size>10){size--;ctx.font=font(o.weight??700,size)}
  ctx.fillText(value,x,y);tracking(0);return ctx.measureText(value).width;
 }
 // Drawn with arcTo because ctx.roundRect is missing in Safari < 16 and Firefox < 112.
 function roundedPath(x:number,y:number,w:number,h:number,r:number){r=Math.min(r,w/2,h/2);ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath()}
 function goldRule(x1:number,x2:number,y:number,alpha=1){const g=ctx.createLinearGradient(x1,0,x2,0);g.addColorStop(0,'rgba(212,175,55,0)');g.addColorStop(.5,`rgba(212,175,55,${alpha})`);g.addColorStop(1,'rgba(212,175,55,0)');ctx.fillStyle=g;ctx.fillRect(x1,y,x2-x1,1.5)}
 const body=new Path2D(SHIRT_BODY),collar=new Path2D(SHIRT_COLLAR),cuffs=new Path2D(SHIRT_CUFFS);
 function shirt(cx:number,cy:number,size:number,color:string,number?:number|null){
  ctx.save();ctx.translate(cx-size/2,cy-size/2);ctx.scale(size/100,size/100);
  ctx.save();ctx.shadowColor='rgba(0,0,0,.45)';ctx.shadowBlur=14;ctx.shadowOffsetY=6;
  const g=ctx.createLinearGradient(10,0,90,100);g.addColorStop(0,shade(color,.25));g.addColorStop(.5,color);g.addColorStop(1,shade(color,-.35));
  ctx.fillStyle=g;ctx.fill(body);ctx.restore();
  ctx.lineJoin='round';ctx.lineWidth=2.5;ctx.strokeStyle=shade(color,-.5);ctx.stroke(body);
  ctx.lineCap='round';ctx.strokeStyle=trimOn(color);ctx.lineWidth=4;ctx.stroke(cuffs);ctx.lineWidth=5;ctx.stroke(collar);
  if(number!=null){ctx.textAlign='center';ctx.textBaseline='middle';ctx.font=font(800,38);ctx.fillStyle=inkOn(color);ctx.fillText(String(number),50,64)}
  ctx.restore();
 }

 // Background: night stadium with a maroon glow behind the header.
 ctx.fillStyle=NIGHT;ctx.fillRect(0,0,W,H);
 let glow=ctx.createRadialGradient(W/2,-120,40,W/2,-120,900);glow.addColorStop(0,'rgba(128,23,53,.75)');glow.addColorStop(1,'rgba(128,23,53,0)');ctx.fillStyle=glow;ctx.fillRect(0,0,W,H);
 glow=ctx.createRadialGradient(W/2,H+200,40,W/2,H+200,760);glow.addColorStop(0,'rgba(212,175,55,.16)');glow.addColorStop(1,'rgba(212,175,55,0)');ctx.fillStyle=glow;ctx.fillRect(0,0,W,H);
 ctx.save();ctx.strokeStyle='rgba(255,255,255,.025)';ctx.lineWidth=1;for(let i=-H;i<W;i+=18){ctx.beginPath();ctx.moveTo(i,0);ctx.lineTo(i+H*.6,H);ctx.stroke()}ctx.restore();

 // Header: crest, club name, MATCHDAY and match number.
 ctx.drawImage(cutOutCrest(crestImage,360),44,30,150,150);
 text('QATAR FOOTBALL KOOTTAM',214,62,{size:22,weight:600,color:GOLD,align:'left',track:5});
 text(match.date_only?'TEAM SHEET':'MATCHDAY',210,128,{size:104,weight:800,align:'left',max:520});
 const number=String(match.match_number??'').trim();
 if(number){text('MATCH',1028,62,{size:22,weight:600,color:GOLD,align:'right',track:5});text(number.startsWith('#')?number:'#'+number,1032,128,{size:104,weight:800,color:GOLD,align:'right',max:300})}

 // Info strip: date, kick-off and venue.
 const start=new Date(String(match.starts_at)),end=new Date(String(match.ends_at));
 const valid=(d:Date)=>!Number.isNaN(d.getTime());
 const date=valid(start)?start.toLocaleDateString('en-GB',{timeZone:'Asia/Qatar',weekday:'short',day:'2-digit',month:'short',year:'numeric'}).toUpperCase():'TBC';
 const time=(d:Date)=>d.toLocaleTimeString('en-US',{timeZone:'Asia/Qatar',hour:'numeric',minute:'2-digit'});
 const kickoff=match.date_only?'TBC':valid(start)?(valid(end)?`${time(start)} – ${time(end)}`:time(start)):'TBC';
 roundedPath(52,206,976,84,18);ctx.fillStyle='rgba(255,255,255,.05)';ctx.fill();ctx.strokeStyle='rgba(212,175,55,.35)';ctx.lineWidth=1.5;ctx.stroke();
 [['DATE',date],['KICK-OFF',kickoff],['VENUE',String(match.venue??'').toUpperCase()||'TBC']].forEach(([label,value],i)=>{
  const cx=52+976/6*(1+2*i);
  text(label,cx,230,{size:16,weight:600,color:GOLD,track:4});text(value,cx,262,{size:30,weight:700,max:300});
  if(i)ctx.fillStyle='rgba(212,175,55,.3)',ctx.fillRect(52+976/3*i,222,1.5,52);
 });

 // Team band: kit, name and formation for each side, VS in the middle.
 const color:Record<Side,string>={HOME:settings.homeColor||'#801735',AWAY:settings.awayColor||'#475463'};
 const teamName=(side:Side)=>{const n=side==='HOME'?settings.homeName:settings.awayName;return (n==='Home squad'?'TEAM A':n==='Away squad'?'TEAM B':n).toUpperCase()};
 const formation=(side:Side)=>side==='HOME'?settings.homeFormation:settings.awayFormation;
 (['HOME','AWAY'] as Side[]).forEach(side=>{
  const home=side==='HOME',kitX=home?92:988,textX=home?140:940,align=home?'left':'right';
  shirt(kitX,352,68,color[side]);
  text(teamName(side),textX,338,{size:46,weight:800,align,max:330});
  text(`FORMATION  ${formation(side)}`,textX,376,{size:18,weight:600,color:GOLD,align,track:3});
 });
 const vs=ctx.createLinearGradient(W/2-40,312,W/2+40,392);vs.addColorStop(0,'#F5DC8A');vs.addColorStop(1,'#B8891F');
 ctx.beginPath();ctx.arc(W/2,352,38,0,Math.PI*2);ctx.fillStyle=vs;ctx.fill();ctx.strokeStyle='rgba(255,255,255,.5)';ctx.lineWidth=1.5;ctx.stroke();
 text('VS',W/2,354,{size:32,weight:800,color:'#1C1406'});

 // Pitch: one pitch, away team attacking down from the top, home team up from the bottom.
 const {x:px,y:py,w:pw,h:ph}=PITCH;
 ctx.save();roundedPath(px,py,pw,ph,26);ctx.clip();
 const grass=ctx.createLinearGradient(0,py,0,py+ph);grass.addColorStop(0,'#1B6E3F');grass.addColorStop(.5,'#22834B');grass.addColorStop(1,'#1B6E3F');ctx.fillStyle=grass;ctx.fillRect(px,py,pw,ph);
 for(let i=0;i<12;i+=2){ctx.fillStyle='rgba(255,255,255,.035)';ctx.fillRect(px,py+ph/12*i,pw,ph/12)}
 const vignette=ctx.createRadialGradient(W/2,py+ph/2,ph*.25,W/2,py+ph/2,ph*.8);vignette.addColorStop(0,'rgba(0,0,0,0)');vignette.addColorStop(1,'rgba(0,0,0,.45)');ctx.fillStyle=vignette;ctx.fillRect(px,py,pw,ph);
 ctx.strokeStyle='rgba(255,255,255,.5)';ctx.lineWidth=3;
 const inset=22,lx=px+inset,ly=py+inset,lw=pw-inset*2,lh=ph-inset*2,mid=py+ph/2;
 ctx.strokeRect(lx,ly,lw,lh);ctx.beginPath();ctx.moveTo(lx,mid);ctx.lineTo(lx+lw,mid);ctx.stroke();
 ctx.beginPath();ctx.arc(W/2,mid,92,0,Math.PI*2);ctx.stroke();ctx.beginPath();ctx.arc(W/2,mid,5,0,Math.PI*2);ctx.fillStyle='rgba(255,255,255,.6)';ctx.fill();
 const boxW=lw*.5,boxH=lh*.15,sixW=lw*.24,sixH=lh*.055;
 ctx.strokeRect(W/2-boxW/2,ly,boxW,boxH);ctx.strokeRect(W/2-sixW/2,ly,sixW,sixH);ctx.strokeRect(W/2-boxW/2,ly+lh-boxH,boxW,boxH);ctx.strokeRect(W/2-sixW/2,ly+lh-sixH,sixW,sixH);
 ctx.beginPath();ctx.arc(W/2,ly+boxH-24,62,.2*Math.PI,.8*Math.PI);ctx.stroke();ctx.beginPath();ctx.arc(W/2,ly+lh-boxH+24,62,1.2*Math.PI,1.8*Math.PI);ctx.stroke();
 [[lx,ly,0],[lx+lw,ly,.5],[lx+lw,ly+lh,1],[lx,ly+lh,1.5]].forEach(([x,y,a])=>{ctx.beginPath();ctx.arc(x,y,14,a*Math.PI,(a+.5)*Math.PI);ctx.stroke()});
 ctx.restore();
 roundedPath(px,py,pw,ph,26);ctx.strokeStyle='rgba(212,175,55,.55)';ctx.lineWidth=2;ctx.stroke();

 // Players: kit, number and a name plate; the deepest formation decides the kit size so rows never collide.
 const starters=players.filter(p=>p.starter&&(p.side==='HOME'||p.side==='AWAY'));
 const firsts=starters.map(p=>p.name.trim().split(/\s+/)[0].toLowerCase());
 const label=(p:PosterPlayer)=>{const parts=p.name.trim().split(/\s+/),first=parts[0];return (firsts.filter(f=>f===first.toLowerCase()).length>1&&parts[1]?`${first} ${parts[1][0]}.`:first).toUpperCase()};
 const rows=Math.max(...(['HOME','AWAY'] as Side[]).map(s=>formation(s).split('-').length+1));
 const goalGap=54,halfGap=62,range=ph/2-goalGap-halfGap,spacing=range/Math.max(1,rows-1);
 // Kit plus name plate fills at most the row spacing, leaving a clear gap between rows.
 const kit=Math.round(Math.max(44,Math.min(84,(spacing-12)*.74))),plateH=Math.round(Math.max(22,Math.min(32,kit*.4)));
 starters.forEach(p=>{
  const side=p.side as Side,depth=Math.max(0,Math.min(1,(88-p.y)/74));
  const across=side==='HOME'?p.x:100-p.x,cx=px+60+Math.max(0,Math.min(100,across))/100*(pw-120);
  const fromGoal=goalGap+depth*range,cy=side==='HOME'?py+ph-fromGoal-plateH/2:py+fromGoal-plateH/2;
  const kitColor=p.position==='GOALKEEPER'?KEEPER_KIT[side]:color[side];
  ctx.save();ctx.fillStyle='rgba(0,0,0,.28)';ctx.beginPath();ctx.ellipse(cx,cy+kit*.5,kit*.36,kit*.09,0,0,Math.PI*2);ctx.fill();ctx.restore();
  shirt(cx,cy,kit,kitColor,p.shirtNumber);
  const name=label(p);ctx.font=font(700,plateH*.72);const nameW=Math.min(170,Math.max(kit*1.1,ctx.measureText(name).width+28)),top=cy+kit*.5+4;
  roundedPath(cx-nameW/2,top,nameW,plateH,plateH/2);ctx.fillStyle='rgba(6,9,13,.88)';ctx.fill();ctx.strokeStyle=side==='HOME'?shade(color.HOME,.35):shade(color.AWAY,.35);ctx.lineWidth=1.5;ctx.stroke();
  text(name,cx,top+plateH/2+1,{size:Math.round(plateH*.72),weight:700,max:nameW-18,track:1});
 });

 // Substitutes for each team.
 (['HOME','AWAY'] as Side[]).forEach((side,i)=>{
  const x=52+i*500,bench=players.filter(p=>p.side===side&&!p.starter).map(p=>p.name.trim().split(/\s+/)[0].toUpperCase());
  roundedPath(x,1272,476,104,18);ctx.fillStyle='rgba(255,255,255,.05)';ctx.fill();ctx.strokeStyle='rgba(212,175,55,.3)';ctx.lineWidth=1.5;ctx.stroke();
  ctx.fillStyle=color[side];ctx.fillRect(x+22,1294,4,18);
  text(`${teamName(side)} · SUBSTITUTES`,x+36,1304,{size:17,weight:600,color:GOLD,align:'left',track:3,max:420});
  // Wrap names onto two lines at most.
  ctx.font=font(700,24);const lines=[''];for(const n of bench.length?bench:['—']){const next=lines[lines.length-1]?lines[lines.length-1]+'  ·  '+n:n;if(ctx.measureText(next).width>430&&lines[lines.length-1]&&lines.length<2)lines.push(n);else lines[lines.length-1]=next}
  lines.forEach((line,l)=>text(line,x+24,1336+l*28-(lines.length-1)*6,{size:24,weight:700,color:INK,align:'left',max:430}));
 });

 // Footer.
 const motto=text('PLAY · SHARE · GROW',W/2,1408,{size:18,weight:600,color:MUTED,track:6});
 goldRule(160,W/2-motto/2-24,1407,.8);goldRule(W/2+motto/2+24,W-160,1407,.8);

 // A blob URL instead of a multi-megabyte data: URL, which mobile browsers often fail to download.
 const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/png'));
 if(!blob)throw new Error('Your browser could not create the poster image.');
 return URL.createObjectURL(blob);
}

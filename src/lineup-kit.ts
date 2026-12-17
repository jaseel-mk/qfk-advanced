// Shared look for kits on the lineup builder pitch and the match poster, so both read as one design.
// Shapes are drawn in a 100 x 100 box.
export const SHIRT_BODY='M30 8C38 13 62 13 70 8L93 21L84 45L74 41V93C58 97 42 97 26 93V41L16 45L7 21Z';
export const SHIRT_COLLAR='M37 10C42 22 58 22 63 10';
export const SHIRT_CUFFS='M88 23L80 43M12 23L20 43';
export const GOLD='#D4AF37';
export const KIT_FONT='"Barlow Condensed","Arial Narrow",Arial,sans-serif';
type Side='HOME'|'AWAY';
// Keepers wear gold (home) or ice white (away): distinct from both team colours and from the grass.
export const KEEPER_KIT:Record<Side,string>={HOME:'#D9B44A',AWAY:'#E8ECF1'};

function rgb(hex:string){const v=hex.replace('#','');const n=parseInt(v.length===3?v.split('').map(c=>c+c).join(''):v.slice(0,6),16);return [n>>16&255,n>>8&255,n&255]}
const hex2=(n:number)=>Math.round(Math.max(0,Math.min(255,n))).toString(16).padStart(2,'0');
// amount > 0 lightens towards white, < 0 darkens towards black.
export function shade(hex:string,amount:number){return '#'+rgb(hex).map(c=>hex2(amount>=0?c+(255-c)*amount:c*(1+amount))).join('')}
export function luminance(hex:string){const [r,g,b]=rgb(hex).map(c=>{c/=255;return c<=.03928?c/12.92:((c+.055)/1.055)**2.4});return .2126*r+.7152*g+.0722*b}
export const isLight=(hex:string)=>luminance(hex)>.35;
export const inkOn=(hex:string)=>isLight(hex)?'#14181d':'#ffffff';
// Gold trim on dark kits; dark trim on light or gold kits, where gold would vanish.
export const trimOn=(hex:string)=>isLight(hex)?'#14181d':GOLD;

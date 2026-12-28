(async()=>{
// TOWN: everything about one town (build/towns/<town>/town.json). PAGE.beach: which beach this page is for, or '' for the town map.
// SITE: sponsors, contact and ads (build/site.json). GEO: the coastline, loaded on the map page only.
const TOWN=window.TOWN,GEO=window.GEO,PAGE=window.PAGE,SITE=window.SITE,{sponsors:SPONSORS,contact:CONTACT,ads:ADS}=SITE;
const view=PAGE.beach?'beach':'map',PATH=`/${TOWN.id}/`;
if(view==='map'){const old=TOWN.beaches.find(b=>b.id===location.hash.slice(1));if(old){location.replace(PATH+old.id+'/');return}} // links from before beaches had pages

/* ---------- live data: NWS forecast grid + NOAA tides (US government, public domain) ---------- */
// Each break uses one 2.5 km NWS grid cell of open water. Cells on land report no surf.
const CELLS=TOWN.beaches.map(b=>b.cell),KEY='surf4:'+TOWN.id,FRESH=18e5;
const msg=$=>{const el=document.getElementById('loading');if(el)el.innerHTML=$};
async function getJSON(u,tries=1){for(let i=1;;i++){try{const r=await fetch(u);if(!r.ok)throw new Error(new URL(u).host+' answered '+r.status);return await r.json()}catch(e){if(i>=tries)throw e;await new Promise(f=>setTimeout(f,900*i))}}}
const pfmt=new Intl.DateTimeFormat('en-CA',{timeZone:TOWN.tz,hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
function pacific(ms){const o={};for(const p of pfmt.formatToParts(ms))o[p.type]=p.value;return`${o.year}-${o.month}-${o.day}T${o.hour}:${o.minute}`}
const wall=s=>Date.parse(s+'Z');
const addDay=(d,n)=>new Date(wall(d+'T00:00')+n*864e5).toISOString().slice(0,10);
// NWS values cover a time range such as 2026-12-24T12:00:00+00:00/PT6H; spread each over its hours, indexed by Pacific clock hour from midnight today.
function hours(vals,t0,f){const a=[];for(const{validTime,value}of vals||[]){if(value==null)continue;const[s,d]=validTime.split('/'),m=/^P(?:(\d+)D)?(?:T(?:(\d+)H)?)?/.exec(d),n=(+m[1]||0)*24+(+m[2]||0),st=Date.parse(s);
  for(let h=0;h<n;h++){const i=Math.round((wall(pacific(st+h*36e5))-t0)/36e5);if(i>=0&&i<240)a[i]=f(value)}}
 // carry a value across short gaps (up to 6 h, or a clock change); longer gaps stay empty
 for(let i=1,g=0;i<a.length;i++){if(a[i]===undefined){if(++g<=6)a[i]=a[i-1]??null;else a[i]=null}else g=0}
 return Array.from({length:240},(_,i)=>a[i]??null)}
function wxCode(list,cc){const L=(list||[]).filter(w=>w.weather&&/likely|definite|occasional|numerous|widespread|periods|areas|frequent|brief/.test(w.coverage||'definite')),has=x=>L.find(w=>w.weather.includes(x)),k=w=>/heavy/.test(w.intensity)?2:/light/.test(w.intensity)?0:1;let w;
 if(has('thunder'))return 95;if(w=has('rain_showers'))return[80,81,82][k(w)];if(w=has('rain'))return[61,63,65][k(w)];if(has('drizzle'))return 51;if(has('fog'))return 45;
 return cc==null?2:cc<12?0:cc<38?1:cc<70?2:3}
function parseCell(j,t0){const p=j.properties,h=(k,f)=>hours(p[k]&&p[k].values,t0,f),r1=x=>+(+x).toFixed(1),r2=x=>+(+x).toFixed(2),int=x=>Math.round(x),mph=x=>Math.round(x*.621371);
 const c={sh:h('primarySwellHeight',r2),sp:h('wavePeriod',r1),sd:h('primarySwellDirection',int),h2:h('secondarySwellHeight',r2),p2:h('wavePeriod2',r1),d2:h('secondarySwellDirection',int),wh:h('waveHeight',r2)};
 const cc=h('skyCover',int),wt=h('weather',x=>x),w={at:h('temperature',x=>int(x*9/5+32)),ws:h('windSpeed',mph),wdir:h('windDirection',int),wg:h('windGust',mph),cc};
 w.code=cc.map((v,i)=>wxCode(wt[i],v));w.vis=h('visibility',int).map((v,i)=>v??(w.code[i]===45?1500:16000));
 const ok=i=>c.sh[i]!=null&&c.sp[i]!=null&&c.sd[i]!=null&&w.ws[i]!=null&&w.wdir[i]!=null&&w.at[i]!=null&&cc[i]!=null;
 let first=0;while(first<240&&!ok(first))first++;let end=first;while(end<240&&ok(end))end++;
 if(!c.sh.some(v=>v>0))end=first; // a masked (land) cell reports 0 throughout
 return{c,w,first,end}}
// Sunrise and sunset, NOAA solar equations, for the town
function sunTimes(day){const R=Math.PI/180,lat=TOWN.lat*R,lon=TOWN.lon,n=(wall(day+'T12:00')-Date.UTC(2000,0,1,12))/864e5,J=n-lon/360,M=(357.5291+.98560028*J)%360,C=1.9148*Math.sin(M*R)+.02*Math.sin(2*M*R)+.0003*Math.sin(3*M*R),l=(M+C+180+102.9372)%360,tr=J+.0053*Math.sin(M*R)-.0069*Math.sin(2*l*R),de=Math.asin(Math.sin(l*R)*Math.sin(23.44*R)),w=Math.acos((Math.sin(-.833*R)-Math.sin(lat)*Math.sin(de))/(Math.cos(lat)*Math.cos(de)))/R/360,ms=x=>Date.UTC(2000,0,1,12)+x*864e5;return[pacific(ms(tr-w)),pacific(ms(tr+w))]}
async function load(){
 const me=TOWN.beaches.findIndex(b=>b.id===PAGE.beach),keys=me<0?[KEY]:[KEY,KEY+':'+PAGE.beach];
 // a beach page can reuse what the map page saved
 for(const k of keys)try{const c=JSON.parse(localStorage.getItem(k));if(c&&Date.now()-c.at<FRESH)return c}catch(e){}
 const day0=pacific(Date.now()).slice(0,10),t0=wall(day0+'T00:00'),nowI=(wall(pacific(Date.now()))-t0)/36e5;
 const b=addDay(day0,-1).replace(/-/g,''),e=addDay(day0,9).replace(/-/g,''),coops='https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?',tail='&time_zone=lst_ldt&units=english&format=json&application=sc_surf_map';
 const tideAt=k=>getJSON(`${coops}product=predictions&station=${TOWN.tides[k].id}&begin_date=${b}&end_date=${e}&datum=MLLW&interval=hilo${tail}`,2).then(j=>{if(!j.predictions)throw new Error('NOAA tide predictions are unavailable');return j.predictions.map(p=>[p.t,+(+p.v).toFixed(2),p.type])});
 // if another station fails, use the town's main one
 const tideSwap=[],main=TOWN.mainTide,stations=me<0?Object.keys(TOWN.tides):[TOWN.beaches[me].tide];
 const tidesP=Promise.all(stations.map(k=>tideAt(k).catch(x=>{if(k===main)throw x;tideSwap.push(k);return tideAt(main)}))).then(L=>Object.fromEntries(stations.map((k,i)=>[k,L[i]])));
 const usable=g=>g.end-Math.max(nowI,g.first)>=12,cell=c=>getJSON(`https://api.weather.gov/gridpoints/${TOWN.office}/${c}`,3).then(j=>parseCell(j,t0));
 // a missing cell borrows the nearest break's forecast; borrowed breaks are named in the footer
 async function gridAll(){const uniq=[...new Set(CELLS)],grids=await Promise.allSettled(uniq.map(cell)),good=[];
  grids.forEach((g,i)=>{if(g.status==='fulfilled'&&usable(g.value))good.push(i)});
  if(good.length<uniq.length/2){const bad=grids.find(g=>g.status==='rejected');throw new Error(bad?String(bad.reason.message):'The National Weather Service swell forecast is incomplete right now')}
  const near=i=>good.reduce((a,g)=>Math.abs(g-i)<Math.abs(a-i)?g:a,good[0]);
  return{use:good.map(i=>grids[i].value),beachCell:CELLS.map(c=>good.indexOf(near(uniq.indexOf(c)))),borrowed:CELLS.map((c,i)=>good.includes(uniq.indexOf(c))?-1:i).filter(i=>i>=0)}}
 async function gridOne(){const order=[...new Set(CELLS.map((c,i)=>[Math.abs(i-me),c]).sort((a,b)=>a[0]-b[0]).map(x=>x[1]))].slice(0,3);let err;
  for(const c of order)try{const g=await cell(c);if(usable(g)){const bc=[];bc[me]=0;return{use:[g],beachCell:bc,borrowed:c===CELLS[me]?[]:[me]}}}catch(x){err=x}
  throw err||new Error('The National Weather Service swell forecast is incomplete right now')}
 const optional=p=>p.then(v=>v,()=>null);
 const[{use,beachCell,borrowed},tides,wt,by,zones]=await Promise.all([me<0?gridAll():gridOne(),tidesP,
  optional(getJSON(`${coops}product=water_temperature&station=${TOWN.gauge.id}&date=latest${tail}`)),
  optional(getJSON(new URL(TOWN.buoy.api,location.href).href)),
  Promise.all(me<0?TOWN.zones.map(z=>optional(getJSON(`https://api.weather.gov/zones/forecast/${z.id}/forecast`))):[])]);
 const first=Math.max(...use.map(u=>u.first)),n=Math.min(...use.map(u=>u.end)),cut=o=>{const r={};for(const k in o)r[k]=o[k].slice(0,n);return r};
 const days=[];for(let d=0;d*24<n;d++)days.push(addDay(day0,d));const suns=days.map(sunTimes);
 const nws=zones.map((r,i)=>r&&r.properties?{...TOWN.zones[i],updated:pacific(Date.parse(r.properties.updated)),periods:r.properties.periods.slice(0,4).map(p=>[p.name,p.detailedForecast])}:{...TOWN.zones[i],updated:null,periods:[]});
 const g=wt&&wt.data?wt.data[0]:null,now=Date.now(),bv=by&&Number.isFinite(by.f)?by:null;
 const D={fetchedAt:pacific(now),off:Math.round((wall(pacific(now))-now)/36e5),start:day0+'T00:00',first,n,cells:use.map(u=>cut(u.c)),wx:use.map(u=>cut(u.w)),beachCell,borrowed,tideSwap,
  days,rise:suns.map(s=>s[0]),set:suns.map(s=>s[1]),
  tides,obs:{gauge:g&&g.v?{t:g.t.replace(' ','T'),f:+g.v}:null,buoy:bv?{t:pacific(Date.parse(bv.time)),f:bv.f}:null},nws};
 try{localStorage.removeItem('sc-surf-v3');localStorage.setItem(me<0?KEY:keys[1],JSON.stringify({at:now,D}))}catch(e){}
 return{at:now,D}}
let D,loadedAt;try{({D,at:loadedAt}=await load())}catch(err){msg(`Could not load live conditions: ${String(err.message).replace(/[<>&]/g,'')}. The data service may be down for a moment, or your connection may have dropped. <button onclick="location.reload()">Try again</button>`);return}
document.getElementById('loading').remove();document.body.classList.remove('wait');
const G=GEO;
const $=id=>document.getElementById(id);
const P=s=>{const[a,b='00:00']=s.replace(' ','T').split('T');const[y,m,d]=a.split('-').map(Number);const[h,mi]=b.split(':').map(Number);return Date.UTC(y,m-1,d,h,mi)};
const T0=P(D.start),N=D.n,ix=s=>(P(s)-T0)/36e5;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=new Intl.DateTimeFormat('en-US',{timeZone:TOWN.tz,hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'});
function nowIdx(){const o={};for(const p of fmt.formatToParts(new Date()))o[p.type]=+p.value;return(Date.UTC(o.year,o.month-1,o.day,o.hour,o.minute,o.second)-T0)/36e5}
const dfmt=(t,opt)=>new Date(T0+t*36e5).toLocaleString('en-US',Object.assign({timeZone:'UTC'},opt));
const clock=t=>dfmt(t,{hour:'numeric',minute:'2-digit'}),dayhr=t=>dfmt(t,{weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
const V=(a,t)=>{t=clamp(t,0,N-1);const i=Math.floor(t),f=t-i,x=a[i],y=a[Math.min(i+1,N-1)];return x==null?y:y==null?x:x+(y-x)*f};
const NR=(a,t)=>a[clamp(Math.round(t),0,N-1)];
const C16=['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'];
const cmp=d=>C16[Math.round(((d%360)+360)%360/22.5)%16];
const FT=3.28084,F=c=>c*9/5+32,adiff=(a,b)=>Math.abs(((a-b+540)%360)-180);
const WX={0:'Clear',1:'Mostly clear',2:'Partly cloudy',3:'Overcast',45:'Fog',48:'Fog',51:'Drizzle',53:'Drizzle',55:'Drizzle',61:'Light rain',63:'Rain',65:'Heavy rain',80:'Showers',81:'Showers',82:'Heavy showers',95:'Thunderstorm'};
const TIDES={};for(const k in D.tides)TIDES[k]=D.tides[k].map(([t,v,y])=>({t:ix(t),v,k:y}));
function tide(st,t){const L=TIDES[st];let a=null,b=null;for(const e of L){if(e.t<=t)a=e;else{b=e;break}}if(!a)return{v:b.v,next:b,rising:true};if(!b)return{v:a.v,next:null,rising:a.k==='L'};const f=(t-a.t)/(b.t-a.t);return{v:a.v+(b.v-a.v)*(1-Math.cos(Math.PI*f))/2,next:b,rising:b.v>a.v}}
function sun(t){const d=clamp(Math.floor(t/24),0,D.days.length-1),r=ix(D.rise[d]),s=ix(D.set[d]);let e;if(t>=r&&t<=s)e=Math.sin(Math.PI*(t-r)/(s-r));else e=-Math.min(1,(t<r?r-t:t-s)/1.6);return{r,s,e,f:(t-r)/(s-r),d}}
function moon(t){const ms=T0+t*36e5-D.off*36e5;const age=(((ms-Date.UTC(2000,0,6,18,14))/864e5)%29.530589+29.530589)%29.530589;const ill=(1-Math.cos(2*Math.PI*age/29.530589))/2;const hr=((t%24)+24)%24;const tr=(12+age/29.530589*24.8)%24;let ha=hr-tr;if(ha>12)ha-=24;if(ha<-12)ha+=24;const names=['New moon','Waxing crescent','First quarter','Waxing gibbous','Full moon','Waning gibbous','Last quarter','Waning crescent'];return{age,ill,ha,name:names[Math.round(age/29.530589*8)%8],alt:Math.cos(Math.PI*ha/12.4)}}

/* ---------- breaks ---------- */
const BEACHES=TOWN.beaches;
const REF={town:BEACHES.findIndex(b=>b.id===TOWN.ref.town),north:BEACHES.findIndex(b=>b.id===TOWN.ref.north[0]),south:BEACHES.findIndex(b=>b.id===TOWN.ref.south[0])};
const BI={};BEACHES.forEach((b,i)=>{b.i=i;b.c=D.cells[D.beachCell[i]];b.w=D.wx[D.beachCell[i]];BI[b.id]=b});
const pf=p=>p<8?.7:p<10?.85:p<13?1:1.15;
function expo(b,d){if(d==null)return 0;for(const[lo,hi,f]of b.win)if(d>=lo&&d<=hi)return f;return .12}
const RL=['Flat','Poor','Fair','Good','Firing'],RC=['#8aa0ad','#6fb3d2','#f2c14e','#ff8a5b','#ff3b5c'];
function rate(b,t){const c=b.c,w=b.w,sh=V(c.sh,t)*FT,sp=V(c.sp,t),sd=NR(c.sd,t),h2=(NR(c.h2,t)||0)*FT,p2=NR(c.p2,t)||0,d2=NR(c.d2,t);
 const f1=expo(b,sd),f2=d2==null?0:expo(b,d2),e1=sh*f1*pf(sp),e2=h2*f2*pf(p2),eff=Math.max(e1,e2)+Math.min(e1,e2)*.3;
 const ws=V(w.ws,t),wd=NR(w.wdir,t),rel=adiff(wd,b.off),wk=ws<4?'light':rel<=50?'offshore':rel>=130?'onshore':'cross-shore';
 let s=eff<1?0:eff<2.5?1:eff<4?2:eff<7?3:4;if(wk==='onshore')s-=ws>14?2:ws>8?1:0;else if(wk==='cross-shore'&&ws>14)s-=1;s=clamp(s,eff<1?0:1,4); // wind can spoil a wave, not flatten it: Flat is only for under 1 ft

 const tv=tide(b.tide,t);return{eff,s,label:RL[s],col:RC[s],lo:Math.max(0,Math.round(eff*.75)),hi:Math.max(1,Math.round(eff*1.15)),wk,ws,wd,sh,sp,sd,h2,p2,d2,f1,f2,tv,tideOk:tv.v>=b.tl[0]&&tv.v<=b.tl[1]}}
const range=r=>!r.s?'Flat':r.lo>=r.hi?`${r.hi} ft`:`${r.lo}–${r.hi} ft`;

/* ---------- map ---------- */
const svgM=$('map');const proj=(lon,lat)=>[(lon-G.lon0)*G.cs*G.k,(G.lat1-lat)*G.k];
const CP=view!=='map'?[]:[...G.coast.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(m=>[+m[1],+m[2]]);
if(view==='map')BEACHES.forEach(b=>{const[x,y]=proj(b.lon,b.lat);let best=null,bd=1e9;for(const p of CP){const d=(p[0]-x)**2+(p[1]-y)**2;if(d<bd){bd=d;best=p}}[b.mx,b.my]=bd<1600?best:[x,y]});
let zoom,ZA,ZT;if(view==='map'){ZA=[0,0,G.W,G.H];const[lo,la,tw]=TOWN.zoom,tc=proj(lo,la);ZT=[tc[0]-tw/2,tc[1]-tw*G.H/G.W/2-4,tw,tw*G.H/G.W];zoom=ZA}
const PLACES=TOWN.places;
function drawMap(){return;const cw=svgM.clientWidth||1000,ch=svgM.clientHeight||662,[zx,zy,zw,zh]=zoom,u=Math.max(zw/cw,zh/ch),vw=cw*u,vh=ch*u,vx=zx+zw/2-vw/2,vy=zy+zh/2-vh/2;const t=cur;
 const town=D.cells[D.beachCell[REF.town]],sd=NR(town.sd,t),sp=V(town.sp,t);
 let o=`<rect x="-3000" y="-3000" width="7000" height="7000" fill="#0b3954"/>`;
 o+=`<g transform="rotate(${(sd+180-180)%360} ${vx+vw/2} ${vy+vh/2})"><g id="swl" style="--sp:${(sp*.45).toFixed(1)}s">`;
 const step=24*u*Math.max(1,24/(24*u*cw/vw));for(let y=-1600;y<1600;y+=24)o+=`<path d="M${vx+vw/2-1500} ${vy+vh/2+y}h3000" stroke="#ffffff" stroke-opacity=".14" stroke-width="${1.6*u}"/>`;
 o+=`</g></g>`;
 o+=`<path d="${G.land}" fill="#dcc59d"/>`;
 o+=`<path d="${G.rivers}" fill="none" stroke="#5aa0c8" stroke-width="${2*u}"/>`;
 o+=`<path d="${G.roads}" fill="none" stroke="#b69a6f" stroke-width="${2*u}"/>`;
 o+=`<path d="${G.coast}" fill="none" stroke="#8a6a44" stroke-width="${2.4*u}" stroke-linejoin="round"/>`;
 o+=`<path d="${G.piers}" fill="none" stroke="#5a3d22" stroke-width="${2.2*u}"/>`;
 const fs=13*u;o+=`<g font-family="Barlow,sans-serif" font-size="${fs}" text-anchor="middle" paint-order="stroke" stroke-linejoin="round">`;
 for(const[n,lo,la]of PLACES){const[x,y]=proj(lo,la);if(x<vx||x>vx+vw||y<vy||y>vy+vh)continue;const sea=/Bay|Ocean/.test(n);o+=`<text x="${x}" y="${y}" fill="${sea?'#9cc3d6':'#5a4630'}" stroke="${sea?'#0b3954':'#dcc59d'}" stroke-width="${3*u}" font-style="${sea?'italic':'normal'}" font-weight="600">${esc(n)}</text>`}
 o+=`</g>`;
 // pins + labels
 const R=BEACHES.map(b=>rate(b,t)),placed=[],pins=BEACHES.map(b=>[(b.mx-vx)/u,(b.my-vy)/u]);
 const offs=[[0,26],[0,48],[0,70],[-46,36],[46,36],[0,92],[-60,62],[60,62],[0,114],[-70,90],[70,90],[0,136]];
 const hit=(x,y,w,h)=>placed.some(p=>x<p[0]+p[2]&&x+w>p[0]&&y<p[1]+p[3]&&y+h>p[1])||pins.some(([px,py])=>px>x-8&&px<x+w+8&&py>y-8&&py<y+h+8);
 let lab='',pin='';
 BEACHES.forEach((b,i)=>{const[px,py]=pins[i];if(px<-10||px>cw+10||py<-10||py>ch+10)return;const r=R[i];
  const txt=`${b.name} · ${range(r)}`,w=txt.length*7.2+16,h=22;let L=null;
  for(const[dx,dy]of offs){const x=px+dx-w/2,y=py+dy-h/2;if(x<2||x+w>cw-2||y+h>ch-2)continue;if(!hit(x,y,w,h)){L=[x,y,w,h];break}}
  const g=`<a href="${PATH}${b.id}/" data-i="${i}" aria-label="${esc(b.name)}, ${esc(r.label)}, ${esc(range(r))}">`;
  if(L){placed.push(L);const[x,y,w2,h2]=L;lab+=`${g}<line x1="${b.mx}" y1="${b.my}" x2="${vx+(x+w2/2)*u}" y2="${vy+y*u}" stroke="#fff" stroke-opacity=".6" stroke-width="${u}"/><rect x="${vx+x*u}" y="${vy+y*u}" width="${w2*u}" height="${h2*u}" rx="${11*u}" fill="#06131f" fill-opacity=".85"/><circle cx="${vx+(x+10)*u}" cy="${vy+(y+h2/2)*u}" r="${4*u}" fill="${r.col}"/><text x="${vx+(x+w2/2+5)*u}" y="${vy+(y+15)*u}" font-size="${12.5*u}" font-family="Barlow,sans-serif" font-weight="600" fill="#fff" text-anchor="middle">${esc(txt)}</text></a>`}
  pin+=`${g}<circle class="pin" cx="${b.mx}" cy="${b.my}" r="${8*u}" fill="${r.col}" stroke="#06131f" stroke-width="${2.5*u}"/></a>`});
 o+=lab+pin;svgM.setAttribute('viewBox',[vx,vy,vw,vh].join(' '));svgM.innerHTML=o;}
if(view==='map'){
const roMap=new ResizeObserver(drawMap);roMap.observe(svgM);
svgM.addEventListener('pointermove',e=>{const a=e.target.closest('a[data-i]'),tip=$('tip');if(!a){tip.style.display='none';return}const b=BEACHES[+a.dataset.i],r=rate(b,cur),bx=$('mapbox').getBoundingClientRect();tip.innerHTML=`<b>${esc(b.name)}</b>${esc(r.label)}, ${esc(range(r))}<br>${esc(b.type)} · ${Math.round(r.ws)} mph ${esc(r.wk)} wind<br>Tide ${r.tv.v.toFixed(1)} ft ${r.tv.rising?'rising':'falling'}`;tip.style.display='block';tip.style.left=Math.min(e.clientX-bx.left+14,bx.width-250)+'px';tip.style.top=(e.clientY-bx.top+14)+'px'});
svgM.addEventListener('pointerleave',()=>{$('tip').style.display='none'});
$('zAll').addEventListener('click',()=>{zoom=ZA;$('zAll').classList.add('on');$('zTown').classList.remove('on');drawMap()});
$('zTown').addEventListener('click',()=>{zoom=ZT;$('zTown').classList.add('on');$('zAll').classList.remove('on');drawMap()});
}

const arrow=d=>`<svg width="34" height="34" viewBox="-17 -17 34 34" aria-hidden="true"><circle r="16" fill="none" stroke="#3a7396"/><path d="M0-12L6 8 0 4-6 8z" fill="#ff9a82" transform="rotate(${(+d+180)%360})"/></svg>`;
const card=([h,b,s])=>`<div class="st"><h2>${h}</h2><div class="big">${b}</div><div class="sub">${s}</div></div>`;
function waterCard(){const g=D.obs.gauge,y=D.obs.buoy,w=y||g,p=B||TOWN,when=o=>esc(dayhr(ix(o.t)));
 const mi=Math.round(Math.hypot((p.lat-TOWN.buoy.lat)*69,(p.lon-TOWN.buoy.lon)*69*Math.cos(p.lat*Math.PI/180)));
 const by=y?`Measured ${y.f.toFixed(1)}°F at <a href="https://www.ndbc.noaa.gov/station_page.php?station=${TOWN.buoy.id}">buoy ${TOWN.buoy.id}</a> in ${esc(TOWN.buoy.name)}, about ${mi} miles from ${esc(p.name)}, ${when(y)}. `:'';
 const mo=g?`${y?'':'Measured '}${g.f.toFixed(1)}°F at the ${esc(TOWN.gauge.name)}, ${when(g)}. `:'';
 return['Water temperature',w?`${w.f.toFixed(0)}<small>°F</small>`:'–',w?by+mo+'Water at the beach can differ.':'No measured reading is available right now.']}
function tideTxt(tv,t){const nx=tv.next;return nx?`Next ${nx.k==='H'?'high':'low'} ${nx.v.toFixed(1)} ft at ${esc(clock(nx.t))}${Math.floor(nx.t/24)!==Math.floor(t/24)?' '+esc(dfmt(nx.t,{weekday:'short'})):''}.`:'No later tide loaded.'}
function sunTxt(sn,t){return`Sunrise ${esc(clock(sn.r))}, sunset ${esc(clock(sn.s))}. ${t>=sn.r&&t<=sn.s?`${(sn.s-t).toFixed(1)} h of light left.`:t<sn.r?`First light in ${(sn.r-t).toFixed(1)} h.`:'After dark.'}`}
function mapStats(){const t=cur,town=D.cells[D.beachCell[REF.town]],w=D.wx[D.beachCell[REF.town]],nc=D.wx[D.beachCell[REF.north]],so=D.wx[D.beachCell[REF.south]],tv=tide(TOWN.mainTide,t),sn=sun(t),mo=moon(t),o=D.obs;
 const R=BEACHES.map(b=>({b,r:rate(b,t)})).sort((a,c)=>c.r.eff-a.r.eff),best=R[0];
 $('rstats').innerHTML=[
 waterCard(),
 [`Tide, ${esc(TOWN.tides[TOWN.mainTide].name)}`,`${tv.v.toFixed(1)}<small>ft ${tv.rising?'rising':'falling'}</small>`,tideTxt(tv,t)],
 ['Main swell',`${(V(town.sh,t)*FT).toFixed(1)}<small>ft @ ${V(town.sp,t).toFixed(0)} s</small>${arrow(NR(town.sd,t))}`,`From the ${cmp(NR(town.sd,t))} (${NR(town.sd,t)}°), forecast off the town breaks.`],
 [`Wind off ${esc(TOWN.name)}`,`${Math.round(V(w.ws,t))}<small>mph ${cmp(NR(w.wdir,t))}</small>${arrow(NR(w.wdir,t))}`,`Gusts ${Math.round(V(w.wg,t))} mph. ${esc(TOWN.ref.north[1])} ${Math.round(V(nc.ws,t))} mph ${cmp(NR(nc.wdir,t))}, ${esc(TOWN.ref.south[1])} ${Math.round(V(so.ws,t))} mph ${cmp(NR(so.wdir,t))}.`],
 ['Air and sky',`${Math.round(V(w.at,t))}<small>°F</small>`,`${esc(WX[NR(w.code,t)]||'Mixed')}, ${Math.round(V(w.cc,t))}% cloud.`],
 ['Time of day',esc(clock(t)),sunTxt(sn,t)],
 ['Combined seas',`${(V(town.wh,t)*FT).toFixed(1)}<small>ft</small>`,`Significant wave height off the town breaks, NWS forecast. Measured buoy readings: NDBC ${TOWN.seasBuoys.map(s=>`<a href="https://www.ndbc.noaa.gov/station_page.php?station=${s}">${s}</a>`).join(' and ')}.`],
 ['Moon',`${Math.round(mo.ill*100)}<small>% lit</small>`,`${mo.name}, day ${mo.age.toFixed(0)} of 29.5.`]].map(card).join('');
 const mx=Math.max(4,...R.map(x=>x.r.eff));
 $('rank').innerHTML=R.map(({b,r})=>`<a href="${PATH}${b.id}/"><span class="nm">${esc(b.name)}<small>${esc(range(r))} · ${esc(r.label)} · ${esc(r.wk)} wind</small></span><span class="bar"><i style="width:${Math.max(3,r.eff/mx*100)}%;background:${r.col}"></i></span></a>`).join('');
 $('pill').innerHTML=`Best <b style="background:${best.r.col}">${esc(best.b.name)}</b>${esc(range(best.r))}`;
 $('lede').textContent=when()+`${(V(town.sh,t)*FT).toFixed(0)} ft ${cmp(NR(town.sd,t))} swell at ${V(town.sp,t).toFixed(0)} seconds, ${Math.round(V(w.ws,t))} mph ${cmp(NR(w.wdir,t))} wind off town${D.obs.buoy?`, water ${D.obs.buoy.f.toFixed(0)}°F at ${TOWN.buoy.short}`:D.obs.gauge?`, water ${D.obs.gauge.f.toFixed(0)}°F at ${TOWN.gauge.short}`:''}. Best bet: ${best.b.name}, ${range(best.r)}.`;
 const wd=NR(w.wdir,t);$('windbox').innerHTML=`${arrow(wd)}<span><b>${Math.round(V(w.ws,t))} mph</b><br>wind from ${cmp(wd)}</span>`;
}
if(view==='map')$('nws').innerHTML=D.nws.map(z=>`<div><h3>${esc(z.name)}</h3><div class="sub" style="color:var(--mute)">Zone ${esc(z.id)}, ${z.updated?`issued ${esc(z.updated.replace('T',' '))}`:'forecast unavailable right now, see <a href="https://forecast.weather.gov/shmrn.php?mz=${z.id.toLowerCase()}">weather.gov</a>'}</div><dl>${z.periods.slice(0,2).map(([n,x])=>`<dt>${esc(n)}</dt><dd>${esc(x)}</dd>`).join('')}</dl><details><summary>Later periods</summary><dl>${z.periods.slice(2).map(([n,x])=>`<dt>${esc(n)}</dt><dd>${esc(x)}</dd>`).join('')}</dl></details></div>`).join('');

/* ---------- scene ---------- */
const cv=$('cv'),cx=cv&&cv.getContext('2d');let W=0,H=0;
const hex=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
const mix=(a,b,f)=>{const x=hex(a),y=hex(b);return'#'+x.map((v,i)=>Math.round(v+(y[i]-v)*clamp(f,0,1)).toString(16).padStart(2,'0')).join('')};
const rgba=(h,a)=>{const[r,g,b]=hex(h);return`rgba(${r},${g},${b},${a})`};
const rnd=(()=>{let s=7;return()=>(s=(s*16807)%2147483647)/2147483647})();
const STARS=Array.from({length:120},()=>[rnd(),rnd(),rnd()]),CLOUDS=Array.from({length:9},()=>[rnd(),rnd(),.6+rnd()*.8]),KELP=Array.from({length:14},()=>[rnd(),rnd(),rnd()]),ROCKS=Array.from({length:22},()=>[rnd(),rnd(),rnd()]),SURF=Array.from({length:9},()=>[rnd(),rnd(),rnd()*6]);
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
let S=null,B=BI[PAGE.beach]||null;
function sizeCv(){const r=cv.getBoundingClientRect();if(!r.width)return;const dpr=Math.min(2,devicePixelRatio||1);W=r.width;H=r.height;cv.width=Math.round(W*dpr);cv.height=Math.round(H*dpr);cx.setTransform(dpr,0,0,dpr,0,0);paint(performance.now()/1000)}
const roScene=new ResizeObserver(sizeCv);if(cv)roScene.observe($('scene'));
function sky(e,cc){const night=['#070d24','#1b2850'],dusk=['#34407a','#f2925f'],day=['#3d8fd1','#bfe2f0'];let top,bot;if(e<0){const f=Math.pow(clamp(1+e/.7,0,1),1.5);top=mix(night[0],dusk[0],f);bot=mix(night[1],dusk[1],f)}else{const f=clamp(e/.35,0,1);top=mix(dusk[0],day[0],f);bot=mix(dusk[1],day[1],f)}const g=clamp((cc-30)/70,0,1)*.55,gr=e>0?'#8e9aa6':'#2a3140';return[mix(top,gr,g),mix(bot,gr,g*.8)]}
const FAR={south:[[0,.07],[.08,.075],[.16,.05],[.24,.035],[.3,.03],[.36,.045],[.44,.06],[.5,.085],[.56,.07],[.61,.04],[.65,.02],[.69,.008],[.72,0]],
 southeast:[[0,.02],[.1,.03],[.2,.025],[.3,.04],[.42,.05],[.55,.06],[.65,.08],[.72,.07],[.8,.05],[.86,.03],[.9,.01],[.93,0]],
 open:[[0,.012],[.05,.006],[.09,0]],west:[[.74,0],[.8,.015],[.86,.03],[.92,.05],[1,.07]]};
function paint(clk){return;if(!S||!W||!B)return;if(look()==='poster')return paintPoster(clk);cx.save();cx.translate(W/2,H/2);cx.rotate(-.006);cx.scale(1.015,1.015);cx.translate(-W/2,-H/2);paintCam(clk);cx.restore();soften();camFX(clk)}
// blur the finished picture once; a filter left on while drawing would blur every shape separately, which is very slow
const SOFT=document.createElement('canvas');
function soften(){if(SOFT.width!==cv.width||SOFT.height!==cv.height){SOFT.width=cv.width;SOFT.height=cv.height}SOFT.getContext('2d').drawImage(cv,0,0);cx.filter=`blur(${Math.max(.6,W/1000).toFixed(2)}px)`;cx.drawImage(SOFT,0,0,W,H);cx.filter='none'}
function paintCam(clk){
const{e,cc,code,vis,eff,sp,sd,ws,tv,mo,sunf,r}=S;
 const L=clamp((e+.35)/.7,.12,1),dark=c=>mix('#050a16',c,L);
 const sandy=B.fg!=='cliff',hz=H*.4,yw=H*(sandy?.66+clamp((tv+1)/7,0,1)*.1:.79+clamp((tv+1)/7,0,1)*.075),cliff=H*.885;
 const[st,sb]=sky(e,cc);
 let g=cx.createLinearGradient(0,0,0,hz);g.addColorStop(0,st);g.addColorStop(1,sb);cx.fillStyle=g;cx.fillRect(0,0,W,hz+1);
 if(e<-.15){const a=clamp((-e-.15)/.5,0,1)*(1-cc/130);cx.fillStyle='#fff';for(const[x,y,s]of STARS){cx.globalAlpha=a*(.35+.65*s)*(.7+.3*Math.sin(clk*2+s*40));cx.fillRect(x*W,y*hz*.92,s>.85?2:1.2,s>.85?2:1.2)}cx.globalAlpha=1}
 // sun: rises left (east) sets right (west) for south-facing; west-facing beaches see sunset ahead
 const sunX=f=>B.far==='west'||B.far==='open'?W*(-.25+1.05*f):W*(.06+.88*f);
 let sx=null,sy=null;if(sunf>-.08&&sunf<1.08){const f=clamp(sunf,0,1);sx=sunX(f);sy=hz-Math.sin(Math.PI*f)*hz*.62+(sunf<0||sunf>1?20:0);if(sx>-60){const rg=cx.createRadialGradient(sx,sy,0,sx,sy,90);rg.addColorStop(0,rgba(e<.25?'#ffc58a':'#fff6d8',.55*(1-cc/160)));rg.addColorStop(1,rgba('#ffd9a0',0));cx.fillStyle=rg;cx.fillRect(sx-90,sy-90,180,180);cx.fillStyle=e<.25?'#ffb36b':'#fff4cf';cx.beginPath();cx.arc(sx,sy,Math.max(10,H*.03),0,7);cx.fill()}}
 if(mo.alt>0&&e<.35){const mx=W*(.5+mo.ha/12.4*.9),my=hz-mo.alt*hz*.7,rr=Math.max(8,H*.024);if(mx>-rr&&mx<W+rr){cx.save();cx.globalAlpha=e>0?.5:1;cx.fillStyle='#22304f';cx.beginPath();cx.arc(mx,my,rr,0,7);cx.fill();cx.fillStyle='#f1ecd8';cx.beginPath();const k=Math.cos(2*Math.PI*mo.age/29.530589),wax=mo.age<14.765;cx.arc(mx,my,rr,-Math.PI/2,Math.PI/2,!wax);cx.ellipse(mx,my,Math.abs(k)*rr,rr,0,Math.PI/2,-Math.PI/2,(k>0)===wax);cx.fill();cx.restore()}}
 const nc=Math.round(cc/100*CLOUDS.length),ccol=e>0?mix('#ffffff','#9aa6b2',clamp((cc-50)/50,0,1)):mix('#3a4560','#c58b77',clamp(1+e/.4,0,1)*.6);
 for(let i=0;i<nc;i++){const[x,y,s]=CLOUDS[i];const px=((x*W+clk*6*s)%(W+300))-150,py=hz*(.12+y*.6),w=110*s*(W/900+.5);cx.fillStyle=rgba(ccol,.78);cx.beginPath();cx.ellipse(px,py,w,w*.22,0,0,7);cx.ellipse(px-w*.35,py+4,w*.5,w*.18,0,0,7);cx.ellipse(px+w*.3,py-w*.08,w*.45,w*.22,0,0,7);cx.fill()}
 // far coast
 const pts=FAR[B.far],hill=dark(mix(sb,'#4d6283',.5));cx.fillStyle=hill;cx.beginPath();cx.moveTo(pts[0][0]*W,hz);for(const[x,h]of pts)cx.lineTo(x*W,hz-h*H);cx.lineTo(pts[pts.length-1][0]*W,hz);cx.closePath();cx.fill();
 if(e<0&&pts.length>3){cx.fillStyle='#ffd27a';const x0=pts[0][0],x1=pts[pts.length-1][0];for(let i=0;i<34;i++){const x=(x0+i/34*(x1-x0))*W;cx.globalAlpha=clamp(-e*1.5,0,1)*(.5+.5*Math.sin(i*7.3+clk*.7));cx.fillRect(x+Math.sin(i*3)*6,hz-2-(i%3),1.6,1.6)}cx.globalAlpha=1}
 // ocean
 const deep=dark('#0b4a6e'),nearC=dark(sandy?'#2a8a98':'#1f7a90');g=cx.createLinearGradient(0,hz,0,yw);g.addColorStop(0,mix(sb,deep,.55));g.addColorStop(.35,deep);g.addColorStop(1,nearC);cx.fillStyle=g;cx.fillRect(0,hz,W,yw-hz+4);
 if(sx!==null&&sy<hz+10&&sx>0&&sx<W){cx.fillStyle=rgba(e<.25?'#ffb36b':'#fff4cf',.45*(1-cc/140));for(let i=0;i<40;i++){const p=i/40,y=hz+3+p*p*(yw-hz)*.8,w=(8+p*70)*(.5+.5*Math.sin(clk*3+i*2.1));cx.fillRect(sx-w/2+Math.sin(i*5.7)*p*30,y,w,1.5+p*2)}}
 if(mo.alt>0&&e<0){const mx=W*(.5+mo.ha/12.4*.9);cx.fillStyle=rgba('#f1ecd8',.25*mo.ill);for(let i=0;i<30;i++){const p=i/30,y=hz+3+p*p*(yw-hz)*.8,w=(6+p*40)*(.5+.5*Math.sin(clk*2+i*2.7));cx.fillRect(mx-w/2,y,w,1.2+p*1.5)}}
 if(B.kelp){cx.fillStyle=rgba(dark('#3a4a1e'),.55);for(const[x,y,s]of KELP){const py=hz+(yw-hz)*(.18+y*.25),px=x*W;cx.beginPath();cx.ellipse(px,py,(20+s*50)*(.4+(py-hz)/(yw-hz)),3+s*4,0,0,7);cx.fill()}}
 if(ws>11){cx.fillStyle=rgba('#ffffff',clamp((ws-11)/15,0,.7)*L);for(let i=0;i<60;i++){const x=((i*97.3+clk*ws*.8)%W),p=((i*.618)%1),y=hz+p*p*(yw-hz)*.7;cx.fillRect(x,y,2+p*7,1+p)}}
 if(B.x.includes('arch'))arch(W*.24,hz+(yw-hz)*.42,H*.13,dark);
 // waves
 const amp0=H*.011*clamp(eff,.6,16),per=clamp(sp,6,20),iv=per*.5,trav=iv*7,slant=clamp((sd-B.faces)/60,-1,1),pb=.5,bw=.2;
 const k0=Math.floor(clk/iv);const yAt=(p,x)=>hz+(yw-hz)*Math.pow(p,1.35)+(x/W-.5)*slant*-(1-p)*p*H*.08;S.yAt=yAt;
 const foam=mix('#5d7290','#eaf6f8',L),face=dark(sandy?'#3a9cae':'#2a8aa4'),shade=dark('#0a3c58'),step=Math.max(6,W/80);
 const line=(p,fn)=>{cx.beginPath();for(let x=-step;x<=W+step;x+=step){const y=fn(x);x>-step?cx.lineTo(x,y):cx.moveTo(x,y)}};
 for(let k=k0-7;k<=k0;k++){const p=(clk-k*iv)/trav;if(p<0||p>1)continue;const m=.6+.4*Math.max(0,Math.sin(k*.9)),s=.15+.85*Math.min(p/pb,1),a=amp0*m*s;
  cx.beginPath();for(let x=-step;x<=W+step;x+=step){const y=yAt(p,x)+Math.sin(x*.012+k)*a*.15;x>-step?cx.lineTo(x,y-a*.6):cx.moveTo(x,y-a*.6)}for(let x=W+step;x>=-step;x-=step)cx.lineTo(x,yAt(p,x)+a*.25);cx.closePath();cx.fillStyle=rgba(face,p<pb?.35+.4*p:.25);cx.fill();
  line(p,x=>yAt(p,x)+a*.25);cx.strokeStyle=rgba(shade,.5);cx.lineWidth=1+s*2;cx.stroke();
  line(p,x=>yAt(p,x)-a*.6+Math.sin(x*.012+k)*a*.15);cx.strokeStyle=rgba(foam,.18+.25*s);cx.lineWidth=1+s;cx.stroke();
  if(p>pb&&eff>=.8){const q=clamp((p-pb)/bw,0,1),fade=p>pb+bw?clamp(1-(p-pb-bw)/(1-pb-bw),0,1):1;let A,Bx,heads=[];
   if(B.peel==='R'){A=W*(1.05-q*1.2);Bx=W+step;heads=[[A,-1]]}else if(B.peel==='L'){A=-step;Bx=W*(-.05+q*1.2);heads=[[Bx,1]]}else{const c0=W*(.5+Math.sin(k*1.7)*.2),sp2=q*W*.7;A=c0-sp2;Bx=c0+sp2;heads=[[A,-1],[Bx,1]]}
   const a0=Math.max(-step,A),b0=Math.min(W+step,Bx);
   if(b0>a0){cx.beginPath();for(let x=b0;x>=a0;x-=step)cx.lineTo(x,yAt(p,x)-a*.9*(q<1?1:fade)-Math.sin(x*.05+clk*3)*2);for(let x=a0;x<=b0;x+=step)cx.lineTo(x,yAt(p,x)+a*.35*fade+4);cx.closePath();cx.fillStyle=rgba(foam,.92*fade+.05);cx.fill()}
   if(q<1)for(const[hx,dir]of heads){if(hx<0||hx>W)continue;const hy=yAt(p,hx);cx.fillStyle=foam;cx.beginPath();cx.ellipse(hx,hy-a*.55,a*.9+4,a*.55+3,.3*dir,0,7);cx.fill();cx.fillStyle=rgba(face,.9);cx.beginPath();cx.ellipse(hx+dir*(a*.9+6),hy-a*.35,a*.9+4,a*.6+2,0,0,7);cx.fill();
    if(S.daylight&&m>.75&&r.s>0)drawSurfer(hx+dir*(a*1.3+8),hy-a*.75,1,true,dir)}
   if(r.wk==='offshore'&&ws>3&&q<1){cx.strokeStyle=rgba(foam,.5);cx.lineWidth=1;for(let i=0;i<10;i++){const x=a0+i*(W/10);if(x>b0)break;const y=yAt(p,x)-a*.9;cx.beginPath();cx.moveTo(x,y);cx.lineTo(x+6,y-a*.6-4);cx.stroke()}}
  }}
 if(S.daylight){const n=[0,2,4,6,9][r.s];for(let i=0;i<n;i++){const[x,y,o]=SURF[i];const px=W*(.3+x*.6),py=yAt(pb-.06+y*.06,px)+Math.sin(clk*1.4+o)*1.5;drawSurfer(px,py,.8+y*.3,false,1)}}
 // foreground
 if(B.fg==='cliff'){
  g=cx.createLinearGradient(0,yw,0,cliff);g.addColorStop(0,dark('#9c8b6c'));g.addColorStop(1,dark('#c7a777'));cx.fillStyle=g;cx.beginPath();cx.moveTo(0,yw);for(let x=0;x<=W;x+=W/40)cx.lineTo(x,yw+Math.sin(x*.02+clk*.8)*2);cx.lineTo(W,cliff);cx.lineTo(0,cliff);cx.fill();
  cx.fillStyle=rgba(foam,.8);cx.fillRect(0,yw-1,W,2.5);
  cx.fillStyle=dark('#3b3a33');for(const[x,y,s]of ROCKS){const py=yw+(cliff-yw)*(.15+y*.75);cx.beginPath();cx.ellipse(x*W,py,(6+s*16)*Math.min(1,W/800+.3),3+s*5,0,0,7);cx.fill()}
  cx.fillStyle=dark('#b88a55');cx.beginPath();cx.moveTo(0,cliff+6);for(let x=0;x<=W;x+=W/30)cx.lineTo(x,cliff+Math.sin(x*.03)*3);cx.lineTo(W,H);cx.lineTo(0,H);cx.fill();
  cx.fillStyle=dark('#5e7f3e');cx.fillRect(0,cliff+6,W,H*.04);cx.fillStyle=dark('#cdb48c');cx.fillRect(0,cliff+6+H*.04,W,H);
  const ry=cliff+2;cx.strokeStyle=dark('#6b4a2c');cx.lineWidth=3;cx.beginPath();cx.moveTo(0,ry);cx.lineTo(W,ry);cx.moveTo(0,ry+H*.025);cx.lineTo(W,ry+H*.025);cx.stroke();cx.lineWidth=5;for(let x=10;x<W;x+=Math.max(48,W/16)){cx.beginPath();cx.moveTo(x,ry-4);cx.lineTo(x,ry+H*.05);cx.stroke()}
 }else{
  // sand beach: wet band then dry sand
  g=cx.createLinearGradient(0,yw,0,H);g.addColorStop(0,dark('#a89270'));g.addColorStop(.25,dark('#d8bf93'));g.addColorStop(1,dark(B.fg==='dunes'?'#e6d2a8':'#e2cb9f'));cx.fillStyle=g;cx.beginPath();cx.moveTo(0,yw);for(let x=0;x<=W;x+=W/40)cx.lineTo(x,yw+Math.sin(x*.015+clk*.9)*3);cx.lineTo(W,H);cx.lineTo(0,H);cx.fill();
  cx.fillStyle=rgba(foam,.85);cx.beginPath();for(let x=0;x<=W;x+=W/40)cx.lineTo(x,yw+Math.sin(x*.015+clk*.9)*3);for(let x=W;x>=0;x-=W/40)cx.lineTo(x,yw+Math.sin(x*.015+clk*.9)*3+3+Math.sin(x*.04+clk)*2);cx.fill();
  cx.fillStyle=rgba(dark('#8a7556'),.5);for(let i=0;i<40;i++){const x=(i*137.1)%W,y=yw+(H-yw)*(.3+((i*.37)%1)*.65);cx.fillRect(x,y,3,1.5)}
  if(B.fg==='dunes'){cx.fillStyle=dark('#d9c08e');cx.beginPath();cx.moveTo(0,H);for(let x=0;x<=W;x+=W/24)cx.lineTo(x,H*.9-Math.abs(Math.sin(x*.006))*H*.08);cx.lineTo(W,H);cx.fill();cx.strokeStyle=dark('#7c8f4a');cx.lineWidth=1.5;for(let i=0;i<60;i++){const x=(i*71.3)%W,y=H*.9-Math.abs(Math.sin(x*.006))*H*.08+4;cx.beginPath();cx.moveTo(x,y);cx.lineTo(x-4+(i%3)*4,y-10-(i%4)*3);cx.stroke()}}
 }
 drawExtras(dark,hz,yw,cliff);
 if(code>=51&&code<=82){cx.strokeStyle=rgba('#d8e4ee',.35);cx.lineWidth=1;cx.beginPath();for(let i=0;i<140;i++){const x=(i*53.7+clk*60)%W,y=(i*91.3+clk*500)%H;cx.moveTo(x,y);cx.lineTo(x-3,y+12)}cx.stroke()}
 if(vis<4000){const a=clamp(1-vis/4000,0,.75);g=cx.createLinearGradient(0,hz-H*.2,0,hz+H*.25);g.addColorStop(0,rgba('#cfd8de',0));g.addColorStop(.5,rgba(e>0?'#dfe6ea':'#3c4658',a));g.addColorStop(1,rgba('#cfd8de',0));cx.fillStyle=g;cx.fillRect(0,0,W,H)}

}

function drawExtras(dark,hz,yw,cliff){
 if(B.x.includes('bluffL')||B.fg==='cove')bluff(0,hz,yw,1,dark);
 if(B.x.includes('bluffR')||B.fg==='cove')bluff(W,hz,yw,-1,dark);
 if(B.x.includes('creek')){cx.fillStyle=dark('#3f8fa6');cx.beginPath();cx.moveTo(W*.18,yw+2);cx.bezierCurveTo(W*.24,yw+(H-yw)*.4,W*.08,yw+(H-yw)*.6,W*.16,H);cx.lineTo(W*.3,H);cx.bezierCurveTo(W*.2,yw+(H-yw)*.6,W*.34,yw+(H-yw)*.4,W*.26,yw+2);cx.fill()}
 if(B.x.includes('cypress')){cypress(W*.04,H,H*(W<500?.42:.55),dark('#203321'));cypress(W*.98,H,H*.38,dark('#1d2e1e'))}
 if(B.x.includes('lighthouse'))lighthouse(dark,hz,yw);
 if(B.x.includes('wharf'))wharf(dark,hz,yw,W*.0,W*.42,'#6d5236');
 if(B.x.includes('dipper'))dipper(dark,hz);
 if(B.x.includes('capitola')){wharf(dark,hz,yw,W*.02,W*.3,'#6d5236');venetian(dark,yw)}
 if(B.x.includes('stairs'))stairs(dark,cliff);
}
function drawLabels(hz,yw,cliff,yAt,pb,bg,fg){
 cx.font=`600 ${W<500?12:14}px Barlow,sans-serif`;cx.textAlign='center';
 const lab=(t,x,y)=>{const w=cx.measureText(t).width+14;x=clamp(x,w/2+4,W-w/2-4);cx.fillStyle=bg;cx.beginPath();cx.roundRect(x-w/2,y-11,w,22,11);cx.fill();cx.fillStyle=fg;cx.fillText(t,x,y+5)};
 for(const[t,xf,kind]of B.labs){if(W<520&&kind==='path')continue;const x=W*xf;const y=kind==='far'?hz-H*.09-14:kind==='break'?yAt(pb-.12,x)-6:kind==='break2'?yAt(pb+.16,x)+18:kind==='path'?cliff+6+H*.075:kind==='lh'?hz+H*.13:kind==='arch'?hz+(yw-hz)*.42-H*.16:kind==='wharf'||kind==='cwharf'?hz+(yw-hz)*.55:kind==='dip'?hz-H*.11:kind==='ven'?yw-H*.25:kind==='stairs'?cliff-H*.2:yw+(H-yw)*.5;lab(t,x,y)}
}
function look(){try{return localStorage.getItem('sc-look-'+B.id)||B.look}catch(e){return B.look}}
/* ----- poster style ----- */
const PA={day:{s1:'#8fcfdc',s2:'#f3e3bf',sun:'#fff3cf',h:'#7fa7b0',w1:'#1f7a8c',w2:'#0f4c5c',fo:'#fbf3df',cs:'#a65f32',tr:'#1d3b2f',gr:'#7f9a4c',sa:'#f0d3a0'},
 dusk:{s1:'#ef7f5a',s2:'#ffcf86',sun:'#fff0c8',h:'#b0607a',w1:'#3b5f8a',w2:'#243a5e',fo:'#ffe6c4',cs:'#7a3d26',tr:'#2a1e2c',gr:'#6b5a3a',sa:'#e0a878'},
 night:{s1:'#0f1838',s2:'#273364',sun:'#f1ecd8',h:'#1f2a52',w1:'#18305c',w2:'#0b1936',fo:'#c4cff0',cs:'#2c1f33',tr:'#090c1b',gr:'#1f2638',sa:'#3a3048'}};
function pal(e){const k=Object.keys(PA.day);if(e<0){const f=Math.pow(clamp(1+e/.6,0,1),1.6);return Object.fromEntries(k.map(x=>[x,mix(PA.night[x],PA.dusk[x],f)]))}const f=clamp(e/.4,0,1);return Object.fromEntries(k.map(x=>[x,mix(PA.dusk[x],PA.day[x],f)]))}
let GRAIN=null;function grain(){if(GRAIN)return GRAIN;const g=document.createElement('canvas');g.width=g.height=160;const x=g.getContext('2d');for(let i=0;i<2600;i++){x.fillStyle=rnd()<.5?'rgba(0,0,0,.18)':'rgba(255,255,255,.22)';x.fillRect(rnd()*160,rnd()*160,1.2,1.2)}return GRAIN=g}
function curl(bx,by,hh,dir,p,clk,ride){cx.save();cx.translate(bx,by);cx.scale(dir,1);
 cx.fillStyle=p.w1;cx.beginPath();cx.moveTo(-hh*3,hh*.2);cx.bezierCurveTo(-hh*1.6,hh*.2,-hh*.8,-hh*.2,-hh*.2,-hh);cx.bezierCurveTo(hh*.5,-hh*1.3,hh*.9,-hh*.5,hh*.45,-hh*.25);cx.bezierCurveTo(hh*.3,-hh*.7,-hh*.1,-hh*.6,-hh*.15,-hh*.2);cx.lineTo(hh*.6,hh*.6);cx.lineTo(-hh*3,hh*.6);cx.fill();
 cx.fillStyle=p.fo;cx.beginPath();cx.moveTo(-hh*.2,-hh);cx.bezierCurveTo(hh*.5,-hh*1.3,hh*.9,-hh*.5,hh*.45,-hh*.25);cx.bezierCurveTo(hh*.6,-hh*.8,hh*.2,-hh*1.05,-hh*.2,-hh);cx.fill();
 for(let i=0;i<6;i++){cx.beginPath();cx.arc(hh*.45+i*hh*.3,-hh*.2+Math.sin(i*2.3+clk*3)*hh*.07,hh*Math.max(.05,.17-i*.02),0,7);cx.fill()}
 if(ride){const sx=-hh*.9,sy=-hh*.45;cx.fillStyle=p.tr;cx.beginPath();cx.ellipse(sx,sy+hh*.12,hh*.3,hh*.05,-.3,0,7);cx.fill();cx.fillRect(sx-2,sy-hh*.33,4,hh*.42);cx.beginPath();cx.arc(sx,sy-hh*.4,Math.max(2,hh*.07),0,7);cx.fill();cx.fillRect(sx-hh*.2,sy-hh*.26,hh*.4,3)}
 cx.restore()}
function paintPoster(clk){const{e,cc,eff,sp,tv,mo,sunf,r}=S,p=pal(e),L=clamp((e+.35)/.7,.12,1);
 const sandy=B.fg!=='cliff',hz=H*.4,yw=H*(sandy?.66+clamp((tv+1)/7,0,1)*.1:.79+clamp((tv+1)/7,0,1)*.075),cliff=H*.885,by=hz+(yw-hz)*.55;
 const tone=c=>mix(mix(c,p.w2,.15),'#0b1020',(1-L)*.8);
 cx.fillStyle=p.s1;cx.fillRect(0,0,W,H);cx.fillStyle=p.s2;cx.fillRect(0,hz*.55,W,hz*.45+1);
 const day=e>-.05,west=B.far==='west'||B.far==='open',f=clamp(sunf,0,1),sx=day?(west?W*(-.25+1.05*f):W*(.08+.84*f)):W*(.5+mo.ha/12.4*.9),sy=day?hz-Math.sin(Math.PI*f)*hz*.62+H*.02:hz-Math.max(.1,mo.alt)*hz*.7,sr=H*(day?.09:.05);
 if(day||mo.alt>0){cx.save();cx.beginPath();cx.arc(sx,sy,sr,0,7);cx.clip();cx.fillStyle=p.sun;cx.fillRect(sx-sr,sy-sr,sr*2,sr*2);if(day){cx.fillStyle=p.s2;for(let i=0;i<4;i++)cx.fillRect(sx-sr,sy+sr*(.15+i*.22),sr*2,sr*.07*(i+1))}cx.restore()}
 if(e<-.2){cx.fillStyle=p.fo;for(const[x,y,s]of STARS)if(s>.5)cx.fillRect(x*W,y*hz*.5,2,2)}
 const nc=Math.round(cc/20);cx.fillStyle=mix(p.s2,'#ffffff',.45);for(let i=0;i<nc;i++){const x=((i*211+clk*8)%(W+240))-120,y=H*(.06+(i%3)*.06),w=W*.16;cx.beginPath();cx.roundRect(x,y,w,H*.04,H*.02);cx.fill();cx.beginPath();cx.roundRect(x+w*.2,y-H*.025,w*.5,H*.04,H*.02);cx.fill()}
 const pts=FAR[B.far];cx.fillStyle=p.h;cx.beginPath();cx.moveTo(pts[0][0]*W,hz);for(const[x,h]of pts)cx.lineTo(x*W,hz-h*H);cx.lineTo(pts[pts.length-1][0]*W,hz);cx.fill();
 for(let i=0;i<7;i++){const y=hz+(by-hz)*(i/6)*(.4+i*.1),ph=clk*(.6+i*.1)+i;cx.fillStyle=i%2?p.w2:p.w1;cx.beginPath();cx.moveTo(0,yw+2);for(let x=0;x<=W;x+=8)cx.lineTo(x,y+Math.sin(x*.02+ph)*(1+i*.5));cx.lineTo(W,yw+2);cx.fill()}
 cx.fillStyle=p.w2;cx.fillRect(0,by,W,yw-by+2);
 if(B.x.includes('arch'))arch(W*.24,hz+(yw-hz)*.42,H*.13,tone);
 if(eff>=.8){const per=clamp(sp,6,20)*.45,q=(clk%per)/per,hh=H*.028*clamp(eff,.8,12)+H*.02;let heads;
  if(B.peel==='R')heads=[[W*(1.1-q*1.25),1]];else if(B.peel==='L')heads=[[W*(-.1+q*1.25),-1]];else{const s2=q*W*.62;heads=[[W*.5-s2,1],[W*.5+s2,-1]]}
  cx.fillStyle=p.w1;cx.beginPath();cx.moveTo(0,by+hh*.6);for(let x=0;x<=W;x+=8)cx.lineTo(x,by+hh*.1+Math.sin(x*.01+clk)*2);cx.lineTo(W,by+hh*.6);cx.fill();
  const fx0=B.peel==='L'?0:heads[0][0],fx1=B.peel==='R'?W:B.peel==='L'?heads[0][0]:heads[1][0];cx.fillStyle=p.fo;if(fx1>fx0){cx.fillRect(fx0,by-hh*.2,fx1-fx0,hh*.45);for(let x=fx0;x<fx1;x+=hh*.35){cx.beginPath();cx.arc(x,by-hh*.2,hh*.14,0,7);cx.fill()}}
  heads.forEach(([hx,d],i)=>curl(hx,by,hh,d,p,clk,S.daylight&&r.s>0&&i===0));
 }
 cx.fillStyle=p.fo;cx.fillRect(0,yw-2,W,3);
 if(B.fg==='cliff'){cx.fillStyle=p.cs;cx.fillRect(0,yw,W,cliff-yw);cx.fillStyle=tone('#3b3a33');for(const[x,y,s]of ROCKS){cx.beginPath();cx.ellipse(x*W,yw+(cliff-yw)*(.15+y*.75),(6+s*16)*Math.min(1,W/800+.3),3+s*5,0,0,7);cx.fill()}cx.fillStyle=p.gr;cx.fillRect(0,cliff,W,H*.04);cx.fillStyle=p.sa;cx.fillRect(0,cliff+H*.04,W,H);cx.fillStyle=p.cs;cx.fillRect(0,cliff-2,W,3);for(let x=10;x<W;x+=Math.max(48,W/16))cx.fillRect(x,cliff-6,4,H*.05)}
 else{cx.fillStyle=p.sa;cx.fillRect(0,yw,W,H);cx.fillStyle=mix(p.sa,p.w1,.25);cx.fillRect(0,yw,W,H*.03);if(B.fg==='dunes'){cx.fillStyle=p.gr;cx.beginPath();cx.moveTo(0,H);for(let x=0;x<=W;x+=W/12)cx.lineTo(x,H*.9-Math.abs(Math.sin(x*.006))*H*.08);cx.lineTo(W,H);cx.fill()}}
 drawExtras(tone,hz,yw,cliff);
 const yAt=(pp,x)=>hz+(yw-hz)*Math.pow(pp,1.35);drawLabels(hz,yw,cliff,yAt,.5,rgba(p.w2,.85),p.fo);
 cx.globalAlpha=.45;cx.fillStyle=cx.createPattern(grain(),'repeat');cx.fillRect(0,0,W,H);cx.globalAlpha=1;
 const bw=Math.max(6,W*.01);cx.strokeStyle=p.fo;cx.lineWidth=bw;cx.strokeRect(bw/2,bw/2,W-bw,H-bw)}
/* ----- surf-cam finish ----- */
const NZ=document.createElement('canvas');NZ.width=160;NZ.height=90;const nzx=NZ.getContext('2d'),nzD=nzx.createImageData(160,90);
function camFX(clk){const{e,cc,sunf}=S,hz=H*.4;
 if(e>-.05){const f=clamp(sunf,0,1),west=B.far==='west'||B.far==='open',sx=west?W*(-.25+1.05*f):W*(.06+.88*f),sy=hz-Math.sin(Math.PI*f)*hz*.62;const rg=cx.createRadialGradient(sx,sy,0,sx,sy,H*.7);rg.addColorStop(0,`rgba(255,236,205,${clamp(.5-cc/200,0,.5)})`);rg.addColorStop(1,'rgba(255,236,205,0)');cx.fillStyle=rg;cx.fillRect(0,0,W,H)}
 const hg=cx.createLinearGradient(0,hz-H*.08,0,hz+H*.12);hg.addColorStop(0,'rgba(220,228,232,0)');hg.addColorStop(.5,`rgba(220,228,232,${e>0?.22:.06})`);hg.addColorStop(1,'rgba(220,228,232,0)');cx.fillStyle=hg;cx.fillRect(0,0,W,H);
 if(!reduce.matches||!nzD.done){for(let i=0;i<nzD.data.length;i+=4){const v=Math.random()*255;nzD.data[i]=nzD.data[i+1]=nzD.data[i+2]=v;nzD.data[i+3]=255}nzx.putImageData(nzD,0,0);nzD.done=1}
 cx.globalAlpha=e<0?.16:.07;cx.globalCompositeOperation='overlay';cx.drawImage(NZ,0,0,W,H);cx.globalCompositeOperation='source-over';cx.globalAlpha=1;
 const vg=cx.createRadialGradient(W/2,H/2,H*.35,W/2,H/2,W*.75);vg.addColorStop(0,'rgba(0,0,0,0)');vg.addColorStop(1,'rgba(0,0,0,.5)');cx.fillStyle=vg;cx.fillRect(0,0,W,H);
 const fs=clamp(H*.04,11,16),stat=W<600?'DRAWN':'ILLUSTRATION',tm=clock(cur).toUpperCase();cx.font=`600 ${fs}px ui-monospace,Menlo,monospace`;cx.fillStyle='#fff';cx.shadowColor='rgba(0,0,0,.85)';cx.shadowBlur=4;cx.textAlign='left';cx.fillText(`${B.name.toUpperCase()} · ${TOWN.name.toUpperCase()}`,W*.025,fs*1.8);cx.textAlign='right';cx.fillText(`${stat}  ${tm}`,W*.975,fs*1.8);
 cx.shadowBlur=0;}
/* ----- cross-section ----- */
const xs=$('xs'),xc=xs&&xs.getContext('2d');
const BED={reef:u=>u<.45?-14+u*14:u<.62?-7.7+(u-.45)*30+Math.sin(u*90)*.6:u<.88?-2.6+(u-.62)*11:.3+(u-.88)*30,
 point:u=>u<.4?-15+u*17:u<.55?-8.2+(u-.4)*38+Math.sin(u*70)*.7:u<.88?-2.5+(u-.55)*8.5:.3+(u-.88)*30,
 beach:u=>u<.55?-16+u*18:u<.66?-6.1+Math.sin((u-.55)/.11*Math.PI)*2.6:u<.92?-6.1+(u-.66)*21:-.6+(u-.92)*40};
function drawXS(clk){if(!S||!B)return;const r=xs.getBoundingClientRect();if(!r.width)return;const d=Math.min(2,devicePixelRatio||1);if(xs.width!==Math.round(r.width*d)||xs.height!==Math.round(r.height*d)){xs.width=Math.round(r.width*d);xs.height=Math.round(r.height*d)}
 const c=xc,W2=r.width,H2=r.height;c.setTransform(d,0,0,d,0,0);c.clearRect(0,0,W2,H2);const ink=getComputedStyle(document.body).color,mute=getComputedStyle($('xsp')).color;
 const dkm=(document.documentElement.dataset.theme==='dark')||(document.documentElement.dataset.theme!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches);
 const k=H2/34,ft=y=>H2*.56-y*k,X0=W2<500?40:56,X1=W2-10,fs=W2<500?11:13,bedf=BED[B.bed],shoreCliff=B.shore==='cliff';
 const elev=u=>shoreCliff&&u>.93?18:bedf(u),bx=x=>(x-X0)/(X1-X0);
 c.font=`500 ${fs}px Barlow,sans-serif`;c.fillStyle=mute;c.strokeStyle=mute;c.textAlign='right';c.lineWidth=1;
 for(const y of[-10,-5,0,5,10]){c.globalAlpha=.3;c.beginPath();c.moveTo(X0,ft(y));c.lineTo(X1,ft(y));c.stroke();c.globalAlpha=1;c.fillText(`${y>0?'+':''}${y} ft`,X0-6,ft(y)+4)}
 const tide=S.tv,Hs=S.eff,Lpx=clamp(S.sp*16,60,W2*.45),v=Lpx/S.sp;let brk=null;const surf=[];
 for(let x=X0;x<=X1;x+=2){const u=bx(x),be=elev(u),dep=tide-be;if(dep<=0){surf.push([x,null]);continue}let a=Hs/2*(1+Math.max(0,10-dep)/16);const ph=(x-X0-clk*v)/Lpx*2*Math.PI;let y=tide+a*Math.cos(ph);if(Hs>0&&dep<1.28*Hs){if(brk===null)brk=x;y=tide+Math.max(0,Math.cos(ph))*Math.min(a,dep*.45)}surf.push([x,Math.min(ft(y),ft(be))])}
 c.fillStyle=dkm?'rgba(47,143,196,.32)':'rgba(47,143,196,.22)';c.beginPath();let open=false;for(const[x,y]of surf){if(y===null){if(open){c.lineTo(x,H2);c.fill();c.beginPath();open=false}continue}if(!open){c.moveTo(x,H2);open=true}c.lineTo(x,y)}if(open){c.lineTo(X1,H2);c.fill()}
 c.strokeStyle='#2f8fc4';c.lineWidth=2.5;c.beginPath();open=false;for(const[x,y]of surf){if(y===null){open=false;continue}open?c.lineTo(x,y):c.moveTo(x,y);open=true}c.stroke();
 if(brk!==null){c.fillStyle=dkm?'rgba(255,255,255,.8)':'#fff';c.strokeStyle='#2f8fc4';c.lineWidth=.7;const span=(X1-brk)*.7;for(let i=0;i<22;i++){const x=brk+((i*23+clk*v*.5)%span),u=bx(x);if(tide-elev(u)<=.2)continue;const y=ft(tide)-2-((i*7)%4);c.beginPath();c.arc(x,y,2.5+(i%3),0,7);c.fill();c.stroke()}}
 c.fillStyle=dkm?'#5a4632':'#c9a77a';c.beginPath();c.moveTo(X0,H2);for(let x=X0;x<=X1;x+=2)c.lineTo(x,ft(elev(bx(x))));c.lineTo(X1,H2);c.fill();
 if(shoreCliff){c.fillStyle=dkm?'#3d3226':'#8a6a44';const xc0=X0+(X1-X0)*.93;c.fillRect(xc0,ft(18),X1-xc0+10,H2)}
 c.setLineDash([5,4]);c.lineWidth=1;c.strokeStyle=mute;c.beginPath();c.moveTo(X0,ft(0));c.lineTo(X1,ft(0));c.stroke();c.strokeStyle='#ff6b4a';c.beginPath();c.moveTo(X0,ft(tide));c.lineTo(X1,ft(tide));c.stroke();c.setLineDash([]);
 c.textAlign='left';c.font=`600 ${fs}px Barlow,sans-serif`;c.fillStyle='#ff6b4a';c.fillText(`Tide ${tide.toFixed(1)} ft`,X0+6,ft(tide)-6);c.fillStyle=mute;c.fillText('Lowest low tide (MLLW)',X0+6,ft(0)+fs+3);
 c.fillStyle=ink;c.fillText(`${S.r.sh.toFixed(1)} ft ${cmp(S.sd)} swell at ${Math.round(S.sp)} s → about ${range(S.r)} here`,X0+6,fs+6);
 const feat=B.bed==='beach'?['Sandbar',.6]:B.bed==='point'?['Point reef',.5]:['Reef',.55];c.fillStyle=dkm?'#e3eef3':'#3b2a18';c.textAlign='center';c.fillText(feat[0],X0+(X1-X0)*feat[1],Math.min(H2-6,ft(elev(feat[1]))+fs+6));
 c.fillText(shoreCliff?'Cliff':'Beach',X0+(X1-X0)*.96,Math.min(ft(shoreCliff?14:4),H2-6));
 if(brk!==null&&Hs>=.8){c.strokeStyle='#ff6b4a';c.fillStyle='#ff6b4a';c.beginPath();c.moveTo(brk,fs*2.6);c.lineTo(brk,ft(tide+Hs*.6));c.stroke();c.textAlign=brk>W2*.6?'right':'left';c.fillText('Waves break here',brk+(brk>W2*.6?-6:6),fs*2.6+4);
  if(S.daylight){const sx=brk-14,sy=ft(tide)-1,hs=5.5*k;c.fillStyle=ink;c.fillRect(sx-1.5,sy-hs*.8,3,hs*.72);c.beginPath();c.arc(sx,sy-hs*.88,hs*.1,0,7);c.fill();c.fillRect(sx-10,sy,20,2.5);c.textAlign='right';c.font=`500 ${fs-1}px Barlow,sans-serif`;c.fillText('5½ ft surfer',sx-12,sy-hs*.45)}}
 const wk=S.r.wk,ws=Math.round(S.ws),wy=fs*4.2,wx=X0+(X1-X0)*.25,dir=wk==='offshore'?-1:wk==='onshore'?1:0,len=clamp(ws*3.5,14,80);c.strokeStyle=ink;c.fillStyle=ink;c.lineWidth=2;
 if(dir){c.beginPath();c.moveTo(wx,wy);c.lineTo(wx+dir*len,wy);c.stroke();c.beginPath();c.moveTo(wx+dir*len,wy);c.lineTo(wx+dir*(len-7),wy-4);c.lineTo(wx+dir*(len-7),wy+4);c.fill()}
 c.textAlign='left';c.font=`600 ${fs}px Barlow,sans-serif`;c.fillText(`Wind ${ws} mph ${wk==='light'?'(light)':wk}`,wx+(dir>0?len+8:10),wy+4);
}
function bluff(x0,hz,yw,dir,dark){const w=W*.16;cx.fillStyle=dark('#a7825a');cx.beginPath();cx.moveTo(x0,hz+H*.02);cx.lineTo(x0+dir*w*.55,hz+H*.03);cx.lineTo(x0+dir*w*.8,yw-H*.03);cx.lineTo(x0+dir*w,yw+H*.03);cx.lineTo(x0+dir*w*.7,H);cx.lineTo(x0,H);cx.fill();cx.fillStyle=dark('#6f8f4e');cx.beginPath();cx.moveTo(x0,hz+H*.005);cx.lineTo(x0+dir*w*.6,hz+H*.025);cx.lineTo(x0+dir*w*.5,hz+H*.045);cx.lineTo(x0,hz+H*.04);cx.fill();cx.strokeStyle=dark('#8a6a44');cx.lineWidth=1;for(let i=1;i<6;i++){cx.beginPath();cx.moveTo(x0+dir*w*.1*i,hz+H*.06*i);cx.lineTo(x0+dir*w*(.1*i+.25),hz+H*.06*i+3);cx.stroke()}}
function cypress(x,base,h,col){cx.fillStyle=col;cx.fillRect(x-4,base-h*.55,8,h*.55);cx.save();cx.translate(x,base-h);for(const[dx,dy,w,hh]of[[0,.1,.7,.16],[-.3,.26,.6,.14],[.28,.34,.65,.15],[-.12,.48,.5,.13],[.22,.02,.4,.12],[.45,.2,.35,.1]]){for(let j=0;j<5;j++){cx.beginPath();cx.ellipse((dx+(j-2)*w*.16)*h,(dy+Math.sin(j*2.1)*.025)*h,w*h*.16,hh*h*.5,0,0,7);cx.fill()}}cx.restore();cx.strokeStyle=col;cx.lineWidth=4;cx.beginPath();cx.moveTo(x,base-h*.5);cx.lineTo(x-h*.2,base-h*.75);cx.moveTo(x,base-h*.6);cx.lineTo(x+h*.18,base-h*.68);cx.stroke()}
function arch(x,y,h,dark){cx.fillStyle=dark('#8c6e4c');cx.beginPath();cx.moveTo(x-h*.9,y+h*.15);cx.lineTo(x-h*.8,y-h*.6);cx.quadraticCurveTo(x-h*.2,y-h*1.05,x+h*.7,y-h*.7);cx.lineTo(x+h*.85,y+h*.15);cx.lineTo(x+h*.35,y+h*.15);cx.quadraticCurveTo(x,y-h*.55,x-h*.35,y+h*.15);cx.fill();cx.fillStyle=dark('#6f8f4e');cx.beginPath();cx.ellipse(x-h*.05,y-h*.86,h*.6,h*.12,0,Math.PI,0);cx.fill()}
function lighthouse(dark,hz,yw){const x=W*.1,base=hz+H*.07;cx.fillStyle=dark('#9b7b55');cx.beginPath();cx.moveTo(0,hz+H*.04);cx.lineTo(W*.22,hz+H*.06);cx.lineTo(W*.27,yw);cx.lineTo(0,yw+H*.06);cx.fill();cx.fillStyle=dark('#5e7f3e');cx.fillRect(0,hz+H*.035,W*.22,H*.03);const h=H*.13,w=H*.05;cx.fillStyle=dark('#9a4b32');cx.fillRect(x-w/2,base-h,w,h);cx.fillStyle=dark('#efe9dc');cx.fillRect(x-w*.65,base-h-H*.008,w*1.3,H*.01);cx.fillStyle=e_lamp?'#ffe08a':dark('#d9e6ea');cx.fillRect(x-w*.32,base-h-H*.04,w*.64,H*.032);cx.fillStyle=dark('#2b2b2b');cx.beginPath();cx.moveTo(x-w*.45,base-h-H*.04);cx.lineTo(x,base-h-H*.065);cx.lineTo(x+w*.45,base-h-H*.04);cx.fill();cx.fillStyle=dark('#c9b9a0');cx.fillRect(x+w*.5,base-H*.04,w*1.4,H*.04);if(e_lamp){const rg=cx.createRadialGradient(x,base-h-H*.024,0,x,base-h-H*.024,60);rg.addColorStop(0,'rgba(255,224,138,.6)');rg.addColorStop(1,'rgba(255,224,138,0)');cx.fillStyle=rg;cx.fillRect(x-60,base-h-84,120,120)}}
let e_lamp=false;
function wharf(dark,hz,yw,x0,x1,col){const y0=yw+H*.06,y1=hz+H*.035,deck=dark(col);cx.strokeStyle=dark('#3e2c1c');cx.lineWidth=1;for(let i=0;i<=24;i++){const f=i/24,x=x0+(x1-x0)*Math.pow(f,.7),y=y0+(y1-y0)*Math.pow(f,.7),hgt=(1-f)*H*.05+3;cx.beginPath();cx.moveTo(x,y);cx.lineTo(x,y+hgt);cx.stroke()}cx.fillStyle=deck;cx.beginPath();cx.moveTo(x0-W*.03,y0);cx.lineTo(x1,y1);cx.lineTo(x1+W*.01,y1+2);cx.lineTo(x0+W*.07,y0+H*.015);cx.fill();for(let i=0;i<5;i++){const f=.3+i*.14,x=x0+(x1-x0)*Math.pow(f,.7),y=y0+(y1-y0)*Math.pow(f,.7),s=(1-f)*H*.05+4;cx.fillStyle=dark(['#c9d6d9','#e8dcc4','#b9c9c4','#e3d3b3','#cfd9de'][i]);cx.fillRect(x-s*.6,y-s,s*1.3,s);if(e_lamp){cx.fillStyle='#ffd27a';cx.fillRect(x-s*.3,y-s*.6,s*.25,s*.25)}}}
function dipper(dark,hz){const x0=W*.0,x1=W*.13,base=hz+H*.03,h=H*.08;cx.strokeStyle=dark('#e9e2d0');cx.lineWidth=1.2;cx.beginPath();for(let x=x0;x<=x1;x+=2){const y=base-h*(.5+.5*Math.sin((x-x0)/(x1-x0)*Math.PI*2.4))*.9;x===x0?cx.moveTo(x,y):cx.lineTo(x,y)}cx.stroke();for(let x=x0;x<=x1;x+=6){const y=base-h*(.5+.5*Math.sin((x-x0)/(x1-x0)*Math.PI*2.4))*.9;cx.beginPath();cx.moveTo(x,y);cx.lineTo(x,base);cx.stroke()}cx.fillStyle=dark('#d9c9a8');cx.fillRect(x0,base,x1-x0+W*.05,H*.012)}
function venetian(dark,yw){const cols=['#e5734f','#f2c14e','#7fb3a5','#d9667b','#f0a35e','#8fb6d9','#e8d36b'];const x0=W*.7,base=yw+H*.02;for(let i=0;i<7;i++){const w=W*.045,h=H*(.1+((i*37)%5)*.02),x=x0+i*w*.95,y=base-h-i*H*.004;cx.fillStyle=dark(cols[i]);cx.fillRect(x,y,w,h);cx.fillStyle=dark('#8a3b2a');cx.beginPath();cx.moveTo(x-2,y);cx.lineTo(x+w/2,y-H*.025);cx.lineTo(x+w+2,y);cx.fill();cx.fillStyle=e_lamp?'#ffd27a':dark('#2c3e50');for(let r=0;r<3;r++)for(let c=0;c<2;c++)cx.fillRect(x+w*.2+c*w*.4,y+h*.15+r*h*.27,w*.18,h*.14)}}
function stairs(dark,cliff){const x=W*.86;cx.strokeStyle=dark('#6b4a2c');cx.lineWidth=3;cx.beginPath();let y=cliff,dx=1;cx.moveTo(x,y);for(let i=0;i<4;i++){const nx=x+dx*W*.05;y-=H*.035;cx.lineTo(nx,y);dx=-dx;cx.lineTo(nx,y)}cx.stroke()}
function drawSurfer(x,y,s,ride,dir){const L=clamp((S.e+.35)/.7,.12,1),body=mix('#050a16','#1a1a1a',L),board=mix('#050a16','#f4efe4',L);cx.save();cx.translate(x,y);cx.scale(s*H/500*(dir<0?1:-1),s*H/500);cx.fillStyle=board;cx.beginPath();cx.ellipse(0,4,13,2.2,ride?-.2:0,0,7);cx.fill();cx.fillStyle=body;if(ride){cx.fillRect(-2,-12,4,13);cx.beginPath();cx.arc(0,-15,3,0,7);cx.fill();cx.fillRect(-9,-9,18,2.5)}else{cx.fillRect(-2,-6,4,9);cx.beginPath();cx.arc(0,-9,2.8,0,7);cx.fill()}cx.restore()}

const LONG='north,north-northeast,northeast,east-northeast,east,east-southeast,southeast,south-southeast,south,south-southwest,southwest,west-southwest,west,west-northwest,northwest,north-northwest'.split(',');
const from=d=>LONG[C16.indexOf(cmp(d))],minus=x=>String(x).replace('-','\u2212');
// Swell compass: how much swell this break picks up from each direction, with the current swell and wind
function drawRose(r){const R=130,at=(az,q)=>{const a=az*Math.PI/180;return[(200+q*Math.sin(a)).toFixed(1),(200-q*Math.cos(a)).toFixed(1)]};
 const wedge=(lo,hi,q)=>{const[x0,y0]=at(lo,q),[x1,y1]=at(hi,q);return`M200 200L${x0} ${y0}A${q} ${q} 0 ${hi-lo>180?1:0} 1 ${x1} ${y1}Z`},arc=(lo,hi,q)=>{const[x0,y0]=at(lo,q),[x1,y1]=at(hi,q);return`M${x0} ${y0}A${q} ${q} 0 0 1 ${x1} ${y1}`};
 const arrowIn=(az,q0,q1,w,cls)=>{const[x0,y0]=at(az,q0),[x1,y1]=at(az,q1+w*1.6),[tx,ty]=at(az,q1),a=az*Math.PI/180,h=w*1.5,ox=h*Math.cos(a),oy=h*Math.sin(a);return`<g class="${cls}"><path d="M${x0} ${y0}L${x1} ${y1}" stroke-width="${w}"/><path class="hd" d="M${tx} ${ty}L${+x1+ox} ${+y1+oy}L${x1-ox} ${y1-oy}Z"/></g>`};
 let o=`<circle cx="200" cy="200" r="${R}" class="sea"/><path class="land" d="${wedge(B.faces+90,B.faces+270,R)}"/>`;
 for(const q of[.25,.5,.75,1])o+=`<circle cx="200" cy="200" r="${20+q*(R-26)}" class="ring"/>`;
 for(const[lo,hi,f]of B.win)o+=`<path class="petal" d="${wedge(lo,hi,20+f*(R-26))}"/>`;
 o+=`<circle cx="200" cy="200" r="${R}" class="rim"/><path class="off" d="${arc(B.off-50,B.off+50,R+5)}"/>`;
 for(const[l,az]of[['N',0],['E',90],['S',180],['W',270]]){const[x,y]=at(az,R+23);o+=`<text x="${x}" y="${+y+6}">${l}</text>`}
 if(r.h2>0&&r.d2!=null)o+=arrowIn(r.d2,R-4,52,3,'sw two');
 o+=arrowIn(r.sd,R-4,16,clamp(3+r.sh*.8,4,14),'sw')+arrowIn(r.wd,196,R+36,clamp(3+r.ws*.2,3,8),'wi');
 $('rose').innerHTML=o;$('rose').setAttribute('aria-label',`Compass for ${B.name}. Swell from the ${from(r.sd)}, wind from the ${from(r.wd)}, ${r.wk}.`)}
// Tide staff: a harbor tide board from -2 to 7 ft, with the usual best range and the level now
function drawStaff(r){const y=f=>300-f*40+10,v=clamp(r.tv.v,-2,7),x=62;let o=`<rect x="0" y="${y(v)}" width="170" height="${400-y(v)}" class="water"/>`;
 for(let f=-2;f<7;f++){o+=`<rect x="${x}" y="${y(f+1)}" width="30" height="40" class="${f%2?'b1':'b2'}"/>`;for(let k=1;k<4;k++)o+=`<path class="tick ${f%2?'':'inv'}" d="M${x} ${y(f)-k*10}h${k===2?16:9}"/>`}
 for(let f=-1;f<7;f++)o+=`<text x="${x-20}" y="${y(f)+6}" text-anchor="end">${minus(f)}</text>`;
 o+=`<path class="best" d="M${x-7} ${y(B.tl[1])}V${y(B.tl[0])}"/><path class="lvl" d="M${x-2} ${y(v)}h44"/><text class="now" x="${x+48}" y="${clamp(y(v)+7,20,372)}">${minus(r.tv.v.toFixed(1))}</text><text class="un" x="${x+48}" y="${clamp(y(v)+25,38,390)}">ft ${r.tv.rising?'rising':'falling'}</text>`;
 $('staff').innerHTML=o;$('staff').setAttribute('aria-label',`Tide ${r.tv.v.toFixed(1)} ft and ${r.tv.rising?'rising':'falling'}. Usual best range ${B.tl[0]} to ${B.tl[1]} ft.`)}
function beachStats(){const b=B,t=cur,r=rate(b,t),sn=sun(t),mo=moon(t),w=b.w,tv=r.tv,pct=f=>Math.round(f*100),row=([k,v,s,c])=>`<div${c?` class="${c}"`:''}><dt>${k}</dt><dd><b>${v}</b> ${s}</dd></div>`;
 const reach=r.f1>=.85?`${b.name} is wide open to it`:r.f1>=.6?`${b.name} gets most of it`:r.f1>=.35?`${b.name} gets part of it`:`most of it misses ${b.name}`;
 const wind={offshore:'offshore, which holds the waves up',onshore:'onshore, which roughs the waves up','cross-shore':'across the waves',light:'too light to matter much'}[r.wk];
 const lim=`${b.tl[0]} to ${b.tl[1]} ft`,where=r.tideOk?'inside':tv.v>b.tl[1]?'above':'below';
 $('forces').innerHTML=[
  ['Swell',`${r.sh.toFixed(1)} ft at ${r.sp.toFixed(0)} seconds`,`from the ${from(r.sd)}. ${esc(reach[0].toUpperCase()+reach.slice(1))}: about ${pct(r.f1)}% arrives.`,'f1'],
  ['Wind',`${Math.round(r.ws)} mph`,`from the ${from(r.wd)}, gusting to ${Math.round(V(w.wg,t))}. It's ${wind}.`,'f2'],
  ['Tide',`${minus(tv.v.toFixed(1))} ft, ${tv.rising?'rising':'falling'}`,`and ${where} the usual best range of ${minus(lim)}. ${tideTxt(tv,t)}`,'f3']].map(row).join('');
 const o=D.obs.buoy||D.obs.gauge,at=D.obs.buoy?`<a href="https://www.ndbc.noaa.gov/station_page.php?station=${TOWN.buoy.id}">buoy ${TOWN.buoy.id}</a>, about ${Math.round(Math.hypot((b.lat-TOWN.buoy.lat)*69,(b.lon-TOWN.buoy.lon)*69*Math.cos(b.lat*Math.PI/180)))} miles away`:`the ${esc(TOWN.gauge.name)}`;
 $('also').innerHTML=[
  ['Second swell',r.h2>0?`${r.h2.toFixed(1)} ft at ${r.p2} seconds`:'None',r.h2>0?`from the ${from(r.d2)}. About ${pct(r.f2)}% arrives.`:'in the forecast for this hour.'],
  ['Water',o?`${o.f.toFixed(0)}°F`:'No reading',o?`at ${at}, measured ${esc(dayhr(ix(o.t)))}. It can differ at the beach.`:'is available right now.'],
  ['Daylight',`${esc(clock(sn.r))} to ${esc(clock(sn.s))}`,t>=sn.r&&t<=sn.s?`${(sn.s-t).toFixed(1)} hours of light left.`:t<sn.r?`Sunrise in ${(sn.r-t).toFixed(1)} hours.`:'The sun has set.'],
  ['Air and sky',`${Math.round(V(w.at,t))}°F`,`and ${esc((WX[NR(w.code,t)]||'Mixed').toLowerCase())}, ${Math.round(V(w.cc,t))}% cloud. ${mo.name}.`]].map(row).join('');
 drawRose(r);drawStaff(r);
 $('pill').innerHTML=`<span class="tm">${live?'Right now':esc(dfmt(t,{weekday:'long',hour:'numeric'}))}</span><b>${esc(range(r))}</b><span class="rt" style="background:${r.col}">${esc(r.label)}</span>`;
 $('stamp').textContent=`${dayhr(t)} ${TOWN.tzName}`;
 const sn2=sun(t);S={e:sn2.e,sunf:sn2.f,cc:V(w.cc,t),code:NR(w.code,t),vis:V(w.vis,t),eff:r.eff,sp:r.sp,sd:r.sd,ws:r.ws,tv:tv.v,mo,r,daylight:sn2.e>.05};e_lamp=sn2.e<0;
}

/* ---------- timeline ---------- */
const svgT=$('tl');const cache={};
function series(){const k=view==='map'?'best':B.id;if(!cache[k]){const a=[];for(let i=0;i<N;i++)a.push(view==='map'?Math.max(...BEACHES.map(b=>rate(b,i).eff)):rate(B,i).eff);cache[k]=a}return cache[k]}
function drawTL(){const w=svgT.clientWidth,h=200;if(!w)return;svgT.setAttribute('viewBox',`0 0 ${w} ${h}`);const X=t=>8+t/(N-1)*(w-16);const css=getComputedStyle(document.body),line=css.getPropertyValue('--line'),mute=css.getPropertyValue('--mute');let o='';
 for(let d=0;d<D.days.length;d++){const r=ix(D.rise[d]),s=ix(D.set[d]),pr=d?ix(D.set[d-1]):0;o+=`<rect x="${X(pr)}" y="0" width="${Math.max(0,X(r)-X(pr))}" height="${h-22}" fill="${line}" opacity=".55"/>`;if(d===D.days.length-1)o+=`<rect x="${X(s)}" y="0" width="${Math.max(0,X(N-1)-X(s))}" height="${h-22}" fill="${line}" opacity=".55"/>`;if(d*24+12<N-1)o+=`<text x="${X(d*24+12)}" y="${h-6}" text-anchor="middle" font-size="12" fill="${mute}">${esc(dfmt(d*24,w<600?{day:'numeric'}:{weekday:'short',day:'numeric'}))}</text>`}
 const sr=series(),mx=Math.max(3,...sr),bw=Math.max(1,(w-16)/N-1);o+=`<text x="10" y="98" font-size="11" fill="${mute}">up to ${mx.toFixed(0)} ft</text>`;
 for(let i=0;i<N;i++){const bh=sr[i]/mx*62;o+=`<rect x="${X(i)-bw/2}" y="${170-bh}" width="${bw}" height="${bh}" fill="#2f8fc4" rx="1"/>`}
 const st=view==='map'?TOWN.mainTide:B.tide;let path='';for(let t=0;t<=N-1;t+=.5){const y=88-(tide(st,t).v+1.5)/8*76;path+=(t?'L':'M')+X(t).toFixed(1)+' '+y.toFixed(1)}
 o+=`<path d="${path}" fill="none" stroke="#ff6b4a" stroke-width="2.5"/>`;
 for(const e of TIDES[st]){if(e.t<0||e.t>N-1)continue;o+=`<circle cx="${X(e.t)}" cy="${88-(e.v+1.5)/8*76}" r="3" fill="#ff6b4a"/>`}
 const nw=nowIdx();if(nw>=0&&nw<=N-1)o+=`<line x1="${X(nw)}" x2="${X(nw)}" y1="0" y2="${h-22}" stroke="#ff6b4a" stroke-dasharray="3 3"/><text x="${X(nw)+4}" y="12" font-size="11" fill="#ff6b4a">now</text>`;
 o+=`<line x1="${X(cur)}" x2="${X(cur)}" y1="0" y2="${h-22}" stroke="currentColor" stroke-width="2"/>`;svgT.innerHTML=o;svgT.style.color=css.getPropertyValue('--ink')}
const roTL=new ResizeObserver(drawTL);roTL.observe(svgT);

/* ---------- state ---------- */
let live=true,cur=0,playing=null;const when=()=>live?'Right now: ':dfmt(cur,{weekday:'long',hour:'numeric'})+': ';
function render(){if(view==='map'){drawMap();mapStats()}else{beachStats();syncLook();if(reduce.matches){paint(0);drawXS(0)}}drawTL();$('rng').value=Math.round(cur);$('now').classList.toggle('on',live);$('when').textContent=dayhr(cur);
 $('tlh').textContent=view==='map'?'The days ahead: surf and tide':`The days ahead at ${B.name}`;$('kb').textContent=view==='map'?'Best estimated surf, any break (ft)':'Estimated surf here (ft)';
 const nw=nowIdx(),oor=$('oor');if(live&&(nw>N-1||nw<0)){oor.style.display='block';oor.textContent=`The loaded forecast covers ${dfmt(0,{month:'short',day:'numeric'})} to ${dfmt(N-1,{month:'short',day:'numeric'})}; it is now outside that range, so the ${nw<0?'first':'last'} hour is shown. Reload the page.`}else oor.style.display='none';tell()}
function tell(){const one=b=>{const r=rate(b,cur),w=b.w;return{range:range(r),label:r.label,col:r.col,eff:r.eff,sp:r.sp,sd:r.sd,sh:r.sh,ws:r.ws,wd:r.wd,wk:r.wk,cc:V(w.cc,cur),tv:r.tv.v}},L=B?[B]:BEACHES,breaks={};
 for(const b of L)breaks[b.id]=one(b);window.SURF={ms:T0+cur*36e5-D.off*36e5,breaks,here:B?breaks[B.id]:null,live,cur,first:D.first,n:N,when:live?'Right now':dfmt(cur,{weekday:'long',hour:'numeric'}),swellFrom:B?from(breaks[B.id].sd):'',windFrom:B?from(breaks[B.id].wd):''};dispatchEvent(new Event('surf'))}
function set(t,isLive){live=!!isLive;cur=clamp(t,D.first,N-1);render()}
function sponsors(){const here=view==='map'?'map':B.id,L=SPONSORS.filter(s=>[].concat(s.where).includes(here)&&/^https?:\/\//.test(s.url));$('spons').hidden=!L.length;$('spons').querySelector('.wrap').innerHTML=L.map(s=>`<a class="spon" href="${esc(s.url)}" target="_blank" rel="sponsored noopener"><small>Sponsored</small><b>${esc(s.name)}</b><span>${esc(s.text)}</span></a>`).join('')}
function stopPlay(){if(playing){clearInterval(playing);playing=null;$('play').textContent='Play';$('play').classList.remove('on')}}
$('now').addEventListener('click',()=>{stopPlay();set(nowIdx(),true)});
$('bk').addEventListener('click',()=>{stopPlay();set(Math.round(cur)-1)});
$('fw').addEventListener('click',()=>{stopPlay();set(Math.round(cur)+1)});
$('rng').addEventListener('input',e=>{stopPlay();set(+e.target.value)});
$('play').addEventListener('click',()=>{if(playing)return stopPlay();$('play').textContent='Pause';$('play').classList.add('on');if(cur>=N-1)cur=D.first;playing=setInterval(()=>{if(cur>=N-1)return stopPlay();set(Math.round(cur)+1)},500)});
svgT.addEventListener('click',e=>{const r=svgT.getBoundingClientRect();stopPlay();set(Math.round((e.clientX-r.left-8)/(r.width-16)*(N-1)))});
addEventListener('keydown',e=>{if(e.target.tagName==='INPUT')return;if(e.key==='ArrowLeft'){stopPlay();set(Math.round(cur)-1)}if(e.key==='ArrowRight'){stopPlay();set(Math.round(cur)+1)}});
setInterval(()=>{if(live)set(nowIdx(),true)},30000);
setInterval(()=>{if(Date.now()-loadedAt>FRESH+6e4)$('fresh').hidden=false},30000);
$('fresh').querySelector('button').addEventListener('click',()=>location.reload());
const noaa=s=>`<a href="https://tidesandcurrents.noaa.gov/stationhome.html?id=${s.id}">${s.id} ${esc(s.name)}</a>`;
$('src').innerHTML=`Forecast loaded ${esc(dayhr(ix(D.fetchedAt)))} ${TOWN.tzName}. Swell, wind, air temperature and cloud: <a href="${TOWN.officeUrl}">National Weather Service</a> forecast grid.${D.borrowed.length?` No separate forecast was available for ${esc(D.borrowed.map(i=>BEACHES[i].name).join(', '))}, so the nearest break's is shown.`:''} Tides: NOAA ${(B?[B.tide]:Object.keys(TOWN.tides)).map(k=>noaa(TOWN.tides[k])).join(' and ')}.${D.tideSwap.map(k=>` Tides for ${esc(TOWN.tides[k].name)} were unavailable, so ${esc(TOWN.tides[TOWN.mainTide].name)}'s are shown.`).join('')} Water temperature: NOAA buoy ${TOWN.buoy.id} and the ${esc(TOWN.gauge.name)}.${B?'':' Coastline and landmarks: © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>.'} Live cam: <a href="${TOWN.cam[1]}">${esc(TOWN.cam[0])}</a>.`;
if(CONTACT){$('adv').hidden=false;$('adv').querySelector('a').href=`mailto:${CONTACT}?subject=${encodeURIComponent(`Advertising on the ${TOWN.name} surf map`)}`}
if(ADS.client&&ADS.slot){const box=$('ad');box.hidden=false;box.querySelector('.wrap').insertAdjacentHTML('beforeend',`<ins class="adsbygoogle" style="display:block" data-ad-client="${esc(ADS.client)}" data-ad-slot="${esc(ADS.slot)}" data-ad-format="auto" data-full-width-responsive="true"></ins>`);const s=document.createElement('script');s.async=true;s.crossOrigin='anonymous';s.src='https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client='+encodeURIComponent(ADS.client);document.head.append(s);(window.adsbygoogle=window.adsbygoogle||[]).push({})}
function syncLook(){if(!B)return;const l=look();document.querySelectorAll('.stog button').forEach(b=>b.classList.toggle('on',b.dataset.look===l));$('cv').setAttribute('aria-label',`${l==='cam'?'Surf-cam style':'Poster style'} view of ${B.name}`)}
document.querySelectorAll('.stog button').forEach(btn=>btn.addEventListener('click',()=>{try{localStorage.setItem('sc-look-'+B.id,btn.dataset.look)}catch(e){B.look=btn.dataset.look}syncLook();paint(performance.now()/1000)}));
function loop(){if(view==='beach'){const n=performance.now()/1000;paint(n);drawXS(n)}if(!reduce.matches)requestAnimationFrame(loop)}
$('rng').max=N-1;cur=clamp(nowIdx(),D.first,N-1);render();sponsors();if(B)requestAnimationFrame(sizeCv);
document.fonts&&document.fonts.ready.then(()=>{if(view==='map')drawMap();else paint(performance.now()/1000)});
loop();
})();

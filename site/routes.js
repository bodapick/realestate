const tripAt=s=>String(Math.floor(s/3600)%24).padStart(2,'0')+':'+String(Math.floor(s%3600/60)).padStart(2,'0')+(s>=86400?' +1일':'');
const tripMin=s=>s<=0?'0분':s<60?'1분 미만':Math.round(s/60)+'분';
const tripDuration=s=>Math.floor(s/60)+'분'+(s%60?' '+(s%60)+'초':'');
function clockSecs(){const t=trip.clock.split(':').map(Number);return t[0]*3600+t[1]*60}
function readRuns(bytes,id,fn){
 const [,,ids,n,,offset]=network.routes[id],rd=decoder(bytes,offset);
 for(let i=0;i<n;i++){
   let prev=rd.u();
   for(let j=0;j<ids.length;j++){
     const arr=prev+rd.u(),x=rd.u();
     prev=arr+Math.floor(x/4);
     fn(j,ids[j],arr,prev,x%4)
   }
 }
}
const clockBuffer=k=>tileGet('departures',k,network.parts[k],clocks);
async function clocksFor(ids,active=()=>true){
 const keys=[...new Set(ids.map(k=>network.routes[k][4]))],out=new Map();
 async function load(){
    while(keys.length&&active()){
       const k=keys.shift();
       out.set(k,await clockBuffer(k))
    }
 }
 await Promise.all(Array.from({length:Math.min(3,keys.length)},load));
 return out
}
function accessStops(p,g,max){
 const nearest=closeStops(p,max);
 const found=[];
 for(const stop of nearest){
   const walk=g?.route(stop.pos,stop.rail);
   if(walk&&walk.m<=max)found.push({...stop,walk})
 }
 return found.sort((a,b)=>a.walk.time-b.walk.time)
}
async function planRoute(p,end,depart,active){
 const [a,b]=await Promise.all([graphAt(p),graphAt(end)]);
 if(!active())return;
 const starts=accessStops(p,a,1300),ends=accessStops(end,b,1300);
 const initial=a?.route(end,isComplex(end));
 let best=initial?{to:depart+initial.time,walk:initial,legs:[]}:null;
 let labels=new Map(starts.map(s=>[s.id,{time:depart+s.walk.time+120,walk:s.walk,legs:[]}]));
 const visited=new Map();
 if(!ends.length||!starts.length)return best;
 for(let round=0;round<3&&labels.size;round++){
   const lines=new Set();
   for(const k of labels.keys())for(const id of network.lines[k]||[]){
      lines.add(id)
   }
   const buffers=await clocksFor([...lines],active);
   if(!active())return;
   const arrival=new Map();
   for(const line of lines){
     const route=network.routes[line];
     let from=null;
     readRuns(buffers.get(route[4]),line,(i,id,arr,dep,f)=>{
        if(i===0)from=null;
        if(from&&!(f&2)&&arr<(visited.get(id)??Infinity)&&arr<(best?.to??depart+14400)){
           const entry={time:arr,walk:from.prev.walk,legs:[...from.prev.legs,{line,i:from.i,j:i,board:from.dep,arr,transfer:from.prev.transfer}]};
           arrival.set(id,entry);visited.set(id,arr)
        }
        const prev=labels.get(id);
        if(!from&&!(f&1)&&prev&&prev.time<=dep&&dep-prev.time<=7200)from={prev,dep,i}
     })
   }
   for(const s of ends){
     const found=arrival.get(s.id);
     if(!found)continue;
     const to=found.time+s.walk.time+90;
     if(to<(best?.to??Infinity))best={...found,to,egress:s.walk}
   }
   if(round===2)break;
   const next=new Map();
   for(const [id,v] of arrival){
      if(v.time+90>=(best?.to??depart+14400))continue;
      const at=network.stops[id];
      for(const nearby of closeStops(at.pos,210)){
         const interchange=240;
         const transfer=interchange+Math.ceil(nearby.d*1.3/1.2);
         const time=v.time+transfer;
         if(time>=(next.get(nearby.id)?.time??Infinity)||time>=(best?.to??Infinity))continue;
         if(nearby.id!==id&&time>=(visited.get(nearby.id)??Infinity)+interchange)continue;
         next.set(nearby.id,{...v,time,transfer})
      }
   }
   labels=next;
   await new Promise(r=>setTimeout(r,0))
 }
 return best
}
function liveDirections(dest){
 const target=(n,p)=>encodeURIComponent(n.replace(/[,/]/g,' '))+','+p.map(v=>v.toFixed(6)).join(',');
 const src=target(reach.p.name||'출발',reach.p.pos),end=target(dest.n||'도착',dest.pos);
 return '<div class="liveLinks">'+[['traffic','지금 대중교통'],['car','도로 교통'],['walk','도보']].map(([type,label])=>'<a href="https://map.kakao.com/link/by/'+type+'/'+src+'/'+end+'" target="_blank" rel="noopener noreferrer" aria-label="카카오맵 '+label+' 길찾기 새 창">'+label+' ↗</a>').join('')+'</div>'
}
function liveBoard(s){
 if(!s)return '';
 const metro=s.rail&&stopLines(s).some(([,n])=>/^서울[1-8]호선/.test(n));
 if(!metro)return '';
 return '<a class="tOpen" rel="noopener noreferrer" target="_blank" href="https://smss.seoulmetro.co.kr/traininfo/traininfoUserView.do">서울교통공사 실시간 열차 위치 ↗</a>'
}
function serviceDate(line){
 const source=network?.seoulDates?.[line[0].split(' ')[0]]===line[6]?'서울교통공사':'국가철도공단';
 return source+' '+line[6].replaceAll('-','.')
}
function directionLink(q,n,label='카카오맵에서 목적지 열기'){
 const name=encodeURIComponent(n);
 return '<a class="tOpen" href="https://map.kakao.com/link/to/'+name+','+q.join(',')+'" target="_blank" rel="noopener noreferrer">'+esc(label)+' ↗</a>'
}
function stopLines(s,limit=6){
 const lines=[...network.lines[s.id]||[]],seen=new Set();
 return lines.map(i=>[i,network.routes[i][0]]).filter(([i,n])=>{if(seen.has(n))return false;seen.add(n);return true}).slice(0,limit)
}
function moveTab(){
 if(!reach.active||reach.tab!=='travel')return;
 renderScope()
}
async function transitLoad(){
 const p=reach.p;
 if(!p||trip.at===p&&trip.stops)return;
 const seq=++trip.version;
 Object.assign(trip,{at:p,stops:null,activeStop:null,route:null,walk:null,error:null,pending:false,departures:null});
 moveTab();
 try{
   const [net,g]=await Promise.all([loadNet(),graphAt(p.pos)]);
   if(trip.at!==p)return;
   trip.stops=closeStops(p.pos,1300).map(s=>({...s,walk:g?.route(s.pos,s.rail)})).sort((a,b)=>(a.walk?.time??5000+a.d)-(b.walk?.time??5000+b.d));
   if(trip.version!==seq){moveTab();return}
   trip.activeStop=trip.stops.find(s=>s.walk?.m<=1300)||trip.stops.find(s=>s.walk)||trip.stops[0];
   if(trip.target)runTrip();
   else if(trip.activeStop)stopInfo(trip.activeStop);
   moveTab()
 }catch(e){if(trip.version===seq){trip.error='교통 지도를 읽지 못했습니다.';moveTab()}}
}
async function stopInfo(s){
 trip.activeStop=s;trip.error=null;trip.route=null;trip.walk=null;trip.target=null;trip.departures=null;
 const seq=++trip.version;trip.pending=false;moveTab();
 const ids=[...network.lines[s.id]],after=clockSecs(),list=[];
 try{
   const data=await clocksFor(ids,()=>seq===trip.version);
   if(seq!==trip.version)return;
   for(const id of ids){
      let earliest=null;
      readRuns(data.get(network.routes[id][4]),id,(i,k,a,d,f)=>{
       if(k===s.id&&i<network.routes[id][2].length-1&&!(f&1)&&d>=after+(s.walk?.time||0)+120&&(!earliest||d<earliest.d))earliest={i,d}
      });
      if(earliest)list.push({id,...earliest})
   }
   if(seq===trip.version){trip.departures=list.sort((a,b)=>a.d-b.d);moveTab()}
 }catch{if(seq===trip.version){trip.departures=[];moveTab()}}
}
async function runTrip(){
 if(!trip.target)return;
 const seq=++trip.version;
 const start=reach.p.pos,end=trip.target.pos,dep=clockSecs();
 Object.assign(trip,{depart:dep,pending:true,route:null,error:null,activeStop:null,walk:null});
 moveTab();
 try{
   await loadNet();
   const result=await planRoute(start,end,dep,()=>seq===trip.version);
   if(seq!==trip.version)return;
   trip.route=result||null;
   const key=reach.p.homeKey||(coordMeters(start,here())<.1?chosen[2]:null);
   if(key&&commute&&coordMeters(end,commute.dest.pos)<5)cacheJourney(commute,key,result,dep);
   if(!result)trip.error='이 시간과 교통수단으로 확인된 경로가 없습니다. 아래 ‘지금 대중교통’에서 다른 노선도 확인하세요.'
 }catch{if(seq===trip.version)trip.error='경로 자료를 가져오지 못했습니다.'}
 if(seq===trip.version){
    trip.pending=false;moveTab();
    if(reach.active&&reach.tab==='travel'&&trip.route)map.fitBounds([start,end],{maxZoom:16,padding:[36,36],animate:false})
 }
}
function displayWalk(w){
 return w?'도보 약 '+tripMin(w.time)+' · '+distanceLabel(w.m)+(w.link>=30?' (연결 '+w.link+'m)':''):'도보 경로 미확인'
}
function itinerary(r){
 const label=(n,value)=>'<div class="tLeg"><span>'+n+'</span><b>'+value+'</b></div>';
 if(!r)return '';
 let body=label('출발 '+tripAt(trip.depart),displayWalk(r.walk));
 for(const leg of r.legs){
    const [n,,ids]=network.routes[leg.line],from=network.stops[ids[leg.i]].n,to=network.stops[ids[leg.j]].n;
    if(leg.transfer)body+=label('환승 이동·여유',tripMin(leg.transfer));
    body+=label(tripAt(leg.board)+' – '+tripAt(leg.arr),esc(n)+' · '+(leg.j-leg.i)+'구간')+'<p>'+esc(from)+' → '+esc(to)+'<br><small>'+serviceDate(network.routes[leg.line])+'</small></p>'
 }
 if(r.egress)body+=label('도착지까지',displayWalk(r.egress));
 const walkMins=r.walk.time+(r.egress?.time||0),drive=r.legs.reduce((s,x)=>s+x.arr-x.board,0),gapTime=r.to-trip.depart-walkMins-drive;
 return '<div class="tCard"><small>'+tripAt(trip.depart)+' 출발 · '+tripAt(Math.ceil(r.to/60)*60)+' 도착 추정</small><h3>약 '+tripMin(r.to-trip.depart)+' <em>'+(r.legs.length?'환승 '+(r.legs.length-1)+'회':'도보')+'</em></h3>'+(r.legs.length?'<p>양끝 도보 '+tripDuration(walkMins)+' · 승차 '+tripDuration(drive)+'<br>대기·환승 등 '+tripDuration(gapTime)+'</p>':'')+body+'</div>'
}
function stopCard(s){
 if(!s)return trip.stops&&!trip.stops.length&&!trip.error?'<p class="rSmall">반경 1.3km에 운행표가 확인된 철도역이 없습니다. 버스 실시간 도착을 열거나 도착지를 정해 카카오맵에서 대중교통 경로를 확인하세요.</p>':'';
 const deps=trip.departures;
 return '<div class="tCard"><small>철도역 · '+serviceDate(network.routes[[...network.lines[s.id]][0]])+' · 직선 '+distanceLabel(s.d)+'</small><h3>'+esc(s.n)+'</h3><b>'+displayWalk(s.walk)+'</b>'+
  (deps?deps.slice(0,5).map(({id,i,d})=>{
    const [n,,stops]=network.routes[id];
    return '<button data-line="'+id+'"><b>'+esc(n)+'</b><span>'+esc(network.stops[stops[i+1]].n)+' 방면</span><strong>'+tripAt(d)+'</strong></button>'
  }).join('')||'<p>선택 시각 이후 확인된 출발편이 없습니다.</p>':'<p>운행표 확인 중…</p>')+liveDirections(s)+'<small>카카오맵에서 현재 경로 확인</small><br>'+liveBoard(s)+'</div>'
}
function travelPanel(){
 const dest=trip.target;
 const form='<div class="tFind"><input id="tDest" type="search" autocomplete="off" placeholder="도착 역·아파트·장소" aria-label="도착지" value="'+esc(dest?.n||'')+'"><input type="time" aria-label="출발 시각" id="tTime" value="'+trip.clock+'"></div><div id="tHits"></div>';
 const actions='<div class="rFlex">'+busAction('near','버스 실시간 도착')+button('destPin',dest?'지도 선택':'지도에서 도착지 찍기')+(dest?button('reverseRoute','출발↔도착'):'')+(reach.b?button('destB','B까지 이동'):'')+button('routes','버스·철도 노선')+button('nowTrip','현재 시각')+(dest?button('cancelDest','주변 철도역'):'')+'</div>';
 const status='<div class="tInfo current"><strong>도보 · 평일 철도</strong> · 노선별 운행표 기준</div>';
 const near=trip.stops;
 return (trip.back?button('backHomes','‹ 반경 검색 결과'):'')+form+actions+status+(trip.error?'<div class="rWarn">'+esc(trip.error)+' '+button('again','다시 보기')+'</div>':'')+(trip.pending?'<div class="tWait">도보 경로와 출발편·환승 계산 중…</div>':'')+
 (dest?liveDirections(dest)+'<small class="liveNote">버스 포함 경로는 ‘지금 대중교통’에서 확인하세요.</small>'+itinerary(trip.route):stopCard(trip.activeStop))+
 (near?'<div class="rHeading"><b>1.3km 안의 철도역 '+near.length+'곳</b></div>'+near.slice(0,40).map((s,i)=>'<button class="tStop" data-tstop="'+i+'"><span><b>'+esc(s.n)+'</b><small>'+esc(stopLines(s,5).map(v=>v[1]).join(' · '))+'</small></span><strong>'+(s.walk?'도보 '+tripMin(s.walk.time):'직선 '+distanceLabel(s.d))+'</strong></button>').join(''):'<div class="tWait">주변 도로와 철도역 불러오는 중…</div>')+
 '<p class="rSmall">최대 환승 2회 · 첫·끝 도보 1.3km까지 · OSM 연결 도로 1.2m/s, 계단 0.65m/s. 점선은 도로까지 직선 연결한 구간입니다. 단지 중심과 역은 한쪽 최대 230m, 나머지는 100m까지 허용합니다. 출입구·신호·통행 제한은 현장과 다를 수 있습니다. 환승은 직선 210m 이내에서 거리 × 1.3에 해당하는 도보 시간과 환승 여유 4분을 더합니다. 철도 진입 2분·퇴장 90초를 적용합니다. 철도는 국가철도공단 공개 자료에서 시각이 확인된 구간만 제공합니다. 휴일·실시간 지연은 계산에 포함되지 않습니다.</p>'
}
function walkLine(group,w){
 if(!w?.path)return;
 L.polyline(w.path,{color:'#008275',weight:5,opacity:.9,interactive:false}).addTo(group);
 for(const segment of [[w.from,w.path[0]],[w.to,w.path.at(-1)]])L.polyline(segment,{dashArray:'4 5',color:'#008275',weight:4,interactive:false}).addTo(group)
}
function drawTravel(group){
 const r=trip.route;
 if(r){
   walkLine(group,r.walk);walkLine(group,r.egress);
   for(const l of r.legs){
     const [n,,ids]=network.routes[l.line];
     const path=ids.slice(l.i,l.j+1).map(id=>network.stops[id].pos),color='#6556ce';
     L.polyline(path,{color,weight:5,opacity:.85}).addTo(group).bindTooltip(esc(n)+' · 역 연결선');
     for(const pos of [path[0],path.at(-1)])L.circleMarker(pos,{color,fillColor:'#fff',fillOpacity:1,radius:6}).addTo(group)
   }
 }else if(trip.activeStop)walkLine(group,trip.activeStop.walk);
 (r?[]:trip.stops||[]).slice(0,100).forEach((s,i)=>{
   const chosen=s===trip.activeStop;
   L.circleMarker(s.pos,{color:'#fff',weight:2,fillColor:'#6556ce',fillOpacity:.96,radius:chosen?10:6}).addTo(group).on('click',()=>selectStop(i)).bindTooltip(esc(s.n),{permanent:chosen&&!r,direction:'top',className:'tTip'})
 });
 if(trip.target)L.marker(trip.target.pos,{icon:L.divIcon({className:'rAnchor c1',html:'도착',iconSize:[40,32],iconAnchor:[20,30]})}).addTo(group)
}
function selectStop(i){
 const s=trip.stops?.[i];if(!s)return;
 stopInfo(s);$('#scope').scrollTop=0;
 map.fitBounds([reach.p.pos,s.pos],{padding:[40,40],maxZoom:17,animate:false})
}
function findEnd(text){
 const word=clean(text);if(!word)return [];
 const allHits=[];
 function add(n,pos,kind,note=''){
    const term=clean(n),key=clean(n+' '+note);if(!key.includes(word))return;
    allHits.push({n,pos,kind,note,score:(term===word?8:term.startsWith(word)?3:0)+(kind==='철도역'?1:0),d:gap(reach.p.pos,pos)})
 }
 for(const a of placesIndex)add(a.n,a.pos,a.g,a.note);
 for(const a of all)if((a[9]===1||a.manual)&&indexName(a).includes(word))add(a[3],[a[7],a[8]],'단지',addr(a)+' '+(lookup?.roads[a.id]||atlas?.residential?.[a[2]]?.[2]||''));
 if(word.length>=2&&network?.stops)for(const s of network.stops)if(network.lines[s.id]&&s.n&&clean(s.n).includes(word))add(s.n,s.pos,'철도 승강장');
 if(word.length>=2)for(const [n,y,x] of stopDB||reach.localBus?.rows||[])if(clean(n).includes(word))add(n,[y,x],'버스 정류장');
 const seen=[];
 for(const item of allHits.sort((a,b)=>b.score-a.score||a.d-b.d)){
    if(!seen.some(r=>item.n===r.n&&coordMeters(r.pos,item.pos)<100))seen.push(item);
    if(seen.length===8)break
 }
 return seen
}
function showRouteLine(i){
 const [name,,ids]=network.routes[i];
 pop('노선 '+name,'<div class="rDialog"><p>'+serviceDate(network.routes[i])+' · 정차역 순서</p>'+ids.map((id,j)=>'<button class="tStop" data-to-stop="'+id+'"><b>'+ (j+1)+'. '+esc(network.stops[id].n)+'</b><small>도착지 지정</small></button>').join('')+'</div>')
}
async function routeSearch(){
 pop('노선·정류장 검색','<div class="rDialog"><input type="search" id="busFilter" aria-label="노선 번호나 정류장" placeholder="노선 번호, 정류장, 역"><div id="routeList">노선 자료 불러오는 중…</div></div>');
 const panel=$('#routeList'),input=$('#busFilter');
 const [net,lines]=await Promise.allSettled([loadNet(),loadLines()]);
 if(!panel.isConnected)return;
 const lineWarning=lines.status==='rejected'?'<p>버스 노선 자료를 가져오지 못했습니다. 잠시 후 다시 열어 주세요.</p>':'';
 const live=Object.values(linked.bus.rows||{}).flatMap(([date,list])=>list.map(([number,name,start,end])=>[date,number,name,start,end]));
 const render=()=>{
    const q=clean(input.value),base=reach.p?.pos||here();
    const limited=live.filter(x=>clean(x.slice(1).join(' ')).includes(q)).slice(0,12);
    const rows=[];
    if(net.status==='fulfilled')network.routes.forEach(([n,,ids],i)=>{
        let d=Infinity,hit=clean(n).includes(q);
        for(const id of ids){const s=network.stops[id];if(!hit&&clean(s.n).includes(q))hit=true;
          if(Math.abs(s.pos[0]-base[0])<.1||q)d=Math.min(d,coordMeters(base,s.pos))
        }
        if(hit&&isFinite(d))rows.push({i,n,ids,d,exact:clean(n)===q})
    });
    rows.sort((a,b)=>b.exact-a.exact||a.d-b.d);
    panel.innerHTML=lineWarning+tagoResults(q,base)+(limited.length?'<h3>국토부 기점·종점</h3>'+limited.map(([date,n,name,start,end])=>'<p>'+esc(n||name)+' '+esc(start)+' → '+esc(end)+' · '+ymd(date)+'</p>').join(''):'')+'<p>평일 철도 · 노선별 기준일</p>'+ (rows.slice(0,45).map(({i,n,ids})=>'<button class="tStop" data-line="'+i+'"><span><b>'+esc(n)+'</b><small>'+serviceDate(network.routes[i])+' · '+esc(network.stops[ids[0]].n)+' → '+esc(network.stops[ids.at(-1)].n)+'</small></span><strong>'+ids.length+'곳</strong></button>').join('')||(net.status==='rejected'?'<p>철도 자료를 열지 못했습니다.</p>':'<p>일치하는 철도 노선이 없습니다.</p>'))
 };
 let tid;input.oninput=()=>{clearTimeout(tid);tid=setTimeout(render,180)};render()
}
function travelAction(k){
 if(k==='travel'){trip.back=null;reach.p=point(here(),chosen[3]);reach.b=null;return switchScope('travel')}
 if(k==='destPin')return beginPick('dest');
 if(k==='reverseRoute'&&trip.target){
   const from=reach.p,to=trip.target;
   trip.target={n:from.name,pos:from.pos};reach.p=point(to.pos,to.n);reach.shape=[];reach.b=null;trip.back=null;
   return showScope(true)
 }
 if(k==='destB'){trip.target=reach.b.n?reach.b:{pos:reach.b.pos,n:reach.b.name};return runTrip()}
 if(k==='cancelDest'){trip.target=null;trip.at=null;return transitLoad()}
 if(k==='again'){if(trip.target)return runTrip();trip.at=null;return transitLoad()}
}
document.addEventListener('input',e=>{
 if(e.target.id!=='tDest')return;
 clearTimeout(trip.timer);
 const el=e.target;
 trip.timer=setTimeout(async()=>{
    const value=el.value;
    await ensureSearch();
    if(!el.isConnected||el.value!==value)return;
    trip.hits=findEnd(el.value);
    $('#tHits').innerHTML=trip.hits.map((s,i)=>'<button class="tStop" data-trip="'+i+'"><span><b>'+esc(s.n)+'</b><small>'+esc(s.kind)+' · '+distanceLabel(s.d)+'</small></span><strong>도착</strong></button>').join('')|| (el.value?'<p class="rSmall">검색 결과가 없습니다. 지도에서 도착지를 찍어 보세요.</p>':'')
 },120)
});
document.addEventListener('change',e=>{
 if(e.target.id==='tTime'&&e.target.value){
    if(commute)commute.stats=null;
    trip.clock=e.target.value;
    if(trip.target)runTrip();else if(trip.activeStop)stopInfo(trip.activeStop)
 }
});
document.addEventListener('click',e=>{
 const v=e.target.closest('button')?.dataset;if(!v)return;
 if(v.reach==='nowTrip'){
    trip.clock=new Date(Date.now()+9*3600000).toISOString().slice(11,16);
    if(commute)commute.stats=null;
    if(trip.target)return runTrip();
    if(trip.activeStop)return stopInfo(trip.activeStop);
    moveTab();return
 }
 if(v.homeTrip!=null)return fromListing(+v.homeTrip);
 if(v.trip!=null){trip.target=trip.hits[+v.trip];runTrip()}
 if(v.tstop!=null)selectStop(+v.tstop);
 if(v.line!=null)showRouteLine(+v.line);
 if(v.toStop!=null){closePop();trip.target=network.stops[+v.toStop];if(reach.tab!=='travel')switchScope('travel');else runTrip()}
})

function isTimed(a){return commute?.clock===trip.clock&&commute.timesByHome.has(a[2])}
function cacheJourney(o,key,result,at){
 if(o.clock!==trip.clock){o.timesByHome.clear();o.clock=trip.clock}
 o.timesByHome.set(key,result?Math.max(1,Math.ceil((result.to-at)/60)):null)
}
function commuteCheck(){
 if(!commute)return '';
 const c=commute,stats=c.stats;
 return '<div class="fData"><b>'+esc(c.dest.n)+' · '+trip.clock+' 출발</b> '+button('batch',c.running?'계산 중지':'운행표로 계산',true)+
 '<p>'+(stats?'계산 '+stats.checked+'/'+stats.total+'곳 · 경로 미확인 '+stats.none+'곳<br>':'')+'노선별 평일 철도 운행표와 도보 기준. 계산 전에는 철도 간편 추정값을 사용합니다. 시간 제한은 계산 후 적용됩니다.</p></div>'
}
async function batchJourney(){
 const c=commute,p=reach.p,at=clockSecs();
 if(!c)return;
 if(c.running){c.running=null;return renderScope()}
 const id=c.running={},settingsKey=JSON.stringify(settings());
 const active=()=>reach.active&&reach.tab==='homes'&&reach.p===p&&c===commute&&c.running===id&&settingsKey===JSON.stringify(settings())&&at===clockSecs();
 const list=nearbyHomes(p,{...reach,maxTrip:0,sort:'dist'});
 const stats=c.stats={total:list.length,checked:0,none:0};
 renderScope();
 try{
   await loadNet();
   for(const {a,pos} of list){
     if(!active())break;
     if(!isTimed(a)){
       const result=await planRoute(pos,c.dest.pos,at,active);
       if(!active())break;
       cacheJourney(c,a[2],result,at)
     }
     stats.checked++;if(!c.timesByHome.get(a[2]))stats.none++;
     if(stats.checked<5||stats.checked%5===0)renderScope();
     await new Promise(done=>setTimeout(done,22))
   }
 }catch{toast('자료 연결을 확인한 후 다시 계산해 주세요.')}
 if(c.running===id){c.running=null;if(reach.tab==='homes')renderScope()}
}
function fromListing(index){
 const h=reach.homes[index];if(!h||!commute)return;
 trip.back=reach.p;
 reach.p=point(h.pos,h.a[3]);reach.p.homeKey=h.a[2];
 trip.target=commute.dest;switchScope('travel')
}
function backToHomes(){
 reach.p=trip.back;trip.back=null;
 switchScope('homes')
}

document.addEventListener('keydown',async e=>{
 if(e.target.id==='tDest'&&e.key==='Enter'&&!e.isComposing){
    const value=e.target.value;await ensureSearch();
    if(!e.target.isConnected||e.target.value!==value)return;
    const hits=findEnd(value);
    if(hits.length){e.target.blur();trip.target=hits[0];runTrip()}
 }
});

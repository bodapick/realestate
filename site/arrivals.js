'use strict';
// The API receives only the stop identifier and the public catalogue index.
const arrivalsBase='https://bodapick-arrivals.bodapick.workers.dev/v1/';
const arrivalTiles=new Map(),arrivalCache=new Map(),arrivalPending=new Map();
function arrivalCell(id,bytes){arrivalTiles.set(id,unpack(bytes))}
function busAction(id,text){
 return '<button type="button" class="busAction" data-bus="'+id+'">'+text+'</button>'
}
function busBearing(p,q){
 const a=Math.atan2((q[1]-p[1])*Math.cos(p[0]*Math.PI/180),q[0]-p[0]);
 return ['북','북동','동','남동','남','남서','서','북서'][(Math.round(a*4/Math.PI)+8)%8]+'쪽'
}
function busWithin(rows,p,r){
 const stops=[];
 for(let i=0;i<rows.length;i++){
   const [name,y,x,node,index=i]=rows[i];
   if(Math.abs(y-p[0])*110000>r||Math.abs(x-p[1])*82000>r)continue;
   const pos=[y,x],m=gap(p,pos);
   if(m<=r)stops.push({name,node,index,pos,m})
 }
 return stops.sort((a,b)=>a.m-b.m)
}
async function nearbyBuses(p,r=1300){
 const cells=window.bodaVersions?.busCells;
 if(!cells||stopDB)return busWithin(await allBusStops(),p,r);
 const k=p.map(v=>Math.floor(v*4)).join('-');
 if(!cells[k])return [];
 const url='bus/'+cells[k];
 await loadPack(url);
 try{
    const rows=await arrivalTiles.get(k);
    if(arrivalTiles.size>8){
       const first=arrivalTiles.keys().next().value;
       if(k!==first){arrivalTiles.delete(first);packs.delete('bus/'+cells[first])}
    }
    return busWithin(rows,p,r)
 }catch(e){packs.delete(url);arrivalTiles.delete(k);throw e}
}
async function loadLocalBus(){
 const pos=reach.p.pos,r=reach.rad;
 const previous=reach.localBus;
 if(previous?.pos===pos&&previous.rad===r&&!previous.error)return;
 const local=reach.localBus={pos,rad:r};
 try{
   local.stops=await nearbyBuses(pos,r);
   local.rows=local.stops.map(s=>[s.name,...s.pos,s.node])
 }catch{local.error=true}
 if(reach.localBus===local&&reach.active&&reach.tab==='services')renderScope()
}
function busList(stops){
 if(reach.localBus?.error)return '<div class="rWarn">정류장 위치를 열지 못했습니다. '+button('retryBus','다시 시도')+'</div>';
 if(!stops)return '<p class="rSmall" role="status">정류장 위치를 확인하고 있습니다…</p>';
 const nearby=stops.slice(0,5).map(s=>kv(esc(s.name)+' · '+busBearing(reach.p.pos,s.pos),busAction(s.index,distanceLabel(s.m)+' · 도착'))).join('');
 return '<div class="rNote"><b>반경 '+distanceLabel(reach.rad)+' · 정류장 '+num(stops.length)+'곳</b>'+nearby+
    '<p>국토부 TAGO · 위치 2026.11.09 · '+(stops.length>5?'가까운 5곳 표시':'지역별 누락 가능')+'</p><div class="rFlex">'+button('routes','노선 번호·경유지 검색')+
    (stopDB?'':button('nationalBus',reach.busWaiting?'불러오는 중…':'전국 정류장 검색 · 4.7MB'))+'</div></div>'
}
let boardPause=0,pauseReason='';
async function fetchBoard(s){
 const key=s.index+'/'+s.node,hit=arrivalCache.get(key);
 if(hit&&Date.now()-hit.at>=0&&Date.now()-hit.at<30000)return hit;
 if(arrivalPending.has(key))return arrivalPending.get(key);
 if(Date.now()<boardPause)throw Error(pauseReason);
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),11000);
 const result=(async()=>{
   const res=await fetch(arrivalsBase+key,{credentials:'omit',referrerPolicy:'no-referrer',signal:controller.signal});
   const data=await res.json().catch(()=>({error:res.status===429?'busy':'network'}));
   if(!res.ok){
     if(res.status===429||res.status>=500){
       pauseReason=data.error||'network';
       boardPause=Date.now()+(pauseReason==='limit'?60000:12000)
     }
     throw Error(data.error||'network')
   }
   if(data.node!==s.node||!Array.isArray(data.rows)||!Number.isFinite(data.at))throw Error('network');
   if(arrivalCache.size>=30)arrivalCache.delete(arrivalCache.keys().next().value);
   arrivalCache.set(key,data);return data
 })().catch(e=>{
   if(Date.now()>=boardPause){pauseReason='network';boardPause=Date.now()+8000}
   throw e
 }).finally(()=>{clearTimeout(timer);arrivalPending.delete(key)});
 arrivalPending.set(key,result);return result
}
function busMessage(error){
 return ({busy:'조회가 몰렸습니다. 잠시 후 다시 시도해 주세요.',limit:'도착 정보 조회 한도에 도달했습니다. 정류장 위치와 도보 경로는 계속 확인할 수 있습니다.',unknown:'정류장 목록이 변경됐습니다. 페이지를 새로고침해 주세요.',pending:'실시간 서비스 연결을 준비하고 있습니다.'})[error]||'도착 정보를 받아오지 못했습니다. 잠시 후 새로고침해 주세요.'
}
function busTiming(seconds){
 return seconds<=0?'도착 확인 필요':seconds<60?'곧 도착':Math.ceil(seconds/60)+'분'
}
function busBoard(data,walk){
 const age=Math.max(0,Math.floor((Date.now()-data.at)/1000));
 const stamp=new Date(data.at+32400000).toISOString().slice(11,19);
 const rows=data.rows.map(({route,seconds,remaining})=>{
    const left=seconds-age,margin=left-(walk?.time||0);
    const advice=walk&&left>0?(margin<-30?'도보 시간 부족':margin<90?'탑승 촉박':'도보 후 약 '+Math.floor(margin/60)+'분 여유'):'';
    return '<li><b>'+esc(route)+'</b><span>'+(remaining==null?'':remaining+'정류장 전')+'<small>'+advice+'</small></span><strong>'+busTiming(left)+'</strong></li>'
 }).join('');
 return '<div class="busTime">국토부 TAGO · '+stamp+' 조회 기준</div>'+(rows?'<ul>'+rows+'</ul>':'<p class="busEmpty">현재 도착 예고가 없습니다.<br>운행 시간 외이거나 정보가 제공되지 않는 정류장일 수 있습니다.</p>')
}
async function openArrivals(id){
 const origin=id==='apt'?here():reach.p?.pos;
 const p=origin;
 if(!p)return;
 pop('버스 실시간 도착','<section id="busPanel"><p role="status">가까운 정류장을 찾고 있습니다…</p></section>');
 const panel=$('#busPanel'),current=()=>panel.isConnected&&$('#popup').open;
 let rows;
 try{
   const local=reach.localBus;
   rows=/^\d+$/.test(id)&&local?.pos===p&&local.stops?local.stops:await nearbyBuses(p);
   if(!current())return;
   if(/^\d+$/.test(id)&&!rows.some(s=>s.index===Number(id)))throw Error('unknown');
 }catch{
    if(current())panel.innerHTML='<p role="alert">정류장 자료를 열지 못했습니다.</p>'+busAction(id,'다시 시도');
    return
 }
 if(!rows.length){panel.innerHTML='<p>이 지점 반경 1.3km에 수록된 정류장이 없습니다.</p>';return}
 const selected=rows.find(s=>s.index===Number(id))||rows[0];
 const option=s=>'<option value="'+s.index+'" '+(s===selected?'selected':'')+'>'+esc(s.name)+' · '+distanceLabel(s.m)+' '+busBearing(p,s.pos)+' · '+esc(s.node)+'</option>';
 panel.innerHTML='<label for="busSelect">출발지에서 가까운 순 · '+rows.length+'곳</label><select id="busSelect">'+rows.map(option).join('')+'</select><div id="busAlternates"></div>'+
   '<div class="busHead"><div id="busStop"></div><button type="button" id="busRefresh">새로고침</button></div>'+
   '<div id="busFeed" aria-live="polite"></div><div id="busLinks"></div>'+
   '<p class="busFoot">같은 정류장은 30초간 조회 결과를 재사용합니다. 자동 갱신되지 않습니다. 도보는 보행로 추정치이며 횡단 신호와 대기 시간은 빠질 수 있습니다. 도착 정보는 지역별로 제공 범위가 다릅니다.</p>';
 const refresh=$('#busRefresh'),select=$('#busSelect'),stop=$('#busStop'),feed=$('#busFeed'),links=$('#busLinks');
 let serial=0,staleTimer;
 function stopClock(){clearTimeout(staleTimer)}
 $('#popup').addEventListener('close',stopClock,{once:true});
 async function show(){
   const s=rows.find(x=>x.index===Number(select.value)),seq=++serial;
   const valid=()=>current()&&seq===serial;
   stopClock();
   refresh.disabled=true;
   const same=rows.filter(o=>o.name===s.name&&gap(o.pos,s.pos)<=350);
   const next=$('#busAlternates');
   next.innerHTML=same.length<2?'':'<small>같은 이름의 정류장</small><div>'+same.map(o=>'<button type="button" data-other="'+o.index+'" aria-pressed="'+(s===o)+'">'+distanceLabel(o.m)+' · '+esc(o.node.slice(-5))+'</button>').join('')+'</div>';
   stop.innerHTML='<b>'+esc(s.name)+'</b><small>'+esc(s.node)+' · 기준점 '+busBearing(p,s.pos)+' '+distanceLabel(s.m)+'</small><span></span>';
   links.innerHTML=directionLink(s.pos,s.name,'정류장 지도')+'<a class="tOpen" target="_blank" rel="noopener noreferrer" href="https://map.kakao.com/link/by/walk/'+encodeURIComponent('출발지')+','+origin.join(',')+'/'+encodeURIComponent(s.name.replace(/[,/]/g,' '))+','+s.pos.join(',')+'">도보 경로 ↗</a><a class="tOpen" target="_blank" rel="noopener noreferrer" href="https://www.data.go.kr/data/15098530/openapi.do">자료 출처 ↗</a>';
   feed.innerHTML='<p role="status">도착 정보를 확인하고 있습니다…</p>';
   let walk,data;
   async function estimateWalk(){
     const g=await graphAt(origin);
     if(!valid())return;
     walk=g?.route(s.pos);
     stop.querySelector('span').textContent=walk?'출발지에서 도보 약 '+tripMin(walk.time)+' · '+distanceLabel(walk.m):'출발지에서 직선 '+distanceLabel(gap(origin,s.pos));
     if(data)feed.innerHTML=busBoard(data,walk)
   }
   try{
      data=await fetchBoard(s);
      if(valid()){
        if(data.rows.length)estimateWalk().catch(()=>{});
        feed.innerHTML=busBoard(data,walk);
        staleTimer=setTimeout(()=>{
          if(!valid())return;
          feed.innerHTML='<p class="busEmpty">조회 후 1분이 지났습니다. 새로고침하면 현재 도착 시간을 볼 수 있습니다.</p>';
          data=null
        },Math.max(0,60000-Math.max(0,Date.now()-data.at)))
      }
   }catch(e){
      if(valid())feed.innerHTML='<p role="alert" class="busEmpty">'+busMessage(e.message)+'</p>'
   }finally{if(valid())refresh.disabled=false}
 }
 $('#busAlternates').onclick=e=>{
   const id=e.target.closest('[data-other]')?.dataset.other;
   if(id&&id!==select.value){select.value=id;show();$('#busAlternates [aria-pressed="true"]')?.focus({preventScroll:true})}
 };
 select.onchange=refresh.onclick=show;
 show()
}
document.addEventListener('click',e=>{
 const b=e.target.closest('button[data-bus]');
 if(b)openArrivals(b.dataset.bus)
});

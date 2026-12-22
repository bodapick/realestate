'use strict';
// Keep the current line directory independent from the dated stop-by-stop timetable.
const tagoDB={};
function linesNow(){
 const source=linked.tago;
 if(tagoDB.source===source)return tagoDB.lines||[];
 tagoDB.source=source;tagoDB.p=null;
 tagoDB.lines=[];
 tagoDB.byNumber=new Map();
 for(const [c,[date,city,rows]] of Object.entries(source?.cities||{}))for(const [id,row] of Object.entries(rows)){
   const [num,type,from,to,first,last]=row;
   const [checked,stops]=source.paths?.[c+'-'+id]||[];
   const item={num,type,city,from,to,first,last,date,checked,stops,id:tagoDB.lines.length,search:clean([num,city,from,to].join(' '))};
   tagoDB.lines.push(item);
   if(!tagoDB.byNumber.has(num))tagoDB.byNumber.set(num,[]);
   tagoDB.byNumber.get(num).push(item)
 }
 return tagoDB.lines
}
function tagoNear(v,pos){
 let best=Infinity;
 for(const [,y,x] of v.stops||[]){
   const dist=coordMeters([y,x],pos);if(dist<best)best=dist
 }
 return best
}
function tagoClock(x){return /^\d{3,4}$/.test(x)?x.padStart(4,'0').replace(/(..)(..)/,'$1:$2'):'—'}
function tagoTimes(v){
 return v.first||v.last?'기점 첫차 '+esc(tagoClock(v.first))+' · 막차 '+esc(tagoClock(v.last)):'기점 시간 미제공'
}
function tagoSummary(pos){
 const list=linesNow();if(!list.length)return '';
 if(tagoDB.p===pos)return tagoDB.html;
 let hits=[];
 for(const v of list){
   if(!v.stops)continue;
   const d=tagoNear(v,pos);
   if(d<=1300)hits.push({d,v})
 }
 hits.sort((a,b)=>a.d-b.d);
 tagoDB.p=pos;
 if(!hits.length)return tagoDB.html='';
 return tagoDB.html='<h3>TAGO 경유 정류장 · 직선 1.3km</h3>'+hits.slice(0,8).map(({d,v})=>tagoButton(v,d)).join('')+'<p class="rSmall">경유지가 확인된 노선 중 가까운 순입니다. 운행표와 수집 시점이 다릅니다.</p>'
}
function tagoButton(v,d){
 return '<button class="tStop" data-tago="'+v.id+'"><span><b>'+esc(v.num)+'</b> · '+esc(v.city)+'<small>'+esc(v.from||'—')+' → '+esc(v.to||'—')+'<br>'+tagoTimes(v)+'</small></span><strong>'+(v.stops?(Number.isFinite(d)?distanceLabel(d):v.stops.length+'곳'):'기본정보')+'</strong></button>'
}
function tagoResults(q,pos){
 const list=linesNow();
 if(!list.length)return '';
 const matches=[];
 for(const v of list){
    if(!q&&!v.stops)continue;
    if(q&&!v.search.includes(q)&&!v.stops?.some(s=>clean(s[0]).includes(q)))continue;
    const d=tagoNear(v,pos);
    if(q||d<8000)matches.push({v,d,exact:clean(v.num)===q})
 }
 matches.sort((a,b)=>b.exact-a.exact||a.d-b.d||b.v.date.localeCompare(a.v.date));
 return '<h3>국토부 TAGO · '+num(list.length)+'개 노선</h3><p>노선별 조회일과 기점 출발 시각을 확인하세요. 경유지와 거래 단지·지정 위치 사이의 최단 직선거리를 표시합니다.</p>'+matches.slice(0,8).map(({v,d})=>tagoButton(v,d)).join('')
}
function tagoOpen(idx){
 const v=linesNow()[idx];if(!v)return;
 const stops=v.stops;
 pop(v.city+' '+v.num+'번','<div class="rDialog"><p>국토부 TAGO · '+esc(v.type)+' · '+esc(v.date)+' 조회</p><h3>'+esc(v.from||'—')+' → '+esc(v.to||'—')+'</h3><p>'+tagoTimes(v)+'</p>'+
 (stops?'<p>경유 정류장 '+stops.length+'곳 · '+esc(v.checked)+' 조회</p>'+stops.map(([n],i)=>'<button class="tStop" data-tago-end="'+idx+'-'+i+'"><b>'+(i+1)+'. '+esc(n)+'</b><strong>도착지 지정</strong></button>').join(''):'<p>경유지가 아직 수집되지 않은 노선입니다. 경유 정류장은 매일 순차 갱신합니다.</p>')+'</div>')
}
function tagoEvidence(number,start,end){
 linesNow();
 const matches=tagoDB.byNumber?.get(number)||[];
 const candidate=matches.find(v=>v.stops&&tagoNear(v,start)<180&&tagoNear(v,end)<180);
 return candidate?'<button data-tago="'+candidate.id+'" class="tCheck">TAGO '+esc(candidate.checked)+' 경유지 보기 ›</button>':'<p class="rSmall">최근 경유 정보 미대조 · 운행 여부 확인 필요</p>'
}
document.addEventListener('click',e=>{
 const v=e.target.closest('button')?.dataset;if(!v)return;
 if(v.tago!=null)tagoOpen(+v.tago);
 if(v.tagoEnd!=null){
    const [row,i]=v.tagoEnd.split('-').map(Number),[n,y,x]=linesNow()[row].stops[i];
    closePop();trip.target={n,pos:[y,x]};
    if(reach.tab!=='travel')switchScope('travel');else runTrip()
 }
});

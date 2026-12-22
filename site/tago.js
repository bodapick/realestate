'use strict';
const tagoDB={};
function initBusLines(data){tagoDB.pending=unpack(data)}
async function loadLines(){
 if(!window.bodaVersions?.busLines||tagoDB.directory)return;
 try{
   await loadPack('busLines');
   tagoDB.directory=await tagoDB.pending;
   if(!tagoDB.directory)throw Error('busLines')
 }catch(e){packs.delete('busLines');throw e}
}
function linesNow(){
 const source=tagoDB.directory||linked.tago;
 if(tagoDB.source===source)return tagoDB.lines||[];
 tagoDB.source=source;
 tagoDB.lines=[];
 for(const [c,[date,city,rows]] of Object.entries(source?.cities||{}))for(const [id,row] of Object.entries(rows)){
   const [num,type,from,to,first,last]=row;
   const [checked,stops]=source.paths?.[c+'-'+id]||[];
   const item={num,type,city,from,to,first,last,date,checked,stops,id:tagoDB.lines.length,search:clean([num,city,from,to].join(' '))};
   tagoDB.lines.push(item);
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
document.addEventListener('click',e=>{
 const v=e.target.closest('button')?.dataset;if(!v)return;
 if(v.tago!=null)tagoOpen(+v.tago);
 if(v.tagoEnd!=null){
    const [row,i]=v.tagoEnd.split('-').map(Number),[n,y,x]=linesNow()[row].stops[i];
    closePop();trip.target={n,pos:[y,x]};
    if(reach.tab!=='travel')switchScope('travel');else runTrip()
 }
});

'use strict';
let noticePoints={};
const groups={APT:'아파트',Remndr:'무순위·취소후재공급',OPT:'임의공급',UrbtyOfctl:'오피스텔·도시형 등',PblPvtRent:'공공지원 민간임대'};
async function initNoticePoints(b){
 noticePoints=await unpack(b);
 if(reach.active&&reach.tab==='apply')renderScope()
}
function noticeDate(s){return String(s||'').trim().replace(/^(\d{4})(\d\d)(\d\d)$/,'$1-$2-$3')}
function fitNotices(){
 const items=(reach.markers||[]).filter(o=>o.pos);
 const current=items.filter(o=>o.c===0||o.c===2);
 const show=current.length?current:items.slice(0,100);
 if(show.length)map.fitBounds(show.map(o=>o.pos),{padding:[34,30],maxZoom:12,animate:false});
 else map.setView(reach.p.pos,10,{animate:false})
}
function noticeFilters(rows){
 const cov=linked.home.coverage||{}, allRows=Object.values(linked.home.rows);
 const ids=new Set(allRows.map(a=>a.id));
 for(const r of ((linked.apply||atlas?.apply)?.rows||[]))if(!ids.has(String(r[0])))allRows.push({group:'APT',head:['','',r[9]]});
 const groupCount=k=>allRows.filter(r=>r.group===k).length;
 const count=s=>num((reach.unfiltered||[]).filter(o=>o.status===s).length);
 return '<div class="rFlex fChips">'+['전체','접수 기간','예정','종료'].map((v,i)=>button('stage'+i,(v==='접수 기간'?'접수 중':v)+(i===1||i===2?' '+count(v):''),reach.status===v)).join('')+'</div><div class="fGrid">'+selection('kind',[['','모든 공급 유형'],...Object.entries(groups).map(([k,n])=>[k,n+' '+num(groupCount(k))])],'공급 유형')+selection('order',[['active','접수·예정 먼저'],['near','거리순'],['date','최근 공고순']],'정렬')+'</div>'+
 '<div class="rFlex noticeActions">'+button('fitNotices','결과 지도 보기')+button('recenter','내 기준점')+(reach.kw||reach.kind||reach.status!=='전체'?button('clearNotices','조건 초기화'):'')+'</div>'+
 '<details class="fData fCover"><summary>'+num(rows.length)+'건 · 위치 미확인 '+num(rows.filter(o=>!o.pos).length)+'건 · '+(Object.values(cov).some(c=>c.unavailable||c.partial)?'일부 보관자료':'수집 범위')+'</summary><p>전체 '+num(allRows.length)+'건 · 지도에 화면 내 최대 320건 표시 · * 지역 중심 추정</p>'+Object.entries(groups).map(([k,n])=>{
   const c=cov[k]||{},dates=allRows.filter(a=>a.group===k).map(a=>noticeDate(a.head[2])).filter(Boolean).sort();
   return '<div>'+kv(n,num(dates.length)+'건')+'<small>공고 '+esc(dates[0]||'—')+' ~ '+esc(dates.at(-1)||'—')+'<br>'+(c.unavailable?'원본 갱신 지연 '+esc(c.checked):c.records?'API '+esc(c.date)+' · '+num(c.records)+'건'+(c.partial?' · 일부 응답':''):'API 최근 수집 미확인')+(c.supplement?' · 보완 '+num(c.supplement)+'건':'')+(c.archive?' · 파일 '+esc(c.archive):'')+'</small></div>'
 }).join('')+'<p>청약홈 API 및 공개 파일에 <a target="_blank" rel="noopener" href="https://github.com/cheongyak/cheongyak.github.io">청약홈 공고 보관자료</a>를 더했습니다. 원본 미수록, 갱신 지연, 개별 기관 전용 공고는 빠질 수 있습니다.</p></details>'
}
function readPins(){
 try{return JSON.parse(localStorage.getItem('boda-apt-points-v1')||'{}')||{}}catch{return {}}
}
function setPointFor(a,p){
 if(!validPos(p)||a[9]===1)return;
 a.previous??=a.slice(7,9);a[7]=p[0];a[8]=p[1];a.manual=true
}
function restorePositions(){
 const pins=readPins();
 for(const [key,pos] of Object.entries(pins)){const a=byKey.get(key);if(a)setPointFor(a,pos)}
 if(chosen?.manual)center()
}
function setLocalPosition(pos){
 const a=reach.adjust;if(!a||a[9]===1)return;
 const pins=readPins();pins[a[2]]=pos;
 try{localStorage.setItem('boda-apt-points-v1',JSON.stringify(pins))}catch{return toast('저장 공간을 확인해 주세요.')}
 setPointFor(a,pos);reach.adjust=null;reach.tab='homes';
 setPoint(pos,a[3]+' · 직접 지정');toast('이 브라우저에서만 사용할 위치를 저장했습니다.')
}
function undoPosition(){
 const p=readPins(),a=chosen;
 if(!a.manual)return;
 delete p[a[2]];localStorage.setItem('boda-apt-points-v1',JSON.stringify(p));
 [a[7],a[8]]=a.previous;delete a.manual;
 stopScope();renderDetail()
}
function unlocated(){
 if(!atlas?.hints||!byBand)return '';
 const near=[];
 for(const [key,[y,x,spread,label]] of Object.entries(atlas.hints)){
    const a=byKey.get(key);
    if(!a||a.manual||gap([y,x],reach.p.pos)>reach.rad+spread)continue;
    let candidate;
    for(const row of byBand[a.id][reach.type].values()){
        const b=row[2],v=row[reach.period];if(!v||b<0||reach.band>=0&&b!==reach.band||v[0]<reach.min)continue;
        const last=latestBand(a,reach.type,b)?.[3]??row[5];
        const price=reach.basis==='last'?last:reach.basis==='both'?Math.max(v[1],last):v[1];
        if(reach.cap&&price>reach.cap)continue;
        if(!candidate||v[0]>candidate.count)candidate={a,b,price,count:v[0]}
    }
    if(candidate)near.push(candidate);
    else if(!reach.cap&&reach.band<0&&!reach.min)near.push({a})
 }
 if(!near.length)return '';
 return '<details class="fData"><summary>위치 확인이 필요한 인근 후보 '+near.length+'곳</summary><p>주소 지역의 단지 분포로 찾은 후보입니다. 반경 내 확정 수와 가격 통계에서 제외합니다. 단지를 열고 위치를 지정할 수 있습니다.</p>'+near.map(o=>aptButton(o.a,addr(o.a)+(o.b?' · '+o.b+'㎡대':''),'',o.price?'<b>'+short(o.price)+'</b>':'')).join('')+'</details>'
}
function userPosition(a){
 if(a[9]===1)return (atlas?.detail[a[2]]?.[0]||a.card?.label)?.startsWith('공용 지번')?'<div class="fCaution">여러 단지가 같은 지번을 씁니다. 실제 출입구에서 재려면 '+button('pick','지도에서 지정')+'</div>':'';
 if(a.manual)return '<div class="fCaution">직접 지정한 위치 · 이 브라우저에만 저장 '+button('fix','수정')+button('undoFix','초기화')+'</div>';
 return '<div class="fCaution"><b>단지 좌표가 확인되지 않았습니다.</b><p>지금은 주소 지역을 보여 줍니다. 지도에 단지 위치를 찍으면 반경 검색과 도보 경로에 반영됩니다.</p>'+button('fix','단지 위치 지정',true)+'<a target="_blank" rel="noopener" href="https://map.kakao.com/link/search/'+encodeURIComponent(addr(a)+' '+a[3])+'">카카오맵 검색 ↗</a></div>'
}
function quickActions(a,g,compact=false){
 return (compact?'':userPosition(a))+'<div class="rActions fQuick">'+button('open','주변 단지')+(compact?'':button('quick','주변 시설')+button('travel','길찾기',true))+busAction('apt','버스 도착')+'<button data-do="grade">입지 '+(g?.total!=null?g.total+'점':'분석')+'</button>'+button('apply','청약')+'</div>'
}
async function walkToShop(o){
 if(!o)return;
 const base=reach.p;
 const popup=L.popup({autoPan:false}).setLatLng(o.pos).setContent(shopPopup(o)+'<p>길을 따라 거리 계산 중…</p>').openOn(map);
 map.fitBounds([base.pos,o.pos],{maxZoom:17,padding:[45,50],animate:false});
 try{
    const g=await graphAt(base.pos,Math.min(3800,Math.max(1550,Math.ceil(o.d*1.65))));
    if(reach.p!==base||!reach.active||!popup.isOpen())return;
    const path=g?.route(o.pos);reach.poiPath=path;
    popup.setContent(shopPopup(o)+'<b>'+displayWalk(path)+'</b><p>연결 도로 기준 추정 · 점선은 도로까지 직선 연결</p>'+directionLink(o.pos,o.n));
    paintScope()
 }catch{popup.setContent(shopPopup(o)+'<p>보행로 자료 미확인</p>'+directionLink(o.pos,o.n))}
}
document.addEventListener('click',e=>{
 const k=e.target.closest('button')?.dataset.reach;
 if(k==='retrySupply')return location.reload();
 if(k==='fitNotices')return fitNotices();
 if(k==='clearNotices'){Object.assign(reach,{kw:'',kind:'',status:'전체',order:'active',limit:32});renderScope();fitNotices();return}
 if(k?.startsWith('stage')){reach.status=['전체','접수 기간','예정','종료'][+k.at(-1)];reach.limit=32;renderScope();fitNotices()}
});


// Keep untraded properties visible while keeping them out of price statistics.
function otherHomes(priced){
 if(!byBand||reach.band>=0||reach.min||reach.cap||reach.maxTrip)return [];
 const found=[],ids=new Set(priced.map(h=>h.a.id));
 for(const a of all){
    if(ids.has(a.id)||a[9]!==1&&!a.manual||Math.abs(a[7]-reach.p.pos[0])>.05||Math.abs(a[8]-reach.p.pos[1])>.06)continue;
    const pos=a.slice(7,9),d=gap(reach.p.pos,pos);
    if(d<=reach.rad&&inShape(pos))found.push({a,d,pos})
 }
 return found.sort((a,b)=>a.d-b.d)
}
function otherList(){
 const n=reach.extra.length;
 if(!n)return '';
 return '<details class="fData"><summary>반경 안 '+num(n+reach.homes.length)+'곳 중 기간 내 '+reachKind()+' 미확인 '+n+'곳</summary><p>해당 통계에 포함하지 않습니다. 단지를 열어 과거 매매와 전월세를 확인하세요.</p>'+reach.extra.map(o=>aptButton(o.a,addr(o.a),'','<b>'+distanceLabel(o.d)+'</b>')).join('')+'</details>'
}

'use strict';
let commute=null,profile=0;
const profileNames=['기본','통근 중심','통학 중심','의료 중심'];
function fairChange(last,prev,rows){
 const band=area(last[1]),dates=[+meta.months.at(-6)*100,+meta.months.at(-1)*100+31];
 const sample=rows.filter(t=>t[0]>=dates[0]&&t[0]<=dates[1]&&area(t[1])===band);
 const similar=sample.filter(t=>t[0]<last[0]&&t[3]&&last[3]&&(last[3]<=2?t[3]<=2:t[3]>2&&Math.abs(t[3]-last[3])<=3)&&(state.type||!t[4]));
 function line(s,l){const m=median(l.map(r=>r[2]));return kv(s+' · '+l.length+'건',l.length>=3?short(m)+' 대비 '+rate((last[2]/m-1)*100):'표본 부족')}
 return '<div class="rPrice">'+(prev?kv('직전 '+ymd(prev[0]).slice(2)+' · '+short(prev[2]),(prev[3]||'미상')+'층 → '+(last[3]||'미상')+'층'):'')+line(band+'㎡대 완료 6개월 중앙값',sample)+'<details><summary>유사 층 비교와 급락 점검</summary>'+line('이전 유사 층 중앙값',similar)+'<p>완료 6개월 중 최근 계약일보다 앞선 같은 면적대 거래입니다. 1~2층은 함께, 3층부터는 위아래 3층까지 비교합니다. 매매는 직거래를 뺍니다. 최근 1건만으로 단지 추세를 판단하기 어렵습니다.</p></details></div>'
}
function evidenceLink(a,compact=false){
 const grade=locationGrade(a),road=(atlas?.residential[a[2]]||a.card?.res)?.[2];
 return (road?'<p class="rSmall">'+esc(road)+'</p>':'')+quickActions(a,grade,compact)
}
function locationGrade(a){
 const near=contextDB?.nearby[a.id]||a.card?.near;
 if(a[9]!==1||!near)return;
 if(a.grade)return a.grade;
 const item=atlas?.facts[a[2]]||a.card?.facts;if(!item)return;
 const [ids,bus,shops]=item,pos=[a[7],a[8]];
 const school=ids.map(key=>atlas?.primary[key]||a.card?.primary[key]).filter(Boolean).map(r=>[Math.round(gap(pos,r.slice(1,3))),r[0]]).sort((a,b)=>a[0]-b[0]);
 const proximity=(m,limit)=>m==null?0:clampScore(110-m/limit*100);
 const shopScore=ks=>ks.reduce((s,k)=>s+proximity(shops[k],1000),0)/ks.length;
 const scores=[near[0]||bus?.length?proximity(near[0]?.[0],1800)*.65+proximity(bus?.[0],750)*.35:null,
 school.length?proximity(school[0][0],1600)*.8+shopScore([6,14])*.2:null,
 shopScore([1,2,7,0,8,12]),near[2]?proximity(near[2][0],1300):null,shopScore([3,4,5]),null];
 const residence=atlas?.residential?.[a[2]]||a.card?.res;
 if(residence?.[0]&&residence[1])scores[5]=clampScore(100*residence[1]/residence[0]/1.5);
 const w=[25,20,20,10,10,5],available=w.reduce((s,t,i)=>s+(scores[i]!=null?t:0),0);
 const total=available>=75&&scores[0]!=null&&scores[1]!=null?Math.round(scores.reduce((s,n,i)=>s+(n||0)*w[i],0)/available):null;
 return a.grade={scores,total,available,bus,school,shops,residence}
}
function travelTime(a){
 if(isTimed(a))return commute.timesByHome.get(a[2]);
 if(!commute||!contextDB?.nearby[a.id]?.[0])return null;
 const [m,n,y,x]=contextDB.nearby[a.id][0],min=commute.times.get(y+','+x);
 return Number.isFinite(min)?Math.max(1,Math.round(min+1.25*m/72)):null
}
function routeTimes(dest,graph=atlas){
 const adj=graph.stations.map(()=>[]);
 for(const [i,j,l] of graph.edges){
   const mins=gap(graph.stations[i].slice(1),graph.stations[j].slice(1))/530+.75;
   adj[i].push([j,l,mins]);adj[j].push([i,l,mins])
 }
 const best=new Map(),queue=[[0,dest,-1]],times=new Map();
 while(queue.length){
   queue.sort((a,b)=>b[0]-a[0]);
   const [cost,i,line]=queue.pop(),k=i+'/'+line;
   if(best.has(k))continue;best.set(k,cost);
   const key=graph.stations[i].slice(1).join(',');
   if(!times.has(key))times.set(key,cost);
   for(const [j,next,m] of adj[i])if(!best.has(j+'/'+next))queue.push([cost+m+(line<0||line===next?0:6),j,next])
 }
 return times
}
function commutePanel(){
 if(!atlas)return;
 pop('출근 역과 통근 시간','<div class="rDialog"><p>먼저 인근 역과 철도 거리로 빠르게 비교합니다. 결과 상단에서 운행표로 다시 계산하면 도보·철도·환승·대기까지 반영됩니다.</p><input type="search" id="commuteName" placeholder="역 이름 검색"><select id="commuteMax" aria-label="최대 통근 시간"><option value="0">시간 제한 없음</option><option value="30">30분 이내</option><option value="60">60분 이내</option><option value="90">90분 이내</option></select><div id="commuteList"></div><button data-dest="-1">출근지 해제</button><p>직선거리 × 1.25, 도보 분당 72m, 역간 직선거리 분당 530m, 정차 45초, 환승 6분 가정. 철도 연결망이 없는 경우 제외합니다.</p></div>');
 const input=$('#commuteName');$('#commuteMax').value=reach.maxTrip||0;
 const update=()=>{$('#commuteList').innerHTML=atlas.stations.map(([n,y,x],i)=>[n,i,gap(reach.p?.pos||here(),[y,x])]).filter(([n])=>clean(n+'역').includes(clean(input.value))).sort((a,b)=>a[2]-b[2]).slice(0,12).map(([n,i,m])=>'<button data-dest="'+i+'">'+esc(n)+'역 · '+distanceLabel(m)+'</button>').join('')};
 input.oninput=update;update()
}
function gradePanel(){
 const a=chosen,g=locationGrade(a);
 if(!g)return pop('단지 입지','<p class="rEmpty">단지 추정 좌표와 분석 자료가 함께 있어야 평가할 수 있습니다.</p>'+button('pick','지도에서 직접 위치 지정',true));
 const t=travelTime(a),s=[...g.scores,t==null?null:clampScore(130-t*1.5)],w=[[25,20,20,10,10,5,10],[28,11,17,8,7,4,25],[17,35,15,11,10,4,8],[17,14,16,14,26,6,7]][profile];
 const included=w.reduce((v,j,i)=>v+(s[i]!=null?j:0),0);
 const score=(!g.total||commute&&!t)?null:Math.round(s.reduce((v,j,i)=>v+(j||0)*w[i],0)/included);
 const [rail,,park]=contextDB?.nearby[a.id]||a.card.near,show=v=>v?esc(v[1])+' '+measure(v[0]):'3km 내 미확인';
 const shop=k=>g.shops[k]!=null?storefront[k][0]+' '+measure(g.shops[k]):storefront[k][0]+' 미확인';
 const hints=[show(rail)+' · '+(g.bus?'정류장 '+esc(atlas?.busInfo[g.bus[1]]?.[0]||a.card?.bus)+' '+measure(g.bus[0]):'1km 내 정류장 미확인'),g.school.map(([m,n])=>esc(n)+' '+measure(m)).join(' · ')||'통학구역 미확인',[1,2,7,0,8,12].map(shop).join(' · '),show(park),[3,4,5].map(shop).join(' · '),g.residence?.[1]&&g.residence[0]?'주차 '+g.residence[1]+'대 / '+g.residence[0]+'세대':'주차 자료 미확인',commute?esc(commute.n)+'역 · '+(t?(isTimed(a)?'운행표 '+trip.clock+' 출발 · ':'철도 추정 ')+t+'분':'경로 미확인'):'출근 역을 선택하면 반영합니다'];
 pop('단지 입지 · '+a[3],'<div class="rDialog"><div class="rNote">'+kv('공통 입지 · 자료 '+g.available+'/90',pts(g.total))+kv('내 조건 · 자료 '+included+'/100',pts(score))+'</div><div class="rFlex">'+profileNames.map((n,i)=>'<button class="'+(profile===i?'rOn':'')+'" data-profile="'+i+'">'+n+'</button>').join('')+'</div>'+['교통','교육·통학','상권','공원','의료','주거 쾌적성 · 주차','직주근접'].map((n,i)=>'<div class="rGrade">'+kv(n+' · 비중 '+w[i]+'%',pts(s[i]))+'<meter min="0" max="100" value="'+(s[i]||0)+'"></meter><p>'+hints[i]+'</p></div>').join('')+button('commute','출근 역 설정',true)+button('open','생활권 열기')+(commute?button('travel','통근 경로 확인'):'')+'<p>통학구역 자료 2026.09.20 · 공동 통학구역은 후보를 모두 표시합니다. 배정과 통학로는 <a href="https://schoolzone.emac.kr/" target="_blank" rel="noopener">학구도에서 확인</a>하세요. 공통 점수는 직주근접을 제외하고 기본 가중치를 적용합니다. 미확인 영역은 분모에서 제외합니다. 교통·교육 필수, 75/90 미만이면 순위를 보류합니다. 상권은 1km 안에 수록된 업종별 최단거리 기준으로 같은 업종을 중복 가산하지 않습니다.</p></div>')
}
commands.grade=gradePanel;
function relativeFacts(a,q){
 if(!q||(!atlas&&!a.card))return '';
 const g=locationGrade(a),peers=q[6].map(v=>all[v[0]]);
 const evidence=peers.map(b=>locationGrade(b)).filter(Boolean),hh=evidence.map(r=>r.residence?.[0]).filter(Boolean),valid=evidence.map(r=>r.total).filter(v=>v!=null);
 return '<details class="rPrice"><summary>가격이 다른 이유 점검 · 입지와 층 비교</summary>'+kv('대상 / 주변 입지',pts(g?.total)+' / '+pts(valid.length?median(valid):null))+kv('거래 층 중앙값',q[0][2]+'층 / '+median(q[6].map(v=>v[4]))+'층')+kv('준공 연도',a[6]+'년 / '+Math.round(median(peers.map(b=>b[6])))+'년')+kv('단지 규모 · 세대수',(g?.residence?.[0]?num(g.residence[0]):'—')+' / '+(hh.length?num(Math.round(median(hh))):'—'))+kv('주변 통학구역 일치',evidence.filter(v=>v.school.some(s=>g?.school.some(q=>q[1]===s[1]))).length+'곳 / '+evidence.length+'곳')+'<p>신규 공급은 아래 지역 여건을 확인하세요. 브랜드·세대수·수리·동별 차이가 남을 수 있습니다. 상대적으로 낮은 가격만으로 초과 상승을 판단할 수 없습니다.</p></details>'
}
let noticeCache;
function notices(){
 const now=new Date(Date.now()+32400000).toISOString().slice(0,10);
 const source=(linked.apply||atlas?.apply)?.rows||[];
 let out=noticeCache?.rows;
 if(!out||noticeCache.point!==reach.p||noticeCache.home!==linked.home||noticeCache.coords!==noticePoints||noticeCache.day!==now||noticeCache.source!==source){
 out=[];
 const seen=new Set(),byId=new Map(source.map(r=>[String(r[0]),r]));
 function append(r,a,no){
   const h=(a?.head||[]).map((s,i)=>i>=2&&i<=9?noticeDate(s):s),name=h[0]||r?.[1]||'',address=h[1]||r?.[2]||'';
   const coord=noticePoints[no],hit=coord&&coord[0]===address&&(!r||r[5]!==1);
   const pos=hit?coord.slice(1,3):r&&r[3]&&r[4]?[r[3],r[4]]:null,quality=hit?coord[3]:r?.[5];
   const begin=[h[3],h[5],noticeDate(r?.[10])].filter(Boolean).sort()[0],end=[h[4],h[6],noticeDate(r?.[11])].filter(Boolean).sort().at(-1);
   const status=/취소공고|모집취소/.test(name)?'취소':!begin||!end?'확인 필요':now<begin?'예정':now>end?'종료':'접수 기간';
   const units=a?.units||[],amount=r?.[16]?.amt||[];
   out.push({no:a?.no||no,name,address,pos,quality,group:a?.group||'APT',date:h[2]||noticeDate(r?.[9]),begin,end,status,h,a,r,units,amount,d:pos?gap(reach.p.pos,pos):Infinity,tag:status+(quality===2?' *':''),c:status==='예정'?2:status==='접수 기간'?0:3})
 }
 for(const [no,a] of Object.entries(linked.home.rows||{})){
  const r=byId.get(a.id);seen.add(a.id);append(r,a,no)
 }
 for(const r of source)if(!seen.has(String(r[0])))append(r,null,r[0]);
 noticeCache={rows:out,point:reach.p,home:linked.home,coords:noticePoints,day:now,source};
 }
 const q=clean(reach.kw||'');
 const recent=(a,b)=>b.date.localeCompare(a.date)||a.d-b.d;
 const priority=(a,b)=>a.c-b.c||(a.c===0?a.end.localeCompare(b.end)||a.d-b.d:a.c===2?a.begin.localeCompare(b.begin)||a.d-b.d:recent(a,b));
 reach.unfiltered=out.filter(o=>(!reach.kind||o.group===reach.kind)&&(!q||clean(o.name+o.address+o.no).includes(q)));
 return reach.unfiltered.filter(o=>reach.status==='전체'||o.status===reach.status).sort(reach.order==='date'?recent:reach.order==='near'?(a,b)=>a.d-b.d||recent(a,b):priority)
}
function noticesPanel(){
 if(!atlas&&!linked.apply)return waitLab();
 if(!linked.home.date&&!reach.supplyFailed)return '<div role="status" class="tWait">청약 공고와 접수 일정을 불러오는 중…</div>';
 const rows=reach.markers=notices();
 if(reach.notice){
  const o=reach.notice,{h,r,a}=o,link=h[11]||r?.[14],units=o.units;
  const b=area(parseFloat(units[0]?.[0]||r?.[16]?.ty?.[0]||'')),peers=o.pos&&b&&o.quality===1?aroundNotice(o,b):[];
  const url=/^https:\/\/(www\.)?applyhome\.co\.kr\//i.test(link)?link:'https://www.applyhome.co.kr/';
  return button('noticeBack','‹ 공고 목록')+'<h2>'+esc(o.name)+'</h2><p>'+esc(o.address)+'</p><p class="rSmall">공고 '+esc(o.no)+' · '+esc(groups[o.group])+'<br>'+(!o.pos?'좌표 미확인':o.quality===1?'주소 위치 추정':'지역 중심 추정 · 거리 참고용')+'</p><div class="rNote">'+kv(esc(o.status),esc([o.begin,o.end].filter(Boolean).join(' ~ ')||'일정 미확인'))+kv('공급',esc(a?.total||r?.[8]||'—')+'세대 · '+esc(a?.kind||r?.[6]||groups[o.group]))+kv('자료 기준',esc(a?.mirror?'보완 자료 '+a.mirror:a?.archive||linked.home.coverage?.[o.group]?.date||(linked.apply||atlas.apply).asOf))+'</div>'+
  [['모집공고',h[2]||r?.[9]],['특별공급',[h[3],h[4]].filter(Boolean).join(' ~ ')],['1순위',a?.first?.join(' · ')],['2순위',a?.second?.join(' · ')],['당첨 발표',h[7]||r?.[12]],['계약',[h[8],h[9]].filter(Boolean).join(' ~ ')],['입주 예정',ym(h[10]||r?.[13]||'')]].map(([k,v])=>kv(k,esc(v||'공고문 확인'))).join('')+
  '<h3>주택형별 공급 금액</h3>'+(units.length?'<table class="rTable"><tr><th>주택형</th><th>일반 / 특별</th><th>공급액·최고액</th></tr>'+units.map(([type,n,s,p])=>'<tr><td>'+esc(type)+'</td><td>'+n+' / '+s+'</td><td>'+(p?short(p):'—')+'</td></tr>').join('')+'</table>':esc((r?.[16]?.ty||[]).join(' · '))+'<p>최고액 범위 '+(o.amount.length?o.amount.map(short).join(' ~ '):'공고문 확인')+'</p>')+
  (peers.length?kv('2km 내 '+b+'㎡대 '+peers.length+'곳 · 6개월 중앙값',short(median(peers.map(t=>t.mid)))):'')+
  '<p class="rSmall">옵션 비용·정정·취소 여부와 신청 자격, 지역별 세부 일정은 공고 원문을 확인하세요. 접수 기간 중에도 신청할 수 없는 날짜가 있습니다.</p><a class="rGo" href="'+esc(url)+'" target="_blank" rel="noopener">청약홈 공고 확인 ↗</a>'
 }
 return (daysOld(linked.home.date)>2?'<p class="rWarn">'+esc(linked.home.date)+' 취합 · 새 공고와 일정 변경은 청약홈에서 확인하세요.</p>':'')+(reach.supplyFailed?'<p class="rWarn">공고 파일을 열지 못해 보관 목록만 표시합니다. <button type="button" data-reach="retrySupply">다시 불러오기</button></p>':'')+'<form class="rForm" id="noticeSearch"><input placeholder="단지, 시군구, 공고번호 검색" value="'+esc(reach.kw||'')+'">'+button('findApply','검색',true)+'</form>'+noticeFilters(rows)+(rows.length?'':'<p>조건에 맞는 공고가 없습니다. 조건을 초기화하면 지난 공고까지 확인할 수 있습니다.</p>')+
 rows.slice(0,reach.limit).map((o,i)=>'<button class="rApply" data-marker="'+i+'"><em class="state'+o.c+'">'+o.status+'</em><b>'+esc(o.name)+'</b><small>'+esc(groups[o.group])+' · '+esc(o.begin||'미정')+' ~ '+esc(o.end||'미정')+' · '+(o.pos?distanceLabel(o.d)+(o.quality===2?' *':''):'위치 미확인')+'</small></button>').join('')+showMore(rows.length)
}
function openMarker(i){
 const item=reach.markers[i];if(!item)return;
 if(item.pos)map.setView(item.pos,14,{animate:false});
 if(reach.tab==='apply'){
   reach.notice=item;
   const b=area(parseFloat(item.units[0]?.[0]||item.r?.[16]?.ty?.[0]||''));
   if(item.quality===1&&b&&item.pos)requestBand(b)
 }
 else if(item.track!=null){pauseScope();selectLayer('철도');map.fitBounds(L.polyline(contextDB.projects[item.track][3]).getBounds(),{maxZoom:14});return}
 else reach.plan=item;
 renderScope();$('#scope').scrollTop=0
}

function plansPanel(){
 if(!atlas||!contextDB)return waitLab();
 const p=reach.p.pos;
 const tracks=contextDB.projects.map(([,name,stage,lines,date,url],track)=>{
   let pos,m=Infinity;
   for(const v of lines.flat())if(Array.isArray(v)&&Number.isFinite(v[0])){const d=gap(p,v);if(d<m){pos=v;m=d}}
   return {track,name,stage,date,d:m,pos,tag:'철도',c:2}
 }).filter(o=>o.pos);
 const actual=atlas.supply.rows.filter(v=>v[2]&&+v[2]>+meta.months.at(-1));
 const keyed=new Map(atlas.apply.rows.map(r=>[r[0],r]));
 const plans=actual.map(([id,address,month,size])=>{
   const r=keyed.get(id),pos=r?.[3]&&r[4]?[r[3],r[4]]:null;
   return {name:r?.[1]||address,stage:(size||'—')+'세대 · 입주 예정',address,date:ym(month),pos,d:pos?gap(p,pos):Infinity,tag:'입주 '+String(month).slice(2,4)+'년',c:1}
 }).filter(o=>!reach.year||+o.date.slice(0,4)===reach.year);
 const land=contextDB.points.filter(a=>a[0]==='택지').map(([,name,y,x,stage,address])=>({name,stage,address,pos:[y,x],tag:'택지',c:3,d:gap(p,[y,x])}));
 const rows=reach.markers=[...plans,...(reach.year?[]:[...tracks,...land])].filter(o=>clean([o.name,o.address,o.stage].join(' ')).includes(clean(reach.kw||''))).sort((a,b)=>a.d-b.d);
 const years=[...new Set(actual.map(r=>Math.floor(+r[2]/100)))].sort();
 if(reach.plan){const v=reach.plan;return button('planBack','‹ 개발 목록')+'<h2>'+esc(v.name)+'</h2><p>'+esc(v.address)+'</p>'+kv(esc(v.stage),esc(v.date||'일정 미확인'))+'<p class="rSmall">발표 내용은 지연·변경될 수 있습니다. '+(v.pos?'사업지 추정 위치입니다.':'지도 위치를 확인하지 못했습니다.')+'</p>'}
 return '<form class="rForm" id="noticeSearch"><input placeholder="사업명 또는 입주 주소 검색" value="'+esc(reach.kw||'')+'">'+button('findApply','검색',true)+'</form>'+selection('year',[[0,'철도 · 택지 · 입주 전체'],...years.map(y=>[y,y+'년 입주 예정'])],'사업 구분')+'<p class="rSmall">'+num(rows.length)+'건 · 기준점 거리순 · 계획·공사·운영 포함 · 철도는 노선 표본점까지의 거리입니다. 청약홈 공급 자료 중 위치가 없는 사업은 목록 하단에서 볼 수 있습니다.</p>'+
 rows.slice(0,reach.limit).map((o,i)=>'<button class="rApply" data-marker="'+i+'"><em>'+o.tag+'</em><b>'+esc(o.name)+'</b><small>'+esc(o.stage)+' · '+esc(o.date||'미정')+' · '+(o.pos?distanceLabel(o.d)+(o.quality===2?' *':''):'위치 미확인')+'</small></button>').join('')+showMore(rows.length)
}
document.addEventListener('click',e=>{
 const v=e.target.closest('button')?.dataset;if(!v)return;
 if(v.dest!=null){
  const i=+v.dest;commute=i<0?null:{times:routeTimes(i),n:atlas.stations[i][0],dest:{pos:atlas.stations[i].slice(1,3),n:atlas.stations[i][0]+'역'},timesByHome:new Map(),clock:trip.clock};
  trip.target=commute?.dest||null;trip.at=null;
  reach.maxTrip=commute?+$('#commuteMax').value:0;
  reach.sort=commute?'commute':'dist';closePop();
  if(reach.active)renderScope();else gradePanel()
 }
 if(v.profile!=null){profile=+v.profile;gradePanel()}
});

async function priceHistory(){
 const homes=reach.homes.slice(),p=reach.p,type=reach.type;
 if(!homes.length)return toast(reachKind()+' 단지가 있는 조건에서 이용하세요.');
 pop('생활권 '+reachKind()+' 가격 변화','<div id="trendBody" class="rDialog">지역별 거래 내역을 읽고 있습니다.</div>');
 const panel=$('#trendBody'),data=new Map();
 try{
   await Promise.all([...new Set(homes.map(h=>h.a[0]))].map(async k=>data.set(k,await requestArea(k))))
 }catch{panel.textContent='거래 내역 일부가 누락되어 비교를 보류했습니다.';return}
 if(!panel.isConnected)return;
 const months=meta.months.slice(type?-12:-36).map(Number);
 const groups=homes.map(h=>{
   const series=months.map(()=>[]);
   for(const r of data.get(h.a[0])[h.a[1]][type])if(area(r[1])===h.b){
      const i=months.indexOf(Math.floor(r[0]/100));if(i>=0)series[i].push(r[2])
   }
   return {h,series}
 });
 const frames=[];
 for(let i=11;i<months.length;i++){
   const rows=[];
   for(const {h,series} of groups){
     const current=series.slice(i-5,i+1).flat(),prev=series.slice(i-11,i-5).flat();
     if(current.length<3||prev.length<3)continue;
     const a=median(current),b=median(prev);
     rows.push({h,a,b,delta:(a/b-1)*100})
   }
   frames.push({i,rows,delta:rows.length?median(rows.map(r=>r.delta)):null})
 }
 let timer=null;
 panel.innerHTML='<p>'+esc(p.name)+' · 현재 검색된 '+homes.length+'개 단지에서 같은 전용면적대의 연속 두 반기를 비교합니다. 두 기간 모두 3건 이상인 단지만 포함합니다.</p><input id="trendRange" aria-label="비교 기준월" type="range" min="0" max="'+(frames.length-1)+'" value="'+(frames.length-1)+'" style="width:100%"><button id="playTrend">월별 재생</button><div id="trendRows"></div>';
 const input=$('#trendRange'),play=$('#playTrend'),node=$('#trendRows');
 const draw=()=>{
    const {i,rows,delta}=frames[+input.value];
    node.innerHTML='<div class="rNote">'+kv(ym(months[i-5])+' ~ '+ym(months[i]),rows.length+'곳')+kv('직전 6개월 대비 등락률 중앙값',delta==null?'표본 부족':rate(delta))+'</div><table class="rTable"><tr><th>단지</th><th>직전</th><th>최근</th><th>등락률</th></tr>'+rows.map(({h,a,b,delta})=>'<tr><th>'+esc(h.a[3])+' '+h.b+'㎡</th><td>'+short(b)+'</td><td>'+short(a)+'</td><td>'+rate(delta)+'</td></tr>').join('')+'</table><p>계약일과 완료월 기준입니다. 시점별 표본은 달라지며 층·방향 등 개별 거래의 차이가 반영될 수 있습니다.</p>'
 };
 const stop=()=>{clearInterval(timer);timer=null;play.textContent='월별 재생'};
 play.onclick=()=>{
    if(timer)return stop();
    if(+input.value===frames.length-1)input.value=0;
    draw();play.textContent='일시 정지';
    timer=setInterval(()=>{if(!panel.isConnected||+input.value>=frames.length-1)return stop();input.value=+input.value+1;draw()},850)
 };
 input.oninput=()=>{stop();draw()};draw()
}

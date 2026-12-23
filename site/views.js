'use strict';
function delta(item,period=state.week){
  const series=item[3+state.type],start=series.at(-period-1),end=series.at(-1);
  if(!start||!end)return null;
  return Math.round((end/start-1)*10000)/100
}
function pct(n){return n==null?'자료 없음':(n>0?'+':'')+n.toFixed(2)+'%'}
const rate=n=>'<b class="rate '+(n>0?'up':n<0?'dn':'')+'">'+pct(n)+'</b>';
let weeklyShapes=typeof borders==='undefined'?null:borders;
async function initSeries(encoded){
  const [dates,rows,shapes]=await unpack(encoded);
  if(dates.length!==meta.dates.length||dates.some((d,i)=>meta.dates[i]!==d)||
     rows.length!==meta.idx.length||rows.some(([s,r,k,a,b],i)=>s!==meta.idx[i][0]||r!==meta.idx[i][1]||
       k!==meta.idx[i][2]||a.length!==dates.length||b.length!==dates.length||(k===1&&!shapes[s])))throw Error('Weekly snapshot');
  meta.idx=rows;weeklyShapes=shapes
}
function renderMarket(){
  if(!weeklyShapes){
    const status=()=>$('#dashboard').innerHTML=dataStatus(['series'],'retrySeries');
    const pending=needData(['series']);
    status();
    pending.then(ok=>{if(state.tab==='market'){if(ok)renderMarket();else status()}});
    return
  }
  const week=state.week,idx=meta.idx,selected=idx[state.ix],dates=meta.dates;
  const provinces=idx.filter(r=>r[2]===1);
  const labels={'강원':[355,108],'경기':[280,165],'서울':[159,68,233,135],'인천':[103,143,211,145],'충남':[105,216,217,242],'세종':[182,287,251,238],'충북':[310,213],'대전':[310,295,271,262],'경북':[393,236],'대구':[468,280,377,312],'울산':[508,343,424,353],'부산':[487,412,416,389],'경남':[353,370],'전북':[238,337],'전남광주':[237,424],'제주':[301,570,201,578]};
  const max=Math.max(.01,...provinces.map(r=>Math.abs(delta(r)||0)));
  const fill=x=>x==null?'#d9dfe6':x===0?'#eaebed':(x>0?'rgba(248,96,93,':'rgba(56,122,246,')+(.18+.67*Math.sqrt(Math.abs(x)/max))+')';
  let shapes='',names='';
  for(const r of provinces){
    const name=r[0],v=delta(r),a=labels[name],id=idx.indexOf(r);
    shapes+='<path d="'+weeklyShapes[name]+'" data-prov="'+id+'" fill="'+fill(v)+'" stroke="white" stroke-width="1.3"/>';
    names+='<g data-prov="'+id+'" tabindex="0" role="button" aria-label="'+name+' '+pct(v)+'">'+(a.length===4?'<path d="M'+a[2]+','+a[3]+'L'+a[0]+','+a[1]+'" stroke="#8391a6" fill="none"/><circle cx="'+a[2]+'" cy="'+a[3]+'" r="3" fill="#44536b"/>':'')+'<rect x="'+(a[0]-36)+'" y="'+(a[1]-21)+'" width="72" height="45" rx="9" fill="'+(selected[0]===name?'#14294e':'white')+'"/><text x="'+a[0]+'" y="'+(a[1]-3)+'" fill="'+(selected[0]===name?'white':'#1d2f49')+'">'+name+'</text><text x="'+a[0]+'" y="'+(a[1]+15)+'" fill="'+(selected[0]===name?'white':v>0?'#d74246':v<0?'#2263d2':'#677281')+'">'+pct(v)+'</text></g>';
  }
  const rows=idx.filter(r=>state.province?r[2]===2&&r[0]===state.province:r[2]===1);
  rows.sort((a,b)=>delta(a)==null?1:delta(b)==null?-1:(state.desc?1:-1)*(delta(b)-delta(a)));
  const title=selected[2]===2?selected[0]+' '+selected[1]:selected[1];
  let html='<div class="frame"><div class="dashhead row"><div><h1>전국 아파트 등락률</h1><p>한국부동산원 주간 '+kind()+'가격지수 · '+dates.at(-1-week).replaceAll('-','.')+' → '+dates.at(-1).replaceAll('-','.')+'</p></div><div class="dashopts">'+tradeSwitch()+seg([[1,'1주'],[4,'4주'],[13,'13주'],[26,'26주'],[52,'52주']],week,'week')+'</div></div>';
  if(daysOld(dates.at(-1))>14)html+='<p class="rWarn">주간지수 기준일이 2주 이상 지났습니다. 표시된 기간의 변동률입니다.</p>';
  html+='<div class="indices">'+idx.slice(0,3).map((r,i)=>'<button data-index="'+i+'" class="'+(i===state.ix?'picked':'')+'">'+r[1]+rate(delta(r))+'</button>').join('')+'</div>';
  html+='<div class="marketgrid"><section class="box geo"><div class="row"><h2>시도별 '+kind()+' 동향</h2><div class="ramp">하락<i></i>상승</div></div><svg viewBox="42 10 528 604" class="country">'+shapes+names+'</svg><small>시도를 선택하면 아래 지역까지 비교할 수 있습니다.</small></section>';
  html+='<div class="rightpane"><section class="box"><div class="row"><h2>'+esc(title)+' '+kind()+'지수</h2>'+rate(delta(selected))+'</div><div class="subrow">최근 52주 지수 추이 · '+week+'주 등락률</div>';
  const line=selected[3+state.type];
  html+=plot(line,{format:v=>v.toFixed(2),dates:dates.map(s=>s.replaceAll('-','.')),unit:v=>'지수 '+v.toFixed(3)});
  if(selected[2])html+='<button class="more" data-search-index="'+state.ix+'">'+esc(title)+' 단지 찾기 '+icon('next',16)+'</button>';
  html+='</section><section class="box ranking"><div class="row"><select id="province" aria-label="비교 지역"><option value="">시도 전체</option>'+provinces.map(r=>'<option '+(state.province===r[0]?'selected':'')+'>'+r[0]+'</option>').join('')+'</select><button data-do="order">'+(state.desc?'높은 순 ↓':'낮은 순 ↑')+'</button></div><div class="ranklist">';
  html+=rows.map((r,i)=>'<button data-index="'+idx.indexOf(r)+'" class="item '+(selected===r?'highlight':'')+'"><span class="number">'+(delta(r)==null?'—':i+1)+'</span><b>'+r[1]+'</b>'+rate(delta(r))+'</button>').join('')||'<p class="blank">별도로 공표된 하위 지역이 없습니다.</p>';
  html+='</div></section></div></div><footer>자료가 있는 지역만 표시합니다. 비교 시점 지수가 없으면 등락률을 비워 둡니다. 지도 경계는 Natural Earth 지도를 단순화했으며 실제 행정 경계와 일부 다를 수 있습니다. <button data-do="info">출처와 계산법</button></footer></div>';
  $('#dashboard').innerHTML=html;
}
function renderDates(){
  const iso=d=>d.toISOString().slice(0,10),now=new Date(),today=new Date(Date.UTC(now.getFullYear(),now.getMonth(),now.getDate()));
  $('#dates').innerHTML='<div class="frame narrow"><div class="dashhead"><h1>날짜 계산기</h1><p>시작일과 종료일 사이의 일수를 확인하세요.</p></div><section class="box datetool"><label>시작일<input id="first" type="date" value="'+iso(today)+'"></label><label>종료일<input id="last" type="date" value="'+iso(new Date(+today+8640000000))+'"></label><output id="total"></output></section><button class="more" data-do="map">아파트 지도로 돌아가기 '+icon('next')+'</button></div>';
  const calc=()=>{const days=($('#last').valueAsNumber-$('#first').valueAsNumber)/86400000;$('#total').textContent=!isFinite(days)?'날짜를 선택해 주세요.':days<0?'종료일이 시작일보다 빠릅니다.':num(days)+'일 차이 · 양 끝 날짜 포함 '+num(days+1)+'일'};
  $('#first').oninput=$('#last').oninput=calc;calc()
}
function info(){
  const t=meta.totals,m=meta.months,dates=window.bodaVersions?.dates;
  const checked=key=>{
    const day=dates?.checked?.[key];
    if(!day)return '';
    return day==='unknown'?' · 최신 여부 미확인':day==='pending'?' · 새 자료 반영 대기':' · '+esc(day.slice(5).replace('-','.'))+' 확인'
  };
  const timeline='<h3>자료별 기준일</h3><div class="dataDates">'+
    kv('매매·전세 최근 집계',esc(meta.feed?.asof||'미수록'))+
    kv('순위·전망 기준월',asOf())+kv('전국 주간지수',esc(meta.dates.at(-1)))+
    (dates?kv('보행로',ymd(dates.walk))+kv('평일 철도 · 노선별 기준일',esc(dates.rail.join(' ~ ')||'미확인'))+(dates.seoul?kv('서울교통공사 시간표',esc(dates.seoul)+checked('seoul')):'')+kv('청약 공고 취합',esc(dates.notices||'미확인'))+kv('상가·음식점',ym(dates.shops)+checked('shops'))+kv('미분양',ym(dates.unsold))+kv('인구 이동',ym(dates.migration))+kv('고용',esc(dates.jobs))+kv('공급 자료 수집',esc(dates.supply)):'')+
    '</div><p>실거래는 계약일로 표시합니다. 신고 지연과 정정·해제로 건수나 가격이 달라질 수 있습니다. 상가 영업 여부와 청약 일정은 원문도 확인해 주세요.</p>';
  pop('데이터 안내','<article>'+timeline+'<h3>생활권 자료</h3><p>좌표 추정 가능 '+num(meta.totals.geo1)+' / '+num(all.length)+'개 단지 · 행정구역 중심만 확인된 곳은 정밀 검색에서 제외합니다. 주소·건물·지번으로 추정한 중심점은 단지 입구와 다를 수 있습니다. 위치 미확인 단지에 직접 지정한 위치는 이 브라우저에만 저장됩니다. 지번 좌표 일부는 <a href="https://github.com/gisman/geocoder-kr" target="_blank" rel="noopener">gisman / geocoder-kr</a> 공개 주소 DB를 대조·변환했습니다. <a href="https://creativecommons.org/licenses/by-nc/4.0/deed.ko" target="_blank" rel="noopener">CC BY-NC 4.0 · 비영리</a></p><h3>도보와 대중교통</h3><p>보행망은 © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap 기여자</a> 자료를 <a href="https://download.geofabrik.de/asia/south-korea.html" target="_blank" rel="noopener">Geofabrik</a>에서 받아 가공한 자료입니다. '+(dates?ymd(dates.walk):'2026.12.20')+' 기준 · ODbL 1.0. 도시철도 노선과 시각은 <a href="https://data.kric.go.kr/rips/M_01_01/detail.do?id=900" target="_blank" rel="noopener">국가철도공단 열차 운행정보</a>와 <a href="https://www.data.go.kr/data/15098251/fileData.do" target="_blank" rel="noopener">서울교통공사 열차운행시각표</a>에서 노선별로 확인한 자료입니다. 평일 철도 시간은 노선별 기준일을 확인하세요. 휴일과 실시간 지연은 계산에서 제외합니다. <a href="https://www.data.go.kr/data/15098530/openapi.do" target="_blank" rel="noopener">국토부 TAGO 버스도착정보</a>는 요청한 정류장만 조회합니다. 버스 도착 예정 시간은 통근 계산에 포함하지 않습니다.</p><p> 정류장 위치는 2026.11.09, 통학구역 연결은 2026.09.20, 상가정보는 '+(dates?ym(dates.shops):'2026.09')+' 기준입니다.</p><p>청약홈 공고 '+(dates?num(dates.count)+'건':linked.home.date?num(Object.keys(linked.home.rows).length)+'건':reach.supplyFailed?'파일 오류':'불러오는 중')+' · '+esc(dates?.notices||linked.home.date||'공개 자료 기준')+' · <a href="https://www.data.go.kr/data/15098529/openapi.do" target="_blank" rel="noopener">국토부 TAGO</a> '+num(dates?.lines[0]??linked.lineCounts?.[0]??linesNow().length)+'개 노선 · 경유지 '+num(dates?.lines[1]??linked.lineCounts?.[1]??Object.keys(linked.tago?.paths||{}).length)+'개 노선.  공고 유형별 기준일은 청약 탭에서 확인하세요. 입지 점수는 수록 범위에서만 계산합니다. 지도 길, 이동 시간, 통학구역은 참고용입니다.</p><p><a target="_blank" rel="noopener" href="https://www.data.go.kr/data/15098547/openapi.do">청약홈</a> · <a target="_blank" rel="noopener" href="https://www.data.go.kr/data/15142030/openapi.do">버스노선</a> · <a href="https://www.data.go.kr/data/15067528/fileData.do" target="_blank" rel="noopener">정류장 위치</a> · <a href="https://www.data.go.kr/data/15083033/fileData.do" target="_blank" rel="noopener">상가정보</a></p><h3>자료 확인</h3><p>'+sourceLabel()+(meta.reused?.length?'<br>일부 통계는 이전 자료를 사용했습니다. '+esc(meta.reused.join(' · '))+'<br>주간지수 기준일 '+esc(meta.dates.at(-1))+'<br>':'')+' <a href="https://rt.molit.go.kr/pt/gis/gis.do" target="_blank" rel="noopener">실거래가 공개시스템 ↗</a></p><button data-do="method">가격 전망 기준 및 검증 오차 보기</button><h3>단지별 실거래</h3><p>국토교통부 아파트 <a href="https://www.data.go.kr/data/15126468/openapi.do" target="_blank" rel="noopener">매매</a> '+ym(m[0])+' – '+ym(m.at(-1))+' · '+num(t.molit)+'건<br><a href="https://www.data.go.kr/data/15126474/openapi.do" target="_blank" rel="noopener">전세</a> '+ym(m.at(-12))+' – '+ym(m.at(-1))+' · '+num(t.rent)+'건</p><p>'+esc(meta.built)+' 기준 <a target="_blank" rel="noopener" href="https://github.com/sdgunno1/youngkkeulNoNo/tree/'+encodeURIComponent(meta.mirror)+'/input">영끌노노 공개자료 모음</a>을 기초로 계약일 기준으로 집계했습니다. 해제 신고된 매매와 월세가 있는 임대차를 제외했습니다. 신고 지연·해제·누락으로 건수가 달라질 수 있습니다. 공식 신고일 기준 거래통계와 차이가 있습니다.</p><p>매매·전세 중 한 건 이상이 수록된 '+num(all.length)+'개 단지입니다. 84㎡대는 전용 84㎡ 이상 85㎡ 미만입니다. 최근가는 선택 면적의 마지막 계약 금액이며 같은 날 여러 건이면 첫 건을 씁니다. 거래량과 중앙값은 선택 기간 기준입니다. 점선은 거래 공백을 표시합니다.</p><h3>지도와 필터</h3><p>단지명과 위치를 연결한 '+num(t.geo1)+'곳을 지도에 표시합니다. 나머지는 읍면동 또는 시군구 중심으로 이동합니다. 모두 추정 위치이므로 주소를 눌러 확인해 주세요. 겹치는 표시는 거래량이 많은 단지를 우선합니다. 실거래 지도 필터는 마지막 계약 한 건에 적용하고 전망 지도에서는 예상 중앙값을 사용합니다. 전체 면적에서는 단지 전체, 특정 면적대에서는 해당 면적대의 12개월 거래량을 봅니다. 특정 면적대 지도에는 최근 12개월 이내 거래가 있는 주변 단지를 표시합니다. 준공 연수는 자료 마지막 연도에서 건축 연도를 뺍니다.</p><p>단지 위치 데이터 © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> · <a href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noopener">ODbL 1.0</a> · <button data-do="geoexport">위치 자료 내려받기</button>. 배경지도 OpenFreeMap, OpenMapTiles · 시도 경계 Natural Earth.</p><h3>단지 주변 상권</h3><p><a href="https://www.data.go.kr/data/15083033/fileData.do" target="_blank" rel="noopener">소상공인시장진흥공단 상가(상권)정보</a> '+(dates?ym(dates.shops):ym(shops.index?.period||atlas?.period||'202609'))+' 기준 15개 업종입니다. 분기 자료가 새로 나오면 검증 후 반영합니다. 카페·빵과 디저트·주점은 음식점과 구분했습니다. 거리와 업체 수는 기준점에서 직선거리로 계산하며 실제 영업 여부가 다를 수 있습니다.</p><h3>전국 아파트 가격지수</h3><p><a href="https://www.reb.or.kr/r-one/portal/bbs/rpt/selectBulletinPage.do?bbsCd=RPT&seq=3140" target="_blank" rel="noopener">한국부동산원 주간아파트가격동향조사</a> '+meta.dates.at(-1)+' 기준. 선택 시점과 이전 지수의 비율에서 1을 빼고 100을 곱했습니다. 행정구역 개편 전후 비교에 유의하세요. 지수 등락률은 단지별 거래가격 변화와 다를 수 있습니다.</p><p>공개 통계 기반 참고용입니다. 호가와 감정평가액은 제공하지 않습니다. 관심 단지는 이 브라우저에만 저장됩니다.</p></article>')
}
function changeType(t){
  state.type=t;if(browse.movement&&browse.active&&!mapShifts[t])showMapShift();state.limit=8;state.panel='actual';if(state.metric==='forecast')state.metric='price';
  if(t)state.period=Math.min(12,state.period);
  if(state.tab==='map'){if(records)renderDetail();drawFilters();drawMarkers()}
  else if(state.tab==='market')renderMarket();else if(state.tab==='rank')renderRank();
  setHash()
}
function jumpMarket(i,drill){
  const r=meta.idx[i];
  state.ix=i;
  if(drill)state.province=r[2]?r[0]:'';
  setTab('market')
}
function save(){toggleStar(chosen);renderDetail()}
function toggleStar(a){
  const key=a[2],found=favorites.includes(key);if(!found)markSeen(a);
  favorites=found?favorites.filter(x=>x!==key):[key,...favorites];
  try{localStorage.setItem('boda-star-v1',JSON.stringify(favorites));toast(found?'관심 단지에서 삭제했습니다.':'관심 단지에 저장했습니다.')}catch{toast('브라우저 저장이 제한되어 현재 화면에서만 유지됩니다.')}
  alerts=alerts.filter(v=>favorites.includes(v.a[2]));updateBadge()
}
function searchFor(q){
  setTab('map');$('#query').value=q;$('#query').focus();showResults()
}
const serviceList=[['map','tower','부동산','아파트 지도 · 전국 등락률 · 가격과 전망 순위'],['dates','calendar','생활 도구','날짜 계산기']];
const commands={
  deals:()=>$('#detail .deals')?.scrollIntoView({block:'start'}),
  comparison:()=>{
    const rows=records[state.type],last=rows.find(r=>state.size===null||area(r[1])===state.size);
    const prev=rows.find(r=>r[1]===last[1]&&r[0]<last[0]);
    pop('동일 면적 실거래 비교','<article><h3>'+esc(chosen[3])+' · '+last[1]+'㎡</h3><table><thead><tr><th>계약일</th><th>층</th><th>'+kind()+'가</th></tr></thead><tbody>'+[last,prev].map(r=>'<tr><td>'+ymd(r[0])+'</td><td>'+r[3]+'층</td><td>'+money(r[2])+'원</td></tr>').join('')+'</tbody></table><p>전용면적이 같은 거래 중 직전 계약일과 비교합니다. 같은 날짜에 여러 건이면 첫 거래를 사용합니다. 층이나 향, 내부 상태가 다를 수 있습니다.</p></article>')
  },
  map:()=>state.tab==='map'?showBrowse():setTab('map'),rank:()=>setTab('rank'),market:()=>setTab('market'),dates:()=>setTab('dates'),
  close:closePop,star:save,info,center:()=>reach.active?doReach('recenter'):browse.active?map.setView(here(),narrowScreen.matches?13:15):center(),plus:()=>map.zoomIn(),minus:()=>map.zoomOut(),
  clear:()=>{$('#query').value='';$('#query').focus();showResults()},
  reset:()=>{state.budget=state.area=state.age=0;browse.band=state.size=null;if(records)renderDetail();drawFilters();drawMarkers()},
  more:()=>{state.limit+=40;renderDetail()},
  order:()=>{state.desc=!state.desc;renderMarket()},
  saved:()=>pop('관심 단지',favorites.map(k=>aptButton(byKey.get(k))).join('')||'<p class="blank">단지 이름 옆의 별을 누르면<br>여기에서 다시 볼 수 있어요.</p>'),
  services:()=>pop('보다 서비스',serviceList.map(([tab,i,title,desc])=>'<button class="item" data-do="'+tab+'">'+icon(i,24)+'<span class="itemtext"><b>'+title+'</b><small>'+desc+'</small></span>'+icon('next')+'</button>').join('')),
  share:async()=>{try{await navigator.clipboard.writeText(location.href);toast(location.protocol==='file:'?'이 PC에서 열리는 단지 주소를 복사했습니다.':'단지 링크를 복사했습니다.')}catch{pop('단지 링크','<input aria-label="단지 링크" readonly value="'+esc(location.href)+'" style="width:100%">')}},
  geoexport:()=>{
    const data=all.map(a=>[a[2],a[3],addr(a),a[7],a[8],['시군구','단지 추정','읍면동'][a[9]]]);
    const link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob([JSON.stringify({license:'© OpenStreetMap contributors, ODbL 1.0',columns:['단지코드','이름','주소','위도','경도','정밀도'],data})],{type:'application/json'}));
    link.download='boda-positions-odbl.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000)
  }
};
document.addEventListener('click',e=>{
  const el=e.target.closest('button,[data-prov]');if(!el||!meta)return;
  const d=el.dataset;
  if(d.do)return commands[d.do]?.();
  if(d.apt!=null)return selectApt(all[+d.apt]);
  if(d.type!=null){league.page=1;return changeType(+d.type)}
  if(d.metric==='forecast')return openProjection();
  if(d.metric){state.metric=d.metric;state.panel=d.metric==='forecast'?'estimate':'actual';if(records)renderDetail();$('#detail').scrollTop=0;drawMarkers();drawFilters()}
  if(d.period){state.period=+d.period;state.limit=8;renderDetail()}
  if(d.mapH!=null){chooseHorizon(+d.mapH);drawFilters();drawMarkers();if(records)renderDetail();setHash()}
  if(d.size!=null){state.size=d.size===''?null:+d.size;state.limit=8;renderDetail();drawMarkers()}
  if(d.q)searchFor(d.q);
  if(d.week){state.week=+d.week;renderMarket()}
  
  if(d.prov!=null)jumpMarket(+d.prov,true);
  if(d.jump!=null){state.week=4;jumpMarket(+d.jump,true)}
  if(d.index!=null)jumpMarket(+d.index,meta.idx[+d.index][2]!==2);
  if(d.searchIndex!=null){const r=meta.idx[+d.searchIndex];searchFor(r[0]+(r[2]===2?' '+r[1]:''))}
});
document.addEventListener('keydown',e=>{
  if(['Enter',' '].includes(e.key)&&e.target.hasAttribute('data-prov')){e.preventDefault();jumpMarket(+e.target.dataset.prov,true)}
});
document.addEventListener('change',e=>{
  const t=e.target;
  if(t.dataset.filter){
    if(t.dataset.filter==='area'){
      browse.band=state.size=t.value.startsWith('b')?+t.value.slice(1):null;
      state.area=state.size?0:+t.value;
      if(state.size)requestBand(state.size);
      if(records)renderDetail()
    }else{state[t.dataset.filter]=+t.value;if(records&&state.panel==='actual')renderDetail()}
    drawFilters();drawMarkers()
  }
  if(t.id==='size'||t.id==='tableSize'){state.size=t.value===''?null:+t.value;state.limit=8;renderDetail();drawMarkers()}
  if(t.id==='province'){state.province=t.value;state.ix=t.value?meta.idx.findIndex(r=>r[2]===1&&r[0]===t.value):0;renderMarket()}
  
});
$('#popup').onclick=e=>{if(e.target===$('#popup'))closePop()};

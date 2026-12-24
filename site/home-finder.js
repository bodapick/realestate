'use strict';
// In a source checkout, use the same datasets already decoded by the offline page.
async function rawFit(k){
  for(let n=0;n<200&&(!readyLab()||meta.feed&&!rolling);n++)await new Promise(r=>setTimeout(r,60));
  if(!readyLab()||meta.feed&&!rolling)throw Error('Offline snapshot');
  if(k==='fitPlaces'){
    const {stations,edges}=atlas,rail=new Map(stations.map((r,i)=>[r.slice(1,3).join(),i])),schools=[];
    const places=all.map(a=>{
      const n=contextDB.nearby[a.id];if(!n||a[9]!==1)return null;
      const school=n[1]?schools.push(n[1].slice(1,4))-1:null;
      return [locationGrade(a)?.total,rail.get(n[0]?.slice(2,4).join()),n[0]?.[0],school,n[1]?.[0],n[4]?.[0],n[2]?.[0],n[3]?.[0]]
    });
    return {stations,edges,schools,places,tests:Object.fromEntries(Object.entries(stats.audit).map(([k,r])=>[k,r.by[12]])),history:Object.fromEntries(Object.entries(stats.audit).map(([k,r])=>[k,r.history.at(-1)]))}
  }
  const type=+(k==='fitRent'),rows=[];
  for(const [id,t,b,day,size,price,,v] of (meta.feed?rolling:stats).rank){
    if(t!==type||b<0||!v||meta.feed?.skipped.includes(all[id][0]))continue;
    const r=getRow(id,b),q=peer(all[id],b);
    rows.push([id,b,size,v[0],v[1],day,price,v[4],t?null:prediction(r)?.[3],r?.[7]?.[0],q?.[4],q?.[5]])
  }
  return {rows}
}

homeSearch=(()=>{
  const initial=()=>({type:0,province:'',code:'',town:'',cap:'',basis:'both',minSize:'',unit:'py',age:0,
    school:0,station:0,shop:0,work:'',dest:-1,max:60,time:'08:00',minCount:3,cheap:false,growth:false,
    known:false,verified:false,sort:'best',focus:'balance'});
  const queryKey='last-search-v1';
  let f=initial(),data,source,loaded=-1,results=[],shown=12,seq=0,backId,searchScroll=0,view='form',viewMap,editing=false;
  const stationLabels=new Map();
  let lineTimes,stationKey=-1,routeVersion=0,checking=false;
  const checks=new Map(),startKey=a=>[a[2],f.dest,f.time].join('|');
  const railName=i=>i>=0&&data?.stations[i]?data.stations[i][0].replace(/역$/,'')+'역':'';
  const choices=(list,value)=>list.map(([id,label])=>`<option value="${esc(id)}"${String(id)===String(value)?' selected':''}>${esc(label)}</option>`).join('');
  const select=(key,name,opts)=>`<label><span>${name}</span><select name="${key}">${choices(opts,f[key])}</select></label>`;
  const step=(key,opts)=>`<div class="mfSteps">${opts.map(([value,text])=>`<button type="button" data-set="${key}" data-val="${value}" aria-pressed="${value===f[key]}">${text}</button>`).join('')}</div>`;
  const tick=(key,title)=>`<label class="mfCheck"><input type="checkbox" name="${key}"${f[key]?' checked':''}>${title}</label>`;
  const btn=(key,text,cls='')=>`<button type="button" class="${cls}" data-fit="${key}">${text}</button>`;
  const field=(name,title,unit,max,step='1')=>`<label><span>${title}</span><span class="mfInput"><input type="number" min="0" max="${max}" step="${step}" name="${name}" value="${esc(f[name])}" inputmode="decimal" placeholder="제한 없음">${unit}</span></label>`;
  const footMin=m=>m==null?null:Math.max(1,Math.ceil(1.25*m/72));
  const walk=m=>m!=null?'약 '+m+'분':'미확인';
  const speedOpts=[[0,'제한 없음'],[5,'도보 5분'],[10,'도보 10분'],[15,'도보 15분'],[20,'도보 20분']];
  function filters(){
    const prov=[...new Set(Object.values(meta.places).map(r=>r[0]))].sort(KRsort);
    const districts=Object.entries(meta.places).filter(([k,r])=>r[0]===f.province).map(([k,r])=>[k,r[1]]).sort((a,b)=>KRsort(a[1],b[1]));
    const towns=[...new Set((byDistrict.get(f.code)||[]).map(a=>a[4]))].sort(KRsort);
    const lease=!!f.type;
    return `<form id="matchForm">
      <div class="mfTop"><h1>내 조건에 맞는 아파트</h1>${btn('reset','초기화')}</div>
      <div class="mfChoices">${step('type',[[0,'매매'],[1,'전세']])}
      ${btn('restore','불러오기','mfSub')}${btn('save','조건 저장','mfSub')}</div>
      <div class="mfFields">${select('province','지역',[['','전국'],...prov.map(k=>[k,k])])}
      ${select('code','시군구',[['','전체'],...districts])}
      ${f.code?select('town','읍면동',[['','전체'],...towns.map(k=>[k,k])]):''}</div>
      <div class="mfFields">${field('cap',lease?'보증금 상한':'예산 상한','억 원',9999,'0.0001')}
      ${select('basis','가격 기준',[['both','최근가와 중앙값 모두'],['mid','6개월 중앙값'],['latest','최근 실거래가']])}</div>
      <div class="mfChoices mfQuick">${[3,5,7,10,15].map(x=>btn('budget'+x,x+'억')).join('')}</div>
      <div class="mfFields">${field('minSize','최소 크기',f.unit==='py'?'평':'㎡',500)}
      ${select('unit','면적 기준',[['py','공급 평형'],['m','전용 ㎡대']])}
      ${select('age','준공 연수',[[0,'전체'],...[5,10,15,20,25,30].map(n=>[n,n+'년 내'])])}</div>
      ${f.unit==='py'?tick('known','공고·면적표와 대장 산출 평형만 보기'):''}
      <div class="mfFields"><label class="mfWork"><span>출근할 역</span><input id="mfWork" name="work" autocomplete="off" type="search" maxlength="40" placeholder="예) 강남역" value="${esc(f.work)}"><div id="mfStops"></div></label>
      ${select('max','편도 시간', [20,30,40,45,50,60,75,90,120].map(x=>[x,x+'분 이내']))}</div>
      <div class="mfFields">${select('school','초등학교',speedOpts)}${select('station','철도역',speedOpts)}${select('shop','생활 상점',speedOpts)}</div>
      ${lease?'':`<div class="mfChoices">${tick('cheap','저평가 엄선')}

      ${tick('growth','1년 상승 전망')}</div>`}
      <details class="mfAdvanced" ${f.focus!=='balance'||f.minCount!==3||f.verified?'open':''}><summary>추천 기준 · 최소 거래량${lease?'':' · 전망 검증'}</summary>
      ${lease?'':tick('verified','지역 검증에서 보합보다 정확한 곳만')}
      <div class="mfFields">${select('focus','중요한 조건',[['balance','균형 있게'],['commute','교통 우선'],['family','통학 우선'],['price','가격 우선']])}
      ${select('minCount','6개월 거래',[[1,'1건 이상'],[3,'3건 이상'],[5,'5건 이상'],[10,'10건 이상']])}</div></details>
      <div id="mfProblem" role="alert"></div>
      <div class="mfSubmit"><button type="submit" class="mfPrimary">조건에 맞는 아파트 찾기 ${icon('search',17)}</button></div>
      <p class="mfFine">최근 6개월 신고 거래로 찾습니다. 매물 호가와 다를 수 있어요. ‘약’ 평형과 이동 시간은 추정치입니다. 가까운 초등학교와 실제 배정 학교는 다를 수 있습니다.</p>
    </form>`
  }
  function stationHits(){
    const q=clean(f.work).replace(/역$/,'');
    if(!q||!data)return [];
    return data.stations.map(([name],i)=>[clean(name).replace(/역$/,''),i])
      .filter(([name])=>name.includes(q)).sort(([a],[b])=>Number(b===q)-Number(a===q)||a.length-b.length).slice(0,9)
  }
  function suggestions(){
    const box=$('#mfStops');if(!box)return;
    if(!f.work.trim()||f.dest>=0){box.innerHTML='';return}
    box.innerHTML=!data?'<p>역 찾는 중…</p>':stationHits().map(([name,i])=>{
      const [n,y,x]=data.stations[i];
      if(!stationLabels.has(i))stationLabels.set(i,all.reduce((best,a)=>{const d=(a[7]-y)**2+(a[8]-x)**2;return d<best.d?{a,d}:best},{d:Infinity}).a);
      const nearest=stationLabels.get(i);
      return btn('stop'+i,esc(railName(i))+' <small>'+esc(region(nearest))+'</small>')
    }).join('')||'<p>일치하는 철도역이 없습니다.</p>'
  }
  function panel(){
    $('#dashboard').innerHTML=`<div class="mfFrame"><div id="mfSide">${filters()}</div>
     <section id="matchResults" aria-label="맞춤 아파트 검색 결과"></section></div>`;
    $('.mfFrame').dataset.view=view;
    suggestions()
  }
  function explain(){
    return `<details class="mfExplain"><summary>가격과 추천 순위는 어떻게 정하나요?</summary>
    <p>최근 6개월 동일 전용면적대의 실거래를 비교합니다. ‘모두’는 최근 계약 한 건과 중앙값이 둘 다 예산 안에 있어야 합니다. 한 단지는 조건을 통과한 면적 중 점수가 높은 하나만 표시합니다. 거래량이 같고 점수도 같으면 저렴한 쪽을 먼저 보여요.</p>
    <p>예산 여유, 거래량, 생활 접근성, 교통, 통학, 매매의 경우 주변 대비 가격과 1년 미래 가치까지 비교합니다. 사용자가 고른 우선 조건은 2배로 반영합니다. 확인되지 않은 점수는 가산하지 않고, 필수 조건이 미확인인 단지는 제외합니다. 표본이 적은 경우 급변할 수 있습니다.</p>
    <p>기본 배점은 생활 25, 교통 20, 통학 15, 거래량 10입니다. 예산을 정하면 여유 20, 매매는 미래 가치 15와 주변 대비 가격 10을 추가한 뒤 100점으로 환산합니다. 점수는 조건을 통과한 후보끼리 정렬하는 데 씁니다.</p><p>지역 검증은 1년 전망을 최소 3개 시점, 200건 이상 확인한 시군구에서 중앙 절대오차율이 현재 가격 유지 가정보다 낮은 경우입니다. 과거 검증 기준이며 특정 단지의 성과는 다릅니다.</p><p>전망·주변 비교는 ${asOf()}까지 완료 월 기준입니다. 저평가 엄선은 비교 표본 기준을 통과하고 주변 대비 보정 가격이 낮은 단지입니다. 1년 상승 전망은 계산상 0% 초과이며 실제 수익을 보장하지 않습니다.</p>
    <p>대장 산출은 건축물대장에 기재된 전용면적과 주거 공용면적을 더한 값으로 실제와 다를 수 있습니다. 공고와 단지 면적표를 우선합니다. 범위로 표시되는 경우에는 가장 작은 평형이 최소 조건을 충족해야 합니다. ‘약’은 청약홈의 전용 5㎡ 구간별 공급 비율 중앙값으로 추정한 평형입니다. 전용 ㎡대는 소수점 아래를 버립니다. 평형은 최근 거래에 해당하는 값이며 같은 면적대의 다른 거래는 평형이 다를 수 있습니다.</p><p>${unitDate()}</p>
    <p>도보는 단지 위치부터 시설까지 직선거리 × 1.25를 분당 72m로 계산합니다. 역까지 도보 후 철도 거리(분당 530m), 정차 45초, 환승 6분을 합산하며 대기와 직장까지의 추가 이동은 제외합니다. 버스는 포함하지 않습니다. 개별 경로 확인은 보행망과 평일 운행표를 사용합니다.</p></details>`
  }
  async function load(){
    const type=f.type,id=++seq;
    try{
      const pair=await Promise.all([getFit('fitPlaces'),getFit(fitKey(type))]);
      if(state.tab!=='match'||id!==seq||f.type!==type)return false;
      [data,source]=pair;loaded=type;suggestions();return true
    }catch(err){
      if(id===seq&&state.tab==='match'){
        $('#matchResults').innerHTML=dataStatusFallback();
        if($('#mfProblem'))$('#mfProblem').innerHTML='자료를 불러오지 못했습니다. '+btn('retry','다시 시도')
      }
      return false
    }
  }
  function travelEstimate(a,p){
    if(f.dest<0||!data)return null;
    const dest=data.stations[f.dest].slice(1,3);
    if(a[9]!==1)return null;
    const distance=coordMeters([a[7],a[8]],dest);
    const direct=distance<2000?footMin(distance):Infinity;
    const station=p?.[1]!=null&&data.stations[p[1]];
    const rail=station&&p[2]<=2000?lineTimes?.get(station.slice(1,3).join()):null;
    const value=Math.min(direct,rail==null?Infinity:Math.ceil(rail+footMin(p[2])));
    return Number.isFinite(value)?value:null
  }
  function valueScore(row,a,place){
    const loc=place?.[0],history=data.history[a[0]];
    if(loc==null||row[8]==null||!row[9]||!history)return null;
    const change=row[8]/100;
    const price=50+25*Math.tanh(change/10)+25*Math.tanh((change-regionalChange(history,1))/2);
    return Math.round(10*(.71*(.8*price+.2*100*row[9]/(row[9]+10))+.29*loc))/10
  }
  const limit=(value,max)=>!max||value!=null&&value<=max;
  const selectedPrice=r=>f.basis==='latest'?r[6]:r[4];
  const points=(v,m)=>v==null?0:Math.max(0,100-100*v/m);
  function reliable(a){
    const t=data.tests[a[0]];
    return t&&sufficientTest(t)&&t[1]<t[2]
  }
  function search(){
    if(stationKey!==f.dest){stationKey=f.dest;lineTimes=f.dest<0?null:routeTimes(f.dest,data)}
    const filterSupply=f.unit==='py'&&(f.known||+f.minSize>0);
    const candidates=new Map(),cap=Math.round(+f.cap*10000),year=Number((meta.feed?.months.at(-1)||meta.months.at(-1)).slice(0,4));
    const yearMin=year-f.age,bonus=key=>f.focus===key?2:1;
    const commuteW=20*bonus('commute'),familyW=15*bonus('family'),costW=(cap?20:0)*bonus('price');
    const sum=25+commuteW+familyW+costW+10+(f.type?0:25);
    for(const r of source.rows){
      const [i,b,size,n,mid,day,last]=r,a=all[i];
      if(f.code&&a[0]!==f.code||f.town&&a[4]!==f.town||f.province&&meta.places[a[0]][0]!==f.province||
        f.age&&(!a[6]||a[6]<yearMin||a[6]>year)||n<f.minCount)continue;
      const price=selectedPrice(r),cost=f.basis==='both'?Math.max(mid,last):price;
      if(cap&&cost>cap||f.unit==='m'&&b<+f.minSize)continue;
      if(!f.type&&(f.cheap&&(!r[11]||!(r[10]<0))||f.growth&&!(r[8]>0)))continue;
      if(!f.type&&f.verified&&!reliable(a))continue;
      const p=data.places[i],school=footMin(p?.[4]),station=footMin(p?.[2]),shop=footMin(p?.[5]);
      if(!limit(school,f.school)||!limit(station,f.station)||!limit(shop,f.shop))continue;
      // Most national searches do not filter by gross area. In those
      // searches resolve supply only when a result card becomes visible.
      const unit=filterSupply?unitInfo(a,size,false,r.ledger):null;
      if(unit&&(f.known&&!unit.known||+f.minSize>0&&(!unit.low||unit.low<+f.minSize)))continue;
      const trip=travelEstimate(a,p);
      if(f.dest>=0&&!limit(trip,f.max))continue;
      const value=f.type?null:valueScore(r,a,p);
      const gain=r[10]==null||!r[11]?0:clampScore(50-r[10]/20);
      const score=Math.round(((p?.[0]??0)*25+points(school,30)*familyW+
        (f.dest>=0?points(trip,f.max*1.5):points(station,35))*commuteW+
        (cap?clampScore((cap-cost)*200/cap)*costW:0)+100*n/(n+6)*10+(f.type?0:(value??0)*15+gain*10))/sum);
      const prev=candidates.get(i);
      if(!prev||score>prev.score||score===prev.score&&(n>prev.r[3]||n===prev.r[3]&&price<prev.price)){
        candidates.set(i,{a,r,p,price,cost,score,school,station,shop,trip,unit,value})
      }
    }
    results=[...candidates.values()];sortRows()
  }
  function sortRows(){
    const key=h=>f.sort==='low'?h.price:f.sort==='near'?h.trip??Infinity:f.sort==='school'?h.school??Infinity:
      f.sort==='value'?-(h.value??-1):f.sort==='date'?-h.r[5]:-h.score;
    results.sort((a,b)=>key(a)-key(b)||b.score-a.score||b.r[3]-a.r[3]||a.price-b.price||a.a.id-b.a.id)
  }
  function criteria(){
    return [f.type?'전세':'매매',f.town||meta.places[f.code]?.[1]||f.province||'전국',+f.cap>0&&f.cap+'억 이하',
      +f.minSize>0&&f.minSize+(f.unit==='py'?'평':'㎡')+' 이상',f.age>0&&f.age+'년 내',f.dest>=0&&railName(f.dest)+' '+f.max+'분',
      f.station>0&&'역 '+f.station+'분',f.school>0&&'초등 '+f.school+'분',f.shop>0&&'상점 '+f.shop+'분',
      f.known&&f.unit==='py'&&'비율 추정 제외',!f.type&&f.cheap&&'저평가',!f.type&&f.growth&&'상승 전망',!f.type&&f.verified&&'지역 검증'].filter(Boolean).join(' · ')
  }
  let options=[];
  function alternatives(){
    options=[];
    const add=(update,label)=>{
      const original=f,previous=results;
      f={...f,...update};search();
      if(results.length){
        if(update.cap===''){
          const price=Math.ceil(results.reduce((v,r)=>Math.min(v,r.cost),Infinity)/1000)/10;
          update={cap:String(price)};label='예산 '+price+'억으로';
          f.cap=update.cap;search()
        }
        options.push({update,label,count:results.length})
      }
      f=original;results=previous
    };
    if(+f.cap)add({cap:''},'예산');
    if(f.dest>=0&&f.max<120){
      const max=[30,40,45,50,60,75,90,120].find(v=>v>f.max);
      add({max},'출근 '+max+'분으로')
    }
    if(+f.minSize>5){const n=+f.minSize-5;add({minSize:String(n)},'최소 '+n+(f.unit==='py'?'평':'㎡')+'으로')}
    if(f.age)add({age:0},'준공 연수 제한 없이');
    if(f.school&&f.school<20)add({school:f.school+5},'초등학교 '+(f.school+5)+'분으로');
    if(f.cheap&&!f.type)add({cheap:false},'저평가 제한 없이');
    if(f.verified&&!f.type)add({verified:false},'지역 검증 제한 없이');
    if(f.growth&&!f.type)add({growth:false},'전망 제한 없이');
    if(f.known&&f.unit==='py')add({known:false},'비율 추정 평형도 포함');
    return options.map(({label,count},i)=>btn('suggest'+i,label+'<b>'+num(count)+'곳 ›</b>','mfAlt')).join('')
  }
  function routeView(h,i){
    const info=checks.get(startKey(h.a)),ok=info?.trip!=null;
    return `<div class="mfRoute">${info?[
        f.dest>=0&&(ok?'운행표 기준 '+info.trip+'분'+(info.trip>f.max?' · 조건 초과':''):'철도 경로 미확인'),
        info.school!=null?'초등학교 도보 '+info.school+'분'+(f.school&&info.school>f.school?' · 조건 초과':''):'통학 경로 미확인'
      ].filter(Boolean).join(' / '):''}
      ${btn('check'+i,(info?'다시 확인':f.dest>=0?'도보·운행표 확인':'통학 경로 확인'),'mfVerify')}</div>`
  }
  function offersFor(a,band,cap){
    const label=f.type?'전세':'매매';
    if(a[9]!==1&&!a.manual){
      const query=[region(a),a[4],a[3],label,'매물'].join(' ');
      return '<div class="mfOffers">'+externalOffer('https://search.naver.com/search.naver?query='+encodeURIComponent(query),'단지명으로 '+label+' 검색',query)+'<small>위치 미확인</small></div>'
    }
    const open=(narrow,caption)=>externalOffer(listingUrl(a.slice(7,9),17,f.type,narrow?{size:band,cap}:{}),
      caption,'네이버 부동산에서 '+a[3]+' 주변 '+label+' 매물 '+(narrow?band+'㎡대'+(cap?' '+money(cap)+' 이하':''):'전체')+' 보기');
    return '<div class="mfOffers">'+open(true,label+' 매물 · '+band+'㎡대')+open(false,'주변 전체')+'</div>'
  }
  function card(h,i){
    const {a,r,p,school,station,shop,trip,score,value}=h;
    const unit=h.unit??=unitInfo(a,r[2],false,r.ledger);
    const n=unit.label||r[2]+'㎡',dest=f.dest>=0,cap=Math.round(f.cap*10000);
    const positive=[dest&&railName(f.dest)+' 약 '+trip+'분',!dest&&station!=null&&'역 '+walk(station),school!=null&&'초등 '+walk(school),
      (f.shop||shop<=5)&&shop!=null&&'상점 '+walk(shop),!f.type&&r[11]&&r[10]<0&&'주변 대비 '+pct(r[10]/100),cap>0&&'예산 여유 '+(money(cap-h.cost)||'0원')].filter(Boolean);
    const warnings=[r[3]<3&&'거래 표본 부족',cap>0&&r[6]>cap&&'최근가 예산 초과',cap>0&&r[4]>cap&&'중앙값 예산 초과',
      !p&&'시설 거리 미확인',station>15&&'역 도보 15분 초과',school>15&&'초등학교 도보 15분 초과',
      !f.type&&r[8]!=null&&!reliable(a)&&'지역 전망 주의',!f.type&&r[8]<0&&'1년 하락 전망',!f.type&&value==null&&'가치 점수 미확인'].filter(Boolean);
    const pinned=favorites.includes(a[2]),audit=data.tests[a[0]];
    return `<article class="mfCard" data-result="${i}">
      <div class="mfTitle"><span class="mfIndex">${i+1}</span><button data-fit="see${i}" class="mfName">${esc(a[3])}</button>
        <button class="mfSave" aria-label="${pinned?'관심 해제':'관심 등록'}" aria-pressed="${pinned}" data-fit="save${i}">${icon('star',19)}</button>
        ${pinCompare(a,r[1])}</div>
      <p>${esc(region(a))} ${esc(a[4])} · ${a[6]?a[6]+'년 준공':'준공 미확인'}</p>
      <button data-fit="see${i}" class="mfPrice"><span>${f.type?'전세':'매매'} ${f.basis==='latest'?'최근가':'중앙값'}<b>${money(h.price)}</b></span>
        <span>${unit.label?n+' · ':''}전용 ${r[2]}㎡<strong>맞춤 ${score}점</strong></span></button>
      <p>최근 ${ymd(r[5]).slice(2)} · ${money(r[6])} · 6개월 ${num(r[3])}건${f.basis==='latest'?' · 중앙값 '+money(r[4]):''}</p>
      ${unit.known?'<p>최근 거래 주택형 · 공급 '+unit.matches.map(supplyLabel).join(' / ')+' · '+supplySource(unit)+'</p>':''}
      <div class="mfTags">${positive.map(x=>'<span>'+esc(x)+'</span>').join('')}</div>
      ${warnings.length?'<p class="mfWarn">'+warnings.join(' · ')+'</p>':''}
      ${offersFor(a,r[1],cap)}
      <details><summary>추천 근거와 주변 시설 ${icon('down',14)}</summary>
        ${kv('가까운 역',p?.[1]!=null?esc(railName(p[1]))+' · '+measure(p[2]):p?.[2]!=null?measure(p[2]):'미확인')}
        ${kv('가까운 초등학교',p?.[3]!=null?esc(data.schools[p[3]][0])+' · '+measure(p[4]):'미확인')}
        ${kv('생활 접근성',pts(p?.[0]))}
        ${kv('생활 상점 / 공원',[p?.[5],p?.[6]].map(x=>x==null?'—':measure(x)).join(' / '))}
        ${!f.type?kv('1년 매매 전망 / 미래 가치', (r[8]==null?'자료 부족':pct(r[8]/100))+' / '+pts(value)):''}
        ${!f.type?kv('지역 1년 오차 / 보합',audit&&sufficientTest(audit)?audit[1]+'% / '+audit[2]+'%':'표본 부족'):''}
        <p>시설은 직선거리로 추정하며 학교 배정은 확인이 필요합니다. ‘약’ 평형은 공급면적 추정치입니다.</p>
        ${routeView(h,i)}
      </details></article>`
  }
  function resetMap(){if(viewMap){viewMap.remove();viewMap=null}}
  function mapView(){
    const rows=results.map((h,i)=>[h,i]).filter(([h])=>h.a[9]===1).slice(0,80);
    const el=$('#mfMap');
    if(!rows.length){el.innerHTML='<p>위치를 확인할 수 있는 단지가 없습니다.</p>';return}
    const m=viewMap=L.map(el,{minZoom:7,maxZoom:18,zoomControl:false,preferCanvas:true});
    m.attributionControl.setPrefix(false);addStreetLayer(m);
    L.control.zoom({position:'bottomright'}).addTo(m);
    const group=L.featureGroup().addTo(m);
    function draw(){
      group.clearLayers();
      const used=[],size=m.getSize();
      for(const [{a,price},i] of rows){
      const pos=a.slice(7,9),pt=m.latLngToContainerPoint(pos);
      if(pt.x<0||pt.y<0||pt.x>size.x||pt.y>size.y)continue;
      if(pt.x<40||pt.x>size.x-40||pt.y<16||pt.y>size.y-16||used.some(v=>Math.abs(v.x-pt.x)<82&&Math.abs(v.y-pt.y)<35)){
        L.circleMarker(pos,{radius:4,color:'white',weight:1.5,fillColor:'#4432c6',fillOpacity:1})
          .on('click',()=>m.setView(pos,Math.min(18,m.getZoom()+2))).addTo(group);
        continue
      }
      used.push(pt);
      const label=(i+1)+'위 '+a[3]+' '+money(price);
      L.marker(a.slice(7,9),{title:label,alt:label,zIndexOffset:5000-i*50,
        icon:L.divIcon({className:'mfMarker',iconSize:[78,28],html:'<span>'+(i+1)+'</span>'+short(price)})})
        .on('click',()=>openApt(i)).addTo(group)
    }
    }
    m.on('moveend resize',draw);
    m.fitBounds(rows.map(([{a}])=>a.slice(7,9)),{padding:[45,45],maxZoom:16,animate:false});draw()
  }
  function render(){
    resetMap();
    const el=$('#matchResults');if(!el)return;
    $('.mfFrame').dataset.view=view;
    const onMap=view==='map',count=results.length;
    el.innerHTML=`<div class="mfResultBar"><div class="mfTop"><h2>맞춤 아파트 <em>${num(count)}곳</em></h2>
     ${btn('edit','조건 수정','mfEdit')}

     ${count?btn('toggle',onMap?'목록 보기':'지도 보기','mfToggle'):''}</div>
     <p>${esc(criteria())}</p>
     <div class="mfActions">
     <select id="fitSort" aria-label="추천 정렬">${choices([['best','맞춤순'],['low','낮은 가격순'],['date','최근 계약순'],['school','학교 가까운 순'],
        ...(f.dest>=0?[['near','출근 빠른 순']]:[]),...(!f.type?[['value','미래 가치순']]:[])],f.sort)}</select>
     ${btn('compare','비교함 '+compareSet.length)}
     </div></div>
     <p class="mfBasis">${ym((meta.feed?.months.at(-1)||meta.months.at(-1)))}까지 6개월 · ${f.basis==='both'?'최근가와 중앙값 모두':f.basis==='mid'?'중앙값':'최근가'} 기준 · ‘약’ 평형과 시간은 추정</p>
     ${count?'<p class="mfSource">매물은 네이버 부동산에서 단지 주변을 엽니다. 면적대'+(+f.cap?'와 예산 상한':'')+'를 전달하며 단지명과 호가는 원문에서 확인하세요.</p>':''}
     ${explain()}
     ${count&&f.dest>=0?`<div class="mfClock"><span>평일 출발</span><input id="fitTime" type="time" aria-label="평일 출발 시각" value="${esc(f.time)}">${btn('verify','상위 3곳 경로 확인')}</div>`:''}
     <div id="mfChecked" role="status"></div>
     ${!count?`<div class="mfEmpty"><b>모든 조건을 만족하는 단지가 없어요.</b><p>필수 조건을 확인할 수 없는 단지도 제외했습니다. 조건을 하나씩 바꿔 보세요.</p>
      ${alternatives()}${+f.cap?btn('relaxBudget','예산 제한 해제'):''}${f.dest>=0?btn('relaxTrip','출근 조건 해제'):''}
      ${+f.minSize?btn('relaxSize','크기 제한 해제'):''}${btn('reset','전체 초기화')}</div>`:
      (onMap?'<p class="mfBasis">위치가 확인된 상위 80곳까지 표시 · 가격표를 누르면 단지로 이동합니다.</p><div id="mfMap"></div>':'')+
      '<div id="mfCards">'+results.slice(0,shown).map(card).join('')+'</div>'+(shown<count?btn('more','다음 단지 보기','more'):'')}
     <p class="mfFine">실거래 신고는 추가되거나 해제될 수 있어요. 집계 ${esc(meta.feed?.asof||asOf())} · 전망 및 비교 시세는 ${asOf()} 기준 · 단지 위치 추정 포함</p>`;
    if(onMap&&count)mapView();
    if(f.dest>=0)routeSummary();
  }
  function routeSummary(){
    const el=$('#mfChecked');if(!el)return;
    const seen=results.slice(0,3).filter(h=>checks.has(startKey(h.a)));
    el.innerHTML=(checking?'<p>도보 경로와 운행표를 대조하고 있어요…</p>':'')+
      seen.map(h=>{
        const v=checks.get(startKey(h.a));
        return btn('see'+results.indexOf(h),esc(h.a[3])+' · '+(v.trip==null?'경로 미확인':v.trip+'분'+(v.trip>f.max?' · 조건 초과':''))+
          (v.school!=null?' · 초등 '+v.school+'분'+(f.school&&v.school>f.school?' · 조건 초과':''):''))
      }).join('')+(seen.length?'<p>운행표·보행망 기준입니다. 실시간 지연과 출입구 여건은 다를 수 있어요. 순서는 간편 추정 기준입니다.</p>':'')
  }
  function stopChecking(){routeVersion++;checking=false}
  async function verify(rows){
    if(checking){toast('먼저 요청한 경로를 확인하고 있어요.');return}
    const id=++routeVersion,active=()=>state.tab==='match'&&id===routeVersion;
    checking=true;routeSummary();
    const start=f.time.split(':').reduce((s,x)=>s*60+Number(x),0)*60;
    try{
      for(const h of rows){
        if(!active())return;
        const key=startKey(h.a),item=$('[data-fit="check'+results.indexOf(h)+'"]');
        if(item)item.textContent='확인 중…';
        const pos=h.a.slice(7,9),v={};
        if(h.p)try{
          if(h.p[3]!=null&&h.p[4]<=1500){
            const g=await graphAt(pos);
            const w=g?.route(data.schools[h.p[3]].slice(1,3),true);
            if(w)v.school=Math.max(1,Math.ceil(w.time/60))
          }
          if(f.dest>=0&&active()){
            await loadNet();
            if(!active())return;
            const outcome=await planRoute(pos,data.stations[f.dest].slice(1,3),start,active);
            if(outcome)v.trip=Math.ceil((outcome.to-start)/60)
          }
        }catch(e){if(active())toast('일부 경로를 확인하지 못했습니다.')}
        if(!active())return;
        if(checks.size>60)checks.delete(checks.keys().next().value);
        checks.set(key,v);
        if(item?.isConnected)item.closest('.mfRoute').outerHTML=routeView(h,results.indexOf(h));
        routeSummary()
      }
    }finally{if(active()){checking=false;routeSummary()}}
  }
  function openApt(i){
    const h=results[i];if(!h)return;
    backId=h.a.id;searchScroll=$('#dashboard').scrollTop;
    state.type=f.type;state.period=6;
    selectApt(h.a,false,false,h.r[1])
  }
  function warn(message){
    $('#mfProblem').textContent=message;
    $('#mfProblem').scrollIntoView({block:'center'})
  }
  async function apply(first=false){
    if(!$('#matchForm')?.reportValidity())return;
    if(f.cap!==''&&+f.cap<=0){warn('예산은 0보다 크게 입력하거나 비워 주세요.');return}
    stopChecking();resetMap();
    if(!data||loaded!==f.type){
      $('#matchResults').innerHTML='<div class="blank" role="status">학교·역과 실거래 내역을 대조하고 있어요…</div>';
      if(!await load()||first&&editing)return
    }
    if(f.work.trim()){
      if(!data.stations[f.dest]||f.work!==railName(f.dest)){
        const hits=stationHits().filter(([name])=>name===clean(f.work).replace(/역$/,''));
        if(hits.length!==1){
          f.dest=-1;suggestions();warn('역 이름을 확인하고 일치하는 역을 선택해 주세요.');
          $('#mfWork').focus();return
        }
        f.dest=hits[0][1];f.work=railName(f.dest);$('#mfWork').value=f.work;suggestions()
      }
    }else f.dest=-1;
    if(f.dest<0&&f.sort==='near'||f.type&&f.sort==='value')f.sort='best';
    if(f.unit!=='py')f.known=false;
    if(!+f.cap&&f.focus==='price')f.sort='low';
    $('#mfProblem').textContent='';
    search();shown=12;editing=false;
    view=first&&narrowScreen.matches?'form':'list';render();
    $('#dashboard').scrollTop=0
  }
  function reForm(){
    $('#mfSide').innerHTML=filters();suggestions()
  }
  function dirty(){
    editing=true;stopChecking();
    if($('#mfProblem'))$('#mfProblem').textContent='';
    if($('#matchResults')&&!$('#mfPending')){
      resetMap();$('#matchResults').innerHTML='<div id="mfPending"><b>새 조건으로 검색해 보세요</b><p>선택한 지역과 예산 안에서 단지별로 조건을 확인합니다.</p>'+btn('apply','결과 보기','mfPrimary')+'</div>'
    }
  }
  function update(e){
    const target=e.target,key=target.name;
    if(state.tab!=='match'||!target.closest('#matchForm')||!Object.hasOwn(initial(),key))return;
    f[key]=target.type==='checkbox'?target.checked:typeof initial()[key]==='number'?+target.value:target.value;
    dirty();
    if(key==='province'){f.code='';f.town='';reForm()}
    if(key==='code'){f.town='';reForm()}
    if(key==='unit'){f.minSize='';f.known=false;reForm()}
    if(key==='work'){f.dest=-1;suggestions()}
  }
  document.addEventListener('input',update);
  document.addEventListener('change',e=>{
    if(state.tab!=='match')return;
    if(e.target.id==='fitSort'){f.sort=e.target.value;stopChecking();sortRows();shown=12;render();$('#dashboard').scrollTop=0}
    if(e.target.id==='fitTime'){
      stopChecking();f.time=e.target.value||'08:00';render()
    }
  });
  document.addEventListener('submit',e=>{
    if(e.target.id==='matchForm'){e.preventDefault();apply()}
  });
  document.addEventListener('click',e=>{
    const btn=e.target.closest('button');
    if(!btn||state.tab!=='match'||!btn.closest('.mfFrame'))return;
    const {fit:key,set,val,compare}=btn.dataset;
    if(compare!=null){
      const on=compareSet.some(([i,b])=>i===+compare&&b===+btn.dataset.cband);
      btn.setAttribute('aria-pressed',on);btn.classList.toggle('added',on);btn.textContent=on?'✓':'＋';
      $('[data-fit=compare]').textContent='비교함 '+compareSet.length;
      return
    }
    if(set==='type'){
      if(f.type!==+val){dirty();f.type=+val;f.sort='best';reForm();load()}
      return
    }
    if(!key)return;
    if(key==='apply'||key==='retry'){apply();return}
    if(key==='edit'){stopChecking();view='form';resetMap();$('.mfFrame').dataset.view=view;$('#dashboard').scrollTop=0;return}
    if(key==='reset'){
      f=initial();editing=false;stopChecking();resetMap();view='form';panel();apply(true);return
    }
    if(key==='save'){
      if(!$('#matchForm').reportValidity())return;
      toast(saveLocal(queryKey,f)?'이 브라우저에 조건을 저장했습니다.':'브라우저의 저장 설정을 확인해 주세요.');return
    }
    if(key==='restore'){
      const saved=readLocal(queryKey,null);
      if(!saved){toast('먼저 원하는 조건을 저장해 주세요.');return}
      const defaults=initial();
      for(const k of Object.keys(defaults))if(typeof saved[k]===typeof defaults[k])defaults[k]=saved[k];
      f=defaults;dirty();reForm();apply();return
    }
    if(key==='toggle'){stopChecking();view=view==='map'?'list':'map';render();$('#dashboard').scrollTop=0;return}
    if(key==='compare'){commands.versus();return}
    if(key==='more'){
      const from=shown;shown+=12;$('#mfCards').insertAdjacentHTML('beforeend',results.slice(from,shown).map((h,i)=>card(h,i+from)).join(''));
      if(shown>=results.length)btn.remove();
      return
    }
    if(key==='verify'){verify(results.slice(0,3));return}
    if(key.startsWith('relax')){
      if(key==='relaxBudget')f.cap='';
      if(key==='relaxTrip'){f.work='';f.dest=-1}
      if(key==='relaxSize'){f.minSize='';f.known=false}
      reForm();apply();return
    }
    const parts=/^([a-z]+)(\d+)$/.exec(key);if(!parts)return;
    const i=+parts[2];
    switch(parts[1]){
      case 'suggest':Object.assign(f,options[i].update);reForm();apply();break;
      case 'stop':f.dest=i;f.work=railName(i);$('#mfWork').value=f.work;suggestions();break;
      case 'see':openApt(i);break;
      case 'check':verify([results[i]]);break;
      case 'save':{
        const a=results[i].a;toggleStar(a);btn.setAttribute('aria-pressed',favorites.includes(a[2]));
        btn.setAttribute('aria-label',favorites.includes(a[2])?'관심 해제':'관심 등록');break
      }
      case 'budget':f.cap=String(i);$('#matchForm [name=cap]').value=f.cap;dirty();break
    }
  });
  return {
    open(){
      stopChecking();resetMap();
      const back=backId!=null&&!editing;
      backId=null;
      if(!data&&!editing)f.type=state.type;
      if(f.type&&f.growth)f.growth=false;
      if(!back)view='form';
      panel();
      if(back){render();$('#dashboard').scrollTop=searchScroll}
      else if(editing){dirty();if(!data||loaded!==f.type)load()}
      else apply(true)
    },
    leave(){++seq;stopChecking();resetMap()},
    back:a=>a.id===backId?'<button class="mfBack" data-do="match">'+icon('back',14)+' 맞춤 결과 '+num(results.length)+'곳으로</button>':'',
    travel(a){
      if(!data||f.dest<0||editing||stationKey!==f.dest)return '—';
      const timed=checks.get(startKey(a))?.trip,minutes=timed??travelEstimate(a,data.places[a.id]);
      return minutes!=null?esc(railName(f.dest))+'<br>'+(timed?'운행표 ':'약 ')+minutes+'분':'—'
    }
  }
})();

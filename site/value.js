'use strict';
let peerDB,contextDB,labFailed=false;
// Preserve the previous 50:20 ratio of market evidence to access, rounded to whole percentages.
const valuePresets=[[71,29,0,0,0],[50,20,12,12,6]];
const lab={sort:'under',strict:true,wider:false,get h(){return state.horizon},set h(v){state.horizon=v},interest:4,weights:valuePresets[0].slice(),rows:[],cities:{},jobs:[]};
const valuePreset=()=>valuePresets.findIndex(w=>w.every((v,i)=>lab.weights[i]===v));
const newRows=(a,t)=>(meta.annual?loads.get(a[0])?.fresh:meta.feed?.data)?.[a.id]?.[t]||[];
function latestBand(a,t,b){
  if(meta.annual)return (stats?.latest?.[b]||bandRows.get(b)?.latest)?.[2*a.id+t];
  const fresh=newRows(a,t).filter(x=>area(x[1])===b);
  return [fresh.length-(meta.feed?.expired?.[a.id]?.[t]?.[b]||0),...(fresh[0]?.slice(0,3)||[])]
}
const feedOK=a=>!!meta.feed&&!meta.feed.skipped.includes(a[0]);
function integrateFeed(){
  if(meta.annual){lab.cities=meta.annual;checkAlerts();return}
  lab.cities={};
  for(const a of all){
    const k=cityKey(a);lab.cities[k]=(lab.cities[k]||0)+(a[10]?.[3]||0);
    for(let t=0;t<=1;t++){
      const add=newRows(a,t),r=add[0],elapsed=Object.values(meta.feed?.expired?.[a.id]?.[t]||{}).reduce((n,v)=>n+v,0);
      const delta=add.length-elapsed;
      if(r)a[10+t]=[...r.slice(0,3),(a[10+t]?.[3]||0)+delta];else if(a[10+t])a[10+t][3]+=delta
    }
  }
  checkAlerts()
}
function cityKey(a){const [prov,city]=meta.places[a[0]];return prov+' '+city.split(' ')[0]}
function feedNote(){
  const f=meta.feed;if(!f)return '';
  const missing=f.skipped.map(c=>meta.places[c].slice(0,2).join(' '));
  return '<b>'+esc(f.asof)+' 최신 집계</b><br>'+f.regions+'개 지역 추가 매매 '+num(f.count[0])+'건, 전세 '+num(f.count[1])+'건. '+(f.source==='국토부 API'?'국토부 API':'<a href="https://github.com/gerald0704/apt-data/tree/'+encodeURIComponent(f.source)+'/details" target="_blank" rel="noopener">국토부 공개자료 재집계</a>')+' · 단지 미연결 '+num(f.miss[0]+f.miss[1])+'건 제외. '+(missing.length?'보완 자료 없음 · '+esc(missing.join(', ')):'')+'<br>검색과 상세 내역에 집계 중인 거래를 포함합니다. 가격 순위는 최신 포함 여부를 선택할 수 있습니다. 전망과 가치 평가는 '+asOf()+'까지 완료 월 기준입니다. <br>'
}
function daysOld(value){
  const today=new Date(Date.now()+9*3600000).toISOString().slice(0,10);
  return (Date.parse(today)-Date.parse(String(value).slice(0,10)))/86400000
}
function feedLine(a){
  return '<button class="feedline" data-do="info">'+(feedOK(a)&&daysOld(meta.feed.asof)>2?'갱신 지연 · ':'')+icon('info',14)+(feedOK(a)?esc(meta.feed.asof.slice(0,10))+' 집계 · '+ym(meta.feed.months.at(-1))+' 거래 포함':asOf()+'까지 · 이후 자료 미수록')+' '+icon('next',13)+'</button>'
}
function labError(){labFailed=true;refreshLab()}
function refreshLab(){
  if(!meta||!chosen)return;
  if(state.tab==='value')renderValue();
  if(state.tab==='map'&&state.panel==='research'&&records)renderDetail();
  if(state.tab==='map'&&layerMode)drawContext()
}
async function initPeers(encoded){try{peerDB=await unpack(encoded);refreshLab()}catch(e){console.error(e);labError()}}
async function initContext(encoded){try{contextDB=await unpack(encoded);lab.jobs=Object.values(contextDB.places).map(x=>x.jobs).filter(Boolean).sort((a,b)=>a-b);syncExplorer();refreshLab()}catch(e){console.error(e);labError()}}
const readyLab=()=>byBand&&(!staged||atlas)&&contextDB&&peerDB&&peerDB.end===meta.months.at(-1)&&contextDB.end===peerDB.end;
const waitLab=()=>staged?dataStatus(labFiles,'retryAnalysis'):'<p class="blank">'+(labFailed||statsFailed?'분석 자료 오류 · 파일 구성을 확인하세요.':'비교 단지와 지역 통계를 준비하고 있습니다.')+'</p>';
const clampScore=n=>Math.max(0,Math.min(100,n));
const scoreAvg=arr=>{const valid=arr.filter(x=>x!=null);return valid.length?valid.reduce((n,x)=>n+x,0)/valid.length:null};
const relativeChange=q=>q&&q[2]!=null?(q[0][1]/q[1]-1)*100-q[2]/100:null;
const peer=(a,b)=>peerDB?.peers[a.id]?.[b]||a.card?.peers?.[b];
function districtMarket(a){
  const pack=loads.get(a[0])?.market;
  return pack?.end===meta.months.at(-1)?pack:null
}
const readyResearch=a=>readyLab()||!!(outlookData()&&a.card&&districtMarket(a));
const measure=d=>d<1000?num(d)+'m':(d/1000).toFixed(2)+'km';
const pts=x=>x==null?'—':Math.round(x)+'점';
const signed=n=>(n>0?'+':'')+num(n);
const groupTitles=['가격·거래량','생활 접근성','거주·고용 수요','공급 여건','금리 부담'];
const accessLabels=['철도역','초등학교','공원','병의원','생활 상점'];
function localFacts(a){
  if(a.facts)return a.facts;
  const market=districtMarket(a);
  const reg=contextDB?.places[a[0]]||market.reg,near=contextDB?.nearby[a.id]||a.card?.near,annual=lab.cities[cityKey(a)],supply=reg.plans.reduce((s,p)=>s+p[1],0);
  const location=locationGrade(a)?.total??null;
  const jobs=market?market.jobs:reg.jobs?100*lab.jobs.indexOf(reg.jobs)/lab.jobs.length:null;
  const flow=reg.flow!=null?clampScore(50+reg.flow/100):null;
  const unsold=reg.unsold&&annual?clampScore(100-reg.unsold[0]/annual*200):null;
  const incoming=annual&&supply?clampScore(100-supply/annual*100/3):null;
  return a.facts={reg,near,annual,supply,location,jobs,flow,unsold,incoming}
}
function evaluation(a,r){
  if(!r?.[7]||!readyResearch(a))return null;
  const f=scenario(r,lab.h);if(!f)return null;
  const d=localFacts(a);
  const payment=annuity(r[7][1]*.5,lab.interest,30);
  const reference=regionalChange(outlookData().audit[a[0]].history.at(-1),lab.h);
  const price=50+25*Math.tanh(f.change/10)+25*Math.tanh((f.change-reference)/2);
  const volume=100*r[7][0]/(r[7][0]+10);
  const factors=[.8*price+.2*volume,d.location,scoreAvg([d.flow,d.jobs]),scoreAvg([d.incoming,d.unsold]),100/(1+payment/200)];
  // Each demand/supply subindicator earns only its own half of the weight.
  // An unknown supply schedule must not imply that no homes will be built.
  const available=pair=>pair.filter(x=>x!=null).length/2;
  const coverage=[1,d.location==null?0:1,available([d.flow,d.jobs]),available([d.incoming,d.unsold]),1];
  const weights=lab.weights.map((w,i)=>w*coverage[i]);
  const den=weights.reduce((n,w)=>n+w,0);
  const raw=den>=75&&d.location!=null?factors.reduce((n,x,i)=>n+(x??0)*weights[i],0)/den:null;
  const score=raw==null?null:Math.round(10*raw)/10;
  return {score,raw,weights,factors,den,payment,f,reference,price,volume}
}
function moreCompare(a,r){
  if(!readyResearch(a))return ['—','—','—','—'];
  const d=localFacts(a),q=peer(a,r?.[2]),e=evaluation(a,r);
  return [q?rate(q[4]/100):'—',pts(e?.score),pts(d.location),d.reg.unsold?num(d.reg.unsold[0])+'호':'—']
}
const viewTabs=[['under','저평가 후보'],['potential','미래 가치'],['fast','낮은 실거래'],['supply','공급 부담'],['life','생활 여건']];
function collectValue(){
  const list=[],type=lab.sort;
  const fast=type==='fast';
  const lookup=fast?peerDB.fast.map(x=>[all[x[0]],x]):(league.code?byDistrict.get(league.code):all).map(a=>[a,null]);
  for(const [a,deal] of lookup){
    if(league.province&&meta.places[a[0]][0]!==league.province||league.code&&a[0]!==league.code||league.dong&&league.dong!==a[4])continue;
    if(type==='under'&&!peerDB.peers[a.id])continue;
    let pick;
    for(const r of byBand[a.id][0].values()){
      const b=r[2],v=r[7];if(b<0||!v||v[0]<league.min||league.band>=0&&b!==league.band||league.cap&&v[1]>league.cap||deal&&deal[1]!==b)continue;
      const q=peer(a,b);
      if(type==='under'&&(!q||q[4]>=0||lab.strict&&!q[5]||lab.wider&&(relativeChange(q)==null||relativeChange(q)>-5)))continue;
      if(type==='potential'&&(!prediction(r)||!contextDB.nearby[a.id]))continue;
      if(!pick||pick[7][0]<v[0])pick=r
    }
    if(!pick)continue;
    const r=pick,q=peer(a,r[2]),d=localFacts(a),e=evaluation(a,r);
    const value=fast?(1-deal[5]/deal[6])*100:type==='under'?-q[4]/100:type==='potential'?e?.score:type==='supply'?d.unsold==null?null:100-scoreAvg([d.unsold,d.incoming]):d.location;
    if(value==null||type==='potential'&&(e.den<75||d.location==null))continue;
    list.push({a,r,q,d,e,deal,value})
  }
  return list.sort((a,b)=>b.value-a.value||b.r[7][0]-a.r[7][0])
}
function valueCriteria(rows){
  const groups=new Map(),sample=rows.slice(0,30);
  for(const {a} of sample){
    const key=cityKey(a);
    groups.set(key,(groups.get(key)||0)+1);
  }
  const lead=[...groups].sort((a,b)=>b[1]-a[1])[0];
  const show=lead&&lead[1]>1&&groups.size>1&&!league.code;
  const label=show?'상위 '+sample.length+'곳 중 '+esc(lead[0])+' '+lead[1]+'곳':'';
  return '<div class="valueCriteria">'+seg([[0,'단지 중심'],[1,'수요·공급·대출 포함']],valuePreset(),'value-preset')+
    '<span>'+(valuePreset()===-1?'사용자 설정　':'')+label+'</span></div>'
}
function valueCaption(){
  const name=valuePreset();
  if(name===0)return '가격 전망 56.8% · 최근 6개월 거래량 14.2% · 생활 접근성 29%. 시 단위 수급과 개인 대출 조건은 별도로 볼 수 있습니다.';
  if(name===1)return '기존 기준입니다. 가격·거래량 50%, 생활 접근성 20%, 수요와 공급 각 12%, 대출 부담 6%를 반영합니다. 같은 시의 단지는 일부 지표를 공유합니다.';
  return groupTitles.map((t,i)=>t+' '+lab.weights[i]+'%').join(' · ');
}
function renderValue(){
  const target=$('#dashboard');
  if(!readyLab()){target.innerHTML=waitLab();return}
  const mode=lab.sort,under=mode==='under',future=mode==='potential',quick=mode==='fast',supply=mode==='supply';
  const rows=lab.rows=collectValue(),total=rows.length,first=(league.page-1)*40;
  if(first>0&&first>=total){league.page=1;return renderValue()}
  const c=peerDB.check;
  const msg=under?'같은 전용면적대 · 같은 시군구 4km 이내 · 준공 차이 8년 이내. 3층 이상 중개 거래를 비교합니다.':future?valueCaption():quick?'완료된 최근 두 달 중 마지막 중개 거래가, 그 이전 5건 이상 중앙 단가보다 5% 이상 낮은 사례입니다.':supply?'미분양과 향후 3년의 확인된 입주 예정 물량을 연간 거래량과 비교합니다. 같은 시 단위 지표를 공유할 수 있습니다.':'철도·버스·통학구역·상권·공원·의료·주차 자료 기반의 공통 입지입니다. 실제 도보 시간이나 학교 배정을 뜻하지 않습니다.';
  let html='<div class="frame board lab"><div class="row dashhead"><div><h1>아파트 가치 분석</h1><p>'+ym(meta.months.at(-6))+' – '+asOf()+' 완료 월 기준 · 매매</p></div><button class="mutebtn" data-do="explainValue">'+icon('info',16)+' 평가 기준</button></div>';
  html+='<div class="sortLine">'+viewTabs.map(([k,n])=>'<button data-vtab="'+k+'" class="'+(mode===k?'on':'')+'">'+n+'</button>').join('')+'</div>'+leagueFilters();
  html+='<div class="alertF">'+icon('info',18)+'<span>'+msg+(under?'<br>과거 검증에서 보정 후 5% 이상 저렴한 엄선 후보의 <b>'+(100*c[2]/c[1]).toFixed(1)+'%</b>가 이후 6개월간 주변 중앙 등락률을 넘었습니다.':'')+'</span>'+(under?'<label class="safe"><input type="checkbox" id="strict" '+(lab.strict?'checked':'')+'> 엄선만</label>':future?'<button data-do="tune">가중치·금리 조정 '+icon('next',14)+'</button>':quick?'<button data-do="offers">매물 비교 '+icon('next',14)+'</button>':'')+'</div>';
  if(future)html+=valueCriteria(rows);
  if(future&&(contextDB.scoreAudit||forceDB?.scores))html+='<div class="marketBox">'+scoreComparison(contextDB.scoreAudit||forceDB.scores,lab.h)+'</div>';
  if(under)html+='<label class="focusCheck"><input type="checkbox" id="wider" '+(lab.wider?'checked':'')+'> 전 반기보다 주변 대비 가격이 5%p 이상 낮아진 곳만</label>';
  const headers=under?['비교 단지','보정 단가','대상 단가','가격 차이']:future?['예상 변화','생활 접근','매매 중앙값','가치 점수']:quick?['계약일','종전 기준가','계약가','가격 차이']:supply?['시군','미분양','입주 예정','공급 부담']:['철도역','초등학교','공원','접근 점수'];
  html+='<section class="leagueList"><div class="row regionHead"><div><h2>'+esc(zoneName())+' <small>'+num(total)+(quick?'개 사례':'개 단지')+'</small></h2><p>'+(under?'단가는 전용 3.3㎡당 가격입니다. 단지를 누르면 비교 근거를 볼 수 있습니다.':future?periodsF[lab.h]+' 전망'+(lab.weights[4]?' · 대출 연 '+lab.interest+'% 가정':'')+' · 점수는 가격 상승 확률을 뜻하지 않습니다.':'단지를 선택해 세부 근거를 확인하세요.')+'</p></div><button data-do="versus">비교함 '+compareSet.length+' '+icon('next',14)+'</button></div>';
  html+='<div class="headingRow placeLine"><span>순위</span><span>단지 · 전용면적대</span>'+headers.map((v,i)=>'<span class="'+(i<2?'desktopOnly':i===2?'countCol':'')+'">'+v+'</span>').join('')+'<span>비교</span></div>';
  html+=rows.slice(first,first+40).map(({a,r,q,d,e,deal,value},i)=>{
    const distAt=k=>d.near?.[k]?measure(d.near[k][0]):'—';
    const cells=under?[q[6].length+'곳',money(q[1]*3.3*(q[2]==null?1:1+q[2]/20000)),money(q[0][1]*3.3),rate(-value)]:future?[rate(e.f.change),pts(d.location),short(r[7][1]),value.toFixed(1)+'점']:quick?[ymd(deal[2]).slice(2),short(deal[6]),short(deal[5]),rate(-value)]:supply?[esc(d.reg.city),num(d.reg.unsold[0])+'호',d.supply?num(d.supply)+'세대':'자료 없음',pts(value)]:[distAt(0),distAt(1),distAt(2),pts(value)];
    return '<div class="placeLine"><button class="placeBtn" data-vrow="'+(first+i)+'"><span class="position '+(first+i<3?'best':'')+'">'+(first+i+1)+'</span><span class="aptCell"><b>'+esc(a[3])+'</b><small>'+esc(region(a))+' · '+sizeName(a,r[2])+(future?' · '+num(r[7][0])+'건':under&&!q[5]?' · 참고':'')+'</small></span><span class="desktopOnly">'+cells[0]+'</span><span class="desktopOnly">'+cells[1]+'</span><span class="countCol">'+cells[2]+'</span><span class="hotValue">'+cells[3]+'<i style="width:'+Math.min(100,under||quick?value*3:value)+'%"></i></span></button>'+pinCompare(a,r[2])+'</div>'
  }).join('');
  if(!total)html+='<p class="blank">자료가 충분한 단지가 없습니다. '+(under&&lab.strict?'엄선 조건을 해제하거나 ':'')+'지역·면적 조건을 넓혀 보세요.</p>';
  if(total>40)html+='<div class="pages"><button data-page="'+(league.page-1)+'" '+(!first?'disabled':'')+'>이전</button><span>'+league.page+' / '+Math.ceil(total/40)+'</span><button data-page="'+(league.page+1)+'" '+(first+40>=total?'disabled':'')+'>다음</button></div>';
  target.innerHTML=html+'</section><footer>가격 차이에는 동·향·조망, 수리 상태와 입지 차이가 포함될 수 있습니다. 선택한 면적이 없으면 조건에 맞는 거래 최다 면적입니다. <button data-do="explainValue">산출 방식</button></footer></div>'
}


const labRow=(k,v)=>'<div class="factRow"><span>'+k+'</span><b>'+v+'</b></div>';
const jumpBtn=(label,action)=>'<button class="more" data-do="'+action+'">'+label+' '+icon('next',14)+'</button>';
function valueSummary(a,r,b,e,d){
  const title=(b!=null?bandName(b)+' · ':'')+'미래 가치';
  let html='<section class="research valueSummary"><div class="row"><h2>'+title+'</h2><button class="explain" data-do="tune">가중치·금리 조정</button></div>';
  if(e?.score!=null){
    const delta=.8*(e.price-50)*e.weights[0]/e.den;
    const absent=['인구 순이동','사업장 가입자','입주 예정 물량','미분양'].filter((_,i)=>lab.weights[i<2?2:3]&&[d.flow,d.jobs,d.incoming,d.unsold][i]==null);
    html+='<div class="valueHero"><div><strong>'+e.score.toFixed(1)+'</strong> / 100점<small>자료 반영 비중 '+e.den+'%</small></div>'+
      '<button data-do="estimate"><small>'+periodsF[lab.h]+' 매매 전망 '+icon('next',13)+'</small><b>'+pretty(e.f.mid)+' '+rate(e.f.change)+'</b></button></div>'+
      '<p class="hint">지역 기준 '+pct(e.reference)+' · 같은 면적 6개월 매매 '+num(r[7][0])+'건<br>점수는 가격 상승 확률이 아닙니다.</p>'+
      '<div class="factorHead"><span>지표 · 반영 비중</span><span>원점수</span><span>기여점</span></div>'+
      groupTitles.map((k,i)=>{
        const weight=e.weights[i],v=e.factors[i],share=100*weight/e.den;
        return '<div class="barFact"><span>'+k+' '+(v==null?'제외':+share.toFixed(1)+'%')+'</span><i><b style="width:'+(v||0)+'%"></b></i><b>'+pts(v)+'</b><b>'+(v==null?'—':(v*share/100).toFixed(1))+'</b></div>'
      }).join('')+
      (absent.length?'<p class="hint">미확인 항목 · '+absent.join(', ')+'<br>빠진 세부 비중을 빼고 남은 항목으로 계산했습니다.</p>':'')+
      '<p class="auditVerdict">가격 전망은 보합 가정 대비 '+(delta>0?'+':'')+delta.toFixed(1)+'점, 거래량은 총점 중 '+(.2*e.volume*e.weights[0]/e.den).toFixed(1)+'점입니다.</p>'+
      '<p class="hint">매매 중앙값의 50%를 연 '+lab.interest+'%로 30년간 빌리면 월 '+num(Math.round(e.payment))+'만원입니다. '+(lab.weights[4]?'월 상환액이 낮을수록 금리 부담 항목의 점수가 높습니다.':'현재 대출 부담의 반영 비중은 0%입니다.')+'</p>';
  }else{
    html+='<p class="auditVerdict">'+(!e?'매매 거래가 부족해 이 면적의 가격 전망과 종합점수를 보류했습니다.':d.location==null?'통학·교통 등 입지 근거가 부족해 종합점수를 보류했습니다.':'자료가 있는 지표의 비중이 75%에 미달해 종합점수를 보류했습니다.')+' 확인된 항목은 아래에서 볼 수 있습니다.</p>';
    html+=labRow('생활 접근성',pts(d.location))+labRow('거주·고용 수요',pts(scoreAvg([d.flow,d.jobs])))+labRow('공급 여건',pts(scoreAvg([d.incoming,d.unsold])))+jumpBtn('매매 전망과 표본 확인','estimate')
  }
  return html+'<div class="outLinks"><button data-potential="'+(b??-1)+'">지역 미래 가치 순위 '+icon('next',14)+'</button><button data-do="explainValue">평가 근거 '+icon('info',14)+'</button></div>'+jumpBtn('이 조건으로 자금 계산','finance')+'</section>'
}
function researchPanel(a){
  if(!readyResearch(a))return staged&&districtMarket(a)?dataStatus(['outlook'],'retryAnalysis'):waitLab();
  const dates=contextDB||districtMarket(a);
  const fallback=a.card?.rank.filter(v=>!v[0]).sort((x,y)=>y[3][0]-x[3][0]||y[2]-x[2])[0];
  const r=pickRow(a),b=state.size??r?.[2]??bestRow(a.id)?.[2]??fallback?.[1],q=peer(a,b),e=evaluation(a,r);
  const d=localFacts(a),reg=d.reg;
  let html=valueSummary(a,r,b,e,d)+scoreReport(a)+marketPanel(a,b,r?.[7]?.[1],e?.f)+'<section class="research"><div class="row"><h2>'+(b!=null?bandName(b)+' · ':'')+'주변 가격 비교</h2><button class="explain" data-do="explainValue">산출 기준 '+icon('info',14)+'</button></div><p class="hint">'+asOf()+'까지 6개월 · 3층 이상 중개 매매</p>';
  if(q){
    const [own,base,past,mad,change,stable,picks]=q;html+=relativeFacts(a,q);
    html+='<div class="verdict"><div><small>보정 기준 대비</small>'+rate(change/100)+'</div><div><small>비교 단지</small><strong>'+picks.length+'곳</strong></div><div><small>표본 조건</small><strong>'+(stable?'엄선':'참고')+'</strong></div></div>';
    html+=labRow('단지 3.3㎡당 중앙값 · '+own[0]+'건',money(own[1]*3.3))+labRow('주변 3.3㎡당 중앙값',money(base*3.3))+labRow('직전 반기 주변 대비',past==null?'비교 부족':rate(past/100))+(past==null?'':labRow('주변 대비 격차 변화',signed(+relativeChange(q).toFixed(2))+'%p'))+labRow('보정한 3.3㎡당 기준',money(base*3.3*(past==null?1:1+past/20000)));
    html+='<p class="hint">주변 단가의 중앙절대편차는 중앙값의 '+(mad/100).toFixed(1)+'%입니다. '+(past==null?'직전 반기 표본이 부족해 보정하지 않았습니다.':'직전 반기 상대 가격 차이를 절반 반영했습니다.')+'</p>';
    html+='<details open><summary>비교에 쓴 단지 '+picks.length+'곳</summary>'+picks.map(([id,m,n,p,fl])=>'<button class="factLink" data-peer="'+id+'" data-b="'+b+'"><span>'+esc(all[id][3])+'<small>'+measure(m)+' · '+all[id][6]+'년 · '+n+'건 · 중앙 '+fl+'층</small></span><b>'+money(p*3.3)+'</b></button>').join('')+'</details>'
  }else html+='<p class="hint">같은 조건의 비교 단지 3곳 또는 이 단지의 거래·위치 자료가 부족해 가격 차이 판단을 보류합니다.</p>';
  html+=jumpBtn('지역 저평가 후보 보기','localValue')+'</section><section class="research"><div class="row"><h2>생활 접근성</h2><b>'+pts(d.location)+'</b></div>';
  if(d.near)html+='<div class="rFlex"><button data-do="grade">통학구역과 항목별 입지 근거</button></div>'+d.near.map((v,k)=>labRow(accessLabels[k]+(v?' · '+esc(v[1]):''),v?measure(v[0]):'3km 내 미확인')).join('')+'<p class="hint">추정 위치 기준 직선거리입니다. 학교 배정과 실제 이동 경로는 별도로 확인하세요.</p>';
  else html+='<p class="hint">단지 좌표가 없어 거리 점수를 계산하지 않았습니다.</p>';
  html+=jumpBtn('주변 시설·개발 지도','layers')+'</section><section class="research"><h2>수요와 입주 물량</h2>';
  html+=labRow(esc(reg.flowCity)+' 12개월 순이동 · '+ym(dates.migration),reg.flow==null?'자료 없음':signed(reg.flow)+'명')+labRow(esc(meta.places[a[0]][1])+' 사업장 가입자',reg.jobs?num(reg.jobs)+'명':'자료 없음')+'<p class="hint">'+esc(dates.nps)+' 국민연금 100인 이상 사업장 집계 · 신규 일자리 수와 다릅니다.</p>';
  if(reg.unsold){
    const [v,prev,done]=reg.unsold;
    html+=labRow(esc(reg.city)+' 미분양 · '+ym(dates.unsold),num(v)+'호')+labRow('전월 대비',prev==null?'—':signed(v-prev)+'호')+labRow('준공 후 미분양',done==null?'—':num(done)+'호')
  }
  html+=labRow(esc(reg.city)+' 연간 매매',num(d.annual)+'건')+labRow('향후 3년 공고상 입주 예정',d.supply?num(d.supply)+'세대':'확인 자료 없음');
  if(reg.plans.length)html+='<details><summary>청약 공고 '+reg.plans.length+'건 펼치기</summary>'+reg.plans.map(([m,n,addr])=>'<p class="hint"><b>'+ym(m)+' · '+num(n)+'세대</b><br>'+esc(addr)+'</p>').join('')+'</details>';
  return html+'<p class="hint">'+esc(dates.supply)+' 수집. 일부 공고만 포함되며 일정이 바뀔 수 있습니다.</p>'+jumpBtn('급매 후보·자금·알림','toolkit')+'</section>'
}
function explainValue(){
  const c=peerDB?.check||districtMarket(chosen)?.check;
  if(!c)return withDialog(labFiles,explainValue);
  pop('가치 분석의 근거','<article class="method"><h3>저평가 후보 '+num(peerDB?.count??districtMarket(chosen).count)+'개 비교 가능 면적</h3><p>같은 시군구, 같은 1㎡ 구간, 추정 거리 60m~4km, 준공 차이 8년 이내, 거래 중앙 층수 차이 10층 이내입니다. 최근 6개월간 각 단지에서 3층 이상 직거래 제외 매매가 2일 이상에 걸쳐 3건 이상 필요합니다. 거리(m)에 준공 차이 1년당 230을 더한 값이 작은 3~8곳을 사용합니다.</p><p>각 단지의 ㎡당 거래 단가 중앙값을 구하고 비교 단지들의 중앙값을 기준으로 삼습니다. ‘5%p 이상’은 보정 전 주변 대비 등락폭의 전 반기 대비 변화입니다. 예를 들어 주변보다 2% 저렴했다가 8% 저렴해지면 −6%p입니다. 전 반기도 동일 단지를 모두 비교할 수 있으면 당시 상대 가격 차이의 절반을 기준 단가에 반영합니다. 보정 가격보다 저렴한 곳만 표시합니다.</p><p>엄선은 전 반기 비교 가능, 비교 단지 4곳 이상, 대상 5건 이상, 비교 단가 중앙절대편차 비율 15% 미만입니다. 브랜드·조망·단지 규모·수리 상태 등은 보정하지 않습니다.</p><h3>실제로 주변보다 더 올랐을까요?</h3><p>과거 4개 반기 말에 5% 이상 저렴했던 엄선 사례 '+num(c[0])+'건 중 이후 6개월 거래를 비교할 수 있는 '+num(c[1])+'건을 확인했습니다. 이 중 '+num(c[2])+'건이 주변 중앙 등락률을 초과했습니다. 상대 등락률 차이 중앙값은 '+c[3]+'%p입니다. 표본은 반복될 수 있고 당시 신고·정정 전 원본을 복원하지 못했습니다. 싼 가격만으로 향후 수익을 설명하기 어렵습니다.</p><h3>미래 가치는 조건별 점수입니다</h3><p>각 지표는 0~100점으로 제한합니다. 가격 흐름은 단지 예상 등락률과 지역 흐름만 적용한 전망 대비 차이에 각각 최대 ±25점을 둡니다. 단지 등락률을 x(%), 지역 대비 차이를 y(%p)로 두면 50 + 25 × tanh(x/10) + 25 × tanh(y/2)입니다. 가격·거래량 지표 안에서는 이 값 80%와 거래량 점수 20%를 합칩니다. 거래량 점수는 같은 면적의 최근 6개월 매매 건수 n으로 100 × n ÷ (n + 10)입니다. 거래량이 많은 대단지에 유리할 수 있습니다.  공통 입지는 교통 25, 통학 20, 상권 20, 공원 10, 의료 10, 주차 5를 합산해 100점으로 환산합니다. 교통·통학 필수, 75점 미만 자료는 보류합니다. 거리 점수는 110에서 직선거리 ÷ 기준거리 × 100을 뺍니다. 철도 1.8km와 버스 750m는 65:35, 통학구역 학교 1.6km와 학습시설 1km는 80:20, 공원 1.3km, 상권·의료는 1km 업종별 최단거리로 계산합니다. 수록 반경에 없는 업종은 기여도가 0입니다. 주차는 세대당 1.5대에서 만점입니다.</p><p>수요는 50점에 연간 순이동 100명당 1점을 가감한 값과 지역별 대규모 사업장 국민연금 가입자 수 백분위의 평균입니다. 인구 규모가 큰 지역에 유리할 수 있습니다. 공급은 100점에서 연간 실거래 건수 대비 미분양 비율의 2배, 연평균 공고 물량 비율을 각각 백분율로 뺀 점수의 평균입니다. 공급 부담은 100에서 공급 점수를 뺍니다. 수요와 공급은 각각 2개 지표에 비중을 절반씩 배분합니다. 지표가 빠지면 해당 비중을 제외합니다. 입주 공고가 없거나 확인되지 않은 경우는 공급 0세대로 간주하지 않습니다.</p><p>금리 부담은 매매 중앙값의 절반을 30년 원리금균등으로 빌릴 때 월 상환액(만원)을 P로 두고 100 ÷ (1 + P/200)으로 계산합니다. 월 200만원은 50점으로 두었습니다. 가중치는 직접 바꿀 수 있습니다. 누락 요소를 제외하고 나머지 비중을 환산합니다. 입지 점수·전망과 75% 이상의 평가 비중이 있어야 종합점수와 순위를 표시합니다.</p><p>단지 중심 기준은 가격 전망과 거래량을 합쳐 71%, 생활 접근성에 29%를 둡니다. 시 단위 수급과 개인 대출 가정이 여러 단지의 순위를 함께 움직이는 영향을 줄이기 위해 기존 두 항목의 비율 50 대 20을 합계 100으로 환산하고 반올림했습니다. 수요·공급·대출 포함을 고르면 종전의 50·20·12·12·6%를 적용합니다. 단지 중심 기준에서도 전망에는 지역 시세와 금리 변화가 쓰입니다. 같은 시에는 인구 이동과 공급 자료가 공통으로 적용될 수 있습니다. 과거 비교는 현재 입지와 수급 자료를 고정한 조건부 결과입니다. 개발 계획은 취소·지연될 수 있어 점수에서 제외했습니다.</p><p><a href="https://stat.molit.go.kr/portal/cate/statMetaView.do?hFormId=5328&amp;hRsId=32" target="_blank" rel="noopener">국토부 미분양</a> · <a href="https://www.data.go.kr/data/15012890/standard.do" target="_blank" rel="noopener">도시공원</a> · <a href="https://github.com/sdgunno1/youngkkeulNoNo" target="_blank" rel="noopener">청약홈·통계청·국민연금·생활시설 자료 모음</a></p></article>')
}
function tune(){
  pop('미래 가치 기준 조정','<div class="toolForm"><p class="hint">비중은 합계 100%로 환산합니다. 금리를 점수에 반영하려면 금리 부담 비중을 0보다 크게 입력하세요.</p>'+choose('tuneH','예상 기간',periodsF.map((n,i)=>[i,n]),lab.h)+groupTitles.map((k,i)=>numField('wt'+i,k+' 비중',lab.weights[i],0,100)).join('')+numField('tuneR','대출 금리 (%)',lab.interest,0,30)+'<button class="primary" data-do="applyTune">새 기준 적용</button><button class="more" data-do="resetTune">초기값 복원</button></div>')
}
function openValue(sort='under',local=false){
  state.type=0;lab.sort=sort;league.page=1;
  if(local)Object.assign(league,{province:meta.places[chosen[0]][0],code:chosen[0],dong:'',band:state.size??-1,min:3,cap:0});
  setTab('value')
}
Object.assign(commands,{
  value:()=>openValue(lab.sort),localValue:()=>openValue('under',true),explainValue,tune,
  research:()=>{state.panel='research';state.type=0;state.metric='price';if(narrowScreen.matches)layout('detail');drawFilters();renderDetail();drawMarkers();$('#detail').scrollTop=0},
  resetTune:()=>{Object.assign(lab,{weights:valuePresets[0].slice(),interest:4,h:1});tune()},
  applyTune:()=>{
    const n=$$('#popbody input');if(n.some(i=>!i.reportValidity()))return;
    const w=n.slice(0,5).map(i=>+i.value),sum=w.reduce((a,b)=>a+b,0);
    if(!sum){n[0].focus();n[0].setCustomValidity('한 항목 이상에 비중을 주세요.');n[0].reportValidity();n[0].oninput=()=>n[0].setCustomValidity('');return}
    const weights=w.map(k=>Math.floor(100*k/sum));weights[w.indexOf(Math.max(...w))]+=100-weights.reduce((a,b)=>a+b,0);
    Object.assign(lab,{weights,interest:+$('#tuneR').value,h:+$('#tuneH').value});closePop();league.page=1;refreshLab()
  }
});
document.addEventListener('click',event=>{
 const el=event.target.closest('button');if(!el)return;
 const v=el.dataset;
 if(v.valuePreset!=null&&valuePresets[+v.valuePreset]){
   lab.weights=valuePresets[+v.valuePreset].slice();league.page=1;renderValue();return
 }
 if(v.potential!=null){state.size=+v.potential>=0?+v.potential:null;openValue('potential',true);return}
 if(v.vtab){lab.sort=v.vtab;league.page=1;renderValue();setHash()}
 if(v.peer!=null)selectApt(all[+v.peer],false,false,+v.b,'research');
 if(v.vrow!=null){
   const {a,r,deal}=lab.rows[+v.vrow];state.type=0;state.period=6;
   if(deal){selectApt(a,false,false,r[2],'actual');pop('낮은 실거래 근거','<article><h3>'+esc(a[3])+' '+deal[4]+'㎡</h3>'+labRow(ymd(deal[2])+' · '+deal[3]+'층',money(deal[5]))+labRow('이전 '+deal[7]+'건 단가 기준',money(deal[6]))+'<p class="hint">같은 면적대 3층 이상 중개 거래를 기준으로 계산했습니다. 이미 체결된 계약이며 현재 매도 의사나 호가는 확인할 수 없습니다.</p><button class="more" data-do="close">실거래 보기</button>'+jumpBtn('실제 호가 비교하기','offers')+'</article>');return}
   selectApt(a,false,false,r[2],'research')
 }
});
document.addEventListener('change',e=>{if(['strict','wider'].includes(e.target.id)){lab[e.target.id]=e.target.checked;league.page=1;renderValue()}});

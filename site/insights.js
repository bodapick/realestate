'use strict';
let stats,byBand,statsFailed=false;
state.panel='actual';
state.horizon=1;
const periodsF=['6개월','1년','2년'],monthsF=[6,12,24];

function sourceLabel(){
  return feedNote()+(meta.official?.length?'최근 '+meta.official.length+'개 완료 월은 국토부 Open API에서 직접 갱신했습니다.'+(meta.substituted?.length?'<br>공개 재집계 자료로 보완한 지역과 기간 · '+meta.substituted.map(([t,c,m])=>esc((meta.places[c]||[c]).slice(0,2).join(' '))+' '+ym(m)+' '+(t==='rent'?'전세':'매매')).join(', '):''):'공개 자료 모음에서 가져온 국토부 실거래 신고 자료입니다. 실시간 조회가 아닙니다.')
}
function statsError(){statsFailed=true;if(meta)statsReady()}
async function initStats(encoded){
  try{
    stats=await unpack(encoded);statsReady()
  }catch(e){console.error(e);statsError()}
}
function statsReady(){
  if(!all||!meta||!stats&&!statsFailed)return;
  if(stats&&!byBand){
    if(stats.end!==meta.months.at(-1)||stats.rank.some(r=>!all[r[0]])){stats=null;statsFailed=true}
    else{
      byBand=all.map(()=>[new Map(),new Map()]);
      for(const r of stats.rank)byBand[r[0]][r[1]].set(r[2],r)
    }
  }
  if(state.tab==='map'&&records){renderDetail();drawMarkers()}else if(browse.active&&state.size!=null)drawMarkers();if(reach.active)renderScope();checkPins()
  if(state.tab==='future'||state.tab==='rank')renderRank();if(state.tab==='value')renderValue()
}
const missingStats=()=>staged?dataStatus(['stats'],'retryAnalysis'):'<p class="blank">'+(statsFailed?'분석 자료를 읽지 못했습니다. 새로고침하거나 파일 구성을 확인해 주세요.':'전국 단지의 순위와 전망을 준비하고 있습니다.')+'</p>';
function getRow(id,band,t=0){return byBand?.[id]?.[t].get(band)}
function prediction(r){return r&&r[1]===0&&stats?.pred[r[0]]?.[r[2]]}
function bestRow(id,predict=false,t=0){
  let pick;
  if(!byBand)return;
  for(const row of byBand[id][t].values()){
    if(row[2]<0||!row[7]||predict&&!prediction(row))continue;
    if(!pick||row[7][0]>pick[7][0]||row[7][0]===pick[7][0]&&row[3]>pick[3])pick=row;
  }
  return pick
}
function activeRow(a){
  return state.size!=null?getRow(a.id,state.size,state.type):bestRow(a.id,!state.type,state.type)||bestRow(a.id,false,state.type)
}
const asOf=()=>ym(meta.months.at(-1));
const horizonDate=h=>{const end=meta.months.at(-1);const d=new Date(Date.UTC(+end.slice(0,4),+end.slice(4)-1+monthsF[h],1));return d.toISOString().slice(0,7).replace('-','.')};
function scenario(r,h){
  const p=prediction(r);
  if(!p)return null;
  const center=r[7][1]*(1+p[h+2]/10000),logerr=stats.eval[monthsF[h]].all[3];
  return {mid:center,lo:center*Math.exp(-logerr),hi:center*Math.exp(logerr),change:p[h+2]/100};
}
const pretty=v=>v>=10000?(v/10000).toFixed(2)+'억':num(Math.round(v))+'만';
const bandName=b=>b<0?'전체 면적':b+'㎡대';
const miniHouse='<svg width="21" height="21" viewBox="0 0 22 22" aria-hidden="true"><path stroke="#fff" stroke-width="1.4" fill="#6058db" d="M2 9 11 2 20 9V19H2Z"/><path d="M8 11v3m6-3v3" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/></svg>';
const roof='<svg class="roof" viewBox="0 0 78 26" aria-hidden="true"><path d="M0 26V22Q0 19 5 17L34 3Q39 .5 44 3L73 17Q78 19 78 22V26Z" fill="currentColor"/><path d="M34 13v5M44 13v5" stroke="white" stroke-width="3.8" stroke-linecap="round"/></svg>';
function pickRow(a){
  return state.size==null?bestRow(a.id,true):getRow(a.id,state.size,0)
}
function pinSummary(a){
  if(state.metric==='forecast'){
    const r=pickRow(a),f=scenario(r,state.horizon);
    return f?[r[3],r[2],f.mid,r[8][0]]:null
  }
  if(state.size==null)return summary(a);
  if(!bandReady(state.size))return null;
  const r=getRow(a.id,state.size,state.type)||bandRows.get(state.size)?.get(2*a.id+state.type);
  const fresh=newRows(a,state.type).filter(x=>area(x[1])===state.size);
  const rolling=(r?.[8]?.[0]??r?.year??0)+fresh.length-(meta.feed?.expired?.[a.id]?.[state.type]?.[state.size]||0);
  if(fresh.length)return [...fresh[0].slice(0,3),rolling];
  if(!r&&a===chosen&&records){
    const q=records[state.type].find(r=>area(r[1])===state.size);
    if(q)return [q[0],q[1],q[2],0]
  }
  return r?(byBand?[r[3],r[4],r[5],rolling]:[r.day,r.size,r.price,rolling]):null
}
function housePin(a,vol,predict){
  const r=pinSummary(a),pick=predict?pickRow(a):null;
  const f=predict?scenario(pick,state.horizon):null;
  const amount=predict?short(f.mid):vol?num(r[3])+'건':short(r[2]),caption=predict?bandName(pick[2]):vol?'12개월':bandName(area(r[1]));
  const tag=predict?pct(f.change):vol?short(r[2]):'거래 '+num(r[3]);
  const title=a[3]+' · '+(predict?caption+' '+periodsF[state.horizon]+' 예상 '+pretty(f.mid)+' ('+pct(f.change)+')':kind()+' '+r[1]+'㎡ '+money(r[2])+'원 · '+ymd(r[0])+' / 12개월 '+r[3]+'건');
  return {band:predict?pick[2]:state.size,cls:predict?(f.change>0?'pos':f.change<0?'neg':'stable'):'',hint:title,
    html:(a===chosen?'<em>'+esc(a[3])+'</em>':'')+roof+'<div class="houseData"><small>'+caption+'</small><b>'+amount+'</b><span>'+tag+'</span></div>'}
}
function panelBar(){
  return '<div class="subtabs"><button class="'+(state.panel==='actual'?'on':'')+'" data-do="actual">실거래</button><button class="'+(state.panel==='estimate'?'on':'')+'" data-do="estimate">가격 전망</button><button class="'+(state.panel==='research'?'on':'')+'" data-do="research">가치 분석</button><button data-do="localRank">순위</button><button data-do="addCurrent">'+icon('chart',14)+'비교</button></div>'
}
function quickInsight(a){
  const card=a.card;
  if(!byBand&&!card)return '';
  const local=(t,b)=>card.rank.find(q=>q[0]===t&&q[1]===b);
  let r=byBand?activeRow(a):null,preview;
  if(!byBand){
    const rows=card.rank.filter(q=>q[0]===state.type&&(state.size==null||q[1]===state.size));
    rows.sort((x,y)=>y[3][0]-x[3][0]||y[2]-x[2]);
    const best=(!state.type&&rows.find(q=>card.pred?.[q[1]]))||rows[0];
    if(!best)return '';
    r={2:best[1],7:best[3]};
    const p=!state.type&&card.pred?.[best[1]];
    if(p)preview={mid:best[3][1]*(1+p[state.horizon+2]/10000),change:p[state.horizon+2]/100}
  }
  if(!r?.[7])return '';
  const f=byBand?scenario(r,state.horizon):preview;
  if(f)return '<button class="previewF" data-do="estimate"><span>'+icon('chart',16)+' '+bandName(r[2])+' · '+periodsF[state.horizon]+' 예상<small>기준 '+short(r[7][1])+' 대비</small></span><strong>'+pretty(f.mid)+'</strong>'+rate(f.change)+icon('next',14)+'</button>';
  const v=byBand?getRow(a.id,r[2],1-state.type):{7:local(1-state.type,r[2])?.[3]};
  if(v?.[7]?.[0]>=3&&r[7][0]>=3){
    const ratio=100*(state.type?r[7][1]/v[7][1]:v[7][1]/r[7][1]);
    return '<button class="previewF" data-do="addCurrent"><span>'+bandName(r[2])+' · 6개월 전세가율</span><b>'+ratio.toFixed(1)+'%</b>비교 '+icon('next',13)+'</button>'
  }
  return ''
}
function forecastGraph(r){
  const fs=[0,1,2].map(h=>scenario(r,h)),base=r[7][1];
  const xs=[16,85,164,310],lo=Math.min(base,...fs.map(f=>f.lo)),hi=Math.max(base,...fs.map(f=>f.hi));
  const pos=v=>115-96*(v-lo)/(hi-lo||1),line=key=>[base,...fs.map(f=>f[key])].map((v,i)=>xs[i]+','+pos(v));
  const fill=line('lo').concat(line('hi').reverse()).join(' ');
  return '<svg class="fan" viewBox="0 0 332 155" role="img" aria-label="6개월, 1년, 2년 예상 가격과 과거 오차 범위"><path d="M16 '+pos(base)+'H316" stroke="#aaaec6" stroke-dasharray="4 3"/><polygon points="'+fill+'" fill="#e7e3fe"/><polyline points="'+line('mid').join(' ')+'" fill="none" stroke="#5646da" stroke-width="2.6"/>'+[base,...fs.map(f=>f.mid)].map((v,i)=>'<circle cx="'+xs[i]+'" cy="'+pos(v)+'" r="4.7" stroke="white" stroke-width="2" fill="#5141d7"/><text x="'+xs[i]+'" y="'+(pos(v)-10)+'" text-anchor="'+(!i?'start':i===3?'end':'middle')+'">'+pretty(v)+'</text><text x="'+xs[i]+'" y="142" text-anchor="middle" class="axis">'+['기준',...periodsF][i]+'</text>').join('')+'</svg>'
}
function forecastPanel(a){
  if(!byBand)return missingStats();
  const r=activeRow(a),p=prediction(r),feature=stats.features[a[0]];
  const choices=[...byBand[a.id][0].values()].filter(prediction);
  if(!p)return '<section class="insufficient"><h2>예상 가격을 계산하기 어렵습니다</h2><p>같은 면적대에서 최근 6개월 매매가 3건 이상이고, 앞뒤 3개월에 각각 거래가 있어야 합니다. '+(r?.[7]?.[0]?'이 면적대는 6개월 동안 '+r[7][0]+'건 거래됐습니다.':'')+'</p>'+(choices.length?'<p>전망을 볼 수 있는 면적</p><div class="sizes">'+choices.map(v=>'<button data-size="'+v[2]+'">'+bandName(v[2])+'</button>').join('')+'</div>':'<button class="more" data-do="localFuture">지역 내 전망 순위 보기</button>')+'<button class="more" data-do="method">계산 기준과 검증 결과</button></section>';
  let body='<section class="projection"><div class="row"><h2>'+bandName(r[2])+' 예상 매매가</h2><button class="explain" data-do="method">'+icon('info',15)+' 산출 기준</button></div><div class="subtitle">'+asOf()+' 기준 · '+(state.size==null?'추정 가능한 면적 중 거래 최다 · ':'')+'6개월 '+r[7][0]+'건</div><div class="baseprice">'+money(r[7][1])+'원 <small>6개월 중앙값</small></div>'+forecastGraph(r)+'<div class="flegend"><i></i>예상 중앙값 <i></i>과거 오차를 반영한 범위</div><div class="ftable">';
  for(let h=0;h<3;h++){
    const f=scenario(r,h);
    body+='<div><span>'+periodsF[h]+' 뒤<small>'+horizonDate(h)+'</small></span><strong>'+pretty(f.mid)+'<small>'+short(f.lo)+' ~ '+short(f.hi)+'</small></strong>'+rate(f.change)+'</div>'
  }
  body+='</div><p class="hint">해당 월까지 6개월간 체결될 매매의 예상 중앙값입니다. 실제 거래가는 범위를 벗어날 수 있습니다.</p></section>';
  const rent=getRow(a.id,r[2],1)?.[7];
  body+='<section class="signals"><h2>가격에 반영한 지표</h2><div>단지 '+bandName(r[2])+' · 직전 3개월 대비 '+rate(p[0]/100)+'</div><div>'+esc(feature[2])+' 매매지수 · 26주 '+rate(feature[0]/100)+'</div><div>'+esc(feature[2])+' 전세지수 · 26주 '+rate(feature[1]/100)+'</div><div>지역 내 유사 거래 흐름 · 3개월 '+(feature[4]==null?'<b>매매지수 대체</b>':rate(feature[4]/100))+'</div><p class="hint">지수 기준일 '+esc(feature[3])+' · 지역 내 비교 가능한 단지와 면적 조합 '+feature[5]+'개. 거래가 적으면 단지 변화의 비중을 줄입니다.</p>';
  if(rent&&rent[0]>=3)body+='<div>동일 면적대 전세가율 · 6개월 <b>'+(100*rent[1]/r[7][1]).toFixed(1)+'%</b></div><div>매매·전세 중앙값 차이 <b>'+(r[7][1]<rent[1]?'-':'')+money(Math.abs(r[7][1]-rent[1]))+'원</b></div>';
  body+='<button class="primary" data-do="localFuture">같은 지역 전망 순위 '+icon('next',14)+'</button></section>';
  body+='<section class="stress"><h2>다른 가정으로 계산해 보기</h2><label>연간 가격 변동률 <output id="stressVal">0%</output></label><input id="stressSlider" type="range" aria-label="직접 가정하는 연간 가격 변동률" min="-15" max="15" value="0" step="0.5" data-base="'+r[7][1]+'"><div class="range"><span>−15%</span><span>0%</span><span>+15%</span></div><div class="trial" id="trial">'+manualScenario(r[7][1],0)+'</div><p class="hint">기준 가격에 직접 정한 연간 변동률을 복리로 적용합니다. 위의 전망과 순위에는 영향을 주지 않습니다.</p></section>';
  const last=records?.[0]?.find(t=>area(t[1])===r[2]),g=locationGrade(a);
  if(last)body+='<section class="signals"><h2>최근 거래와 전망 기준 비교</h2>'+kv(ymd(last[0])+' · '+last[3]+'층',money(last[2]))+kv('6개월 중앙값과 차이',rate((last[2]/r[7][1]-1)*100))+'<p class="hint">최근 한 건은 층과 개별 조건에 따라 달라집니다. 전망의 출발점은 완료월까지 6개월의 거래 중앙값입니다.</p></section>';
  if(g)body+='<section class="signals"><h2>입지와 미래 가치</h2>'+kv('공통 입지 · 자료 '+g.available+'/90',pts(g.total))+'<p class="hint">교통·통학·상권·의료 등은 미래 가치 점수에 반영합니다. 입지 점수를 가격 상승률로 환산하지 않습니다.</p><div class="rFlex"><button data-do="grade">입지 근거</button><button data-do="research">미래 가치 비교</button></div></section>';
  return body+'<footer>과거 관측자료를 바탕으로 만든 참고용 시나리오입니다. 금리, 공급 계획, 정비사업과 개별 매물 상태는 포함하지 않습니다. <button data-do="method">기간별 오차 확인</button></footer>'
}
function manualScenario(base,v){
  return monthsF.map((h,i)=>'<span>'+periodsF[i]+' 뒤<b>'+pretty(base*(1+v/100)**(h/12))+'</b></span>').join('')
}
document.addEventListener('input',e=>{
  const el=e.target;
  if(el.id==='stressSlider'){$('#stressVal').textContent=(el.value>0?'+':'')+el.value+'%';$('#trial').innerHTML=manualScenario(+el.dataset.base,+el.value)}
});
function forecastInfo(){
  if(!stats)return pop('산출 기준',missingStats());
  let s='<article class="method"><h3>무엇을 예상하나요?</h3><p>'+asOf()+'까지 6개월간 같은 단지, 같은 전용면적대의 매매 중앙값을 기준으로 합니다. 각 목표 월을 마지막으로 하는 6개월의 매매 중앙값을 예상합니다. 예를 들어 84㎡대는 84㎡ 이상 85㎡ 미만입니다.</p><p>최근 6개월에 3건 이상, 각 3개월 구간에 1건 이상 거래된 경우만 계산합니다. 단지당 하나씩 보는 순위는 계산 가능한 면적 중 최근 6개월 거래가 가장 많은 면적을 씁니다.</p><h3>과거 자료로 검증한 결과</h3><p>과거 기준일에 계산한 값과 이후 실제 중앙값을 비교한 절대오차율의 중앙값입니다. ‘유지’는 기준 가격이 그대로였다고 가정한 경우입니다.</p><table><thead><tr><th>기간</th><th>시점</th><th>비교 수</th><th>전망</th><th>유지</th></tr></thead><tbody>';
  monthsF.forEach((h,i)=>{const v=stats.eval[h],a=v.all;s+='<tr><td>'+periodsF[i]+'</td><td>'+Object.keys(v.cuts).length+'회</td><td>'+num(a[0])+'</td><td>'+a[1]+'%</td><td>'+a[2]+'%</td></tr>'});
  s+='</tbody></table><p>검증은 거래일 기준으로 과거를 재구성했습니다. 목표 기간에도 3건 이상 거래된 경우만 포함했습니다. 같은 단지가 반복되고 기간이 겹칩니다. 신고 지연, 해제와 통계 개정 전 상태는 복원하지 못했습니다. 2년 전망은 검증 시점이 3개뿐입니다.</p><p>범위는 전체 검증 사례에서 실제값과 예상값 비율의 절대 로그 오차 중 80번째 백분위수를 이용해 표시합니다. 새로운 거래가 이 안에 들 확률을 뜻하지 않습니다.</p>';
  s+='<details><summary>시점별 검증 결과</summary>'+monthsF.map((h,i)=>'<h3>'+periodsF[i]+'</h3><table><thead><tr><th>기준 월</th><th>비교 수</th><th>전망</th><th>유지</th></tr></thead><tbody>'+Object.entries(stats.eval[h].cuts).map(([m,r])=>'<tr><td>'+ym(m)+'</td><td>'+num(r[0])+'</td><td>'+r[1]+'%</td><td>'+r[2]+'%</td></tr>').join('')+'</tbody></table>').join('')+'</details>';
  s+='<h3>계산에 쓴 가정</h3><p>지역 매매지수 55%, 전세지수 20%, 지역 내 동일 단지·면적대의 가격 흐름 25%를 반영합니다. 한국부동산원 지수는 기준 월 말 7일 전까지의 최근 26주 변화입니다. 시군구 지수가 없으면 시도, 전국 순으로 대체합니다.</p><p>지역 거래 흐름은 각 3개월에 2건 이상 거래된 단지·면적 조합의 중앙값 변화를 다시 중앙값으로 집계합니다. 10개 미만이면 지역 매매지수를 사용합니다.</p><details><summary>수식과 가중치 보기</summary><p>변화는 로그 비율로 계산합니다. 3개월 변화는 두 배로 환산하고 입력 신호는 −0.12에서 +0.12로 제한합니다. 지역 혼합 신호를 R, 단지의 환산 신호를 A, 앞뒤 3개월 거래 건수 중 작은 값을 n이라고 놓습니다.</p><p>단지 보정 D = 0.35 × n ÷ (n + 5) × (A − R). 6개월, 1년, 2년의 로그 변화는 각각 0.95R + 0.95D, 1.35R + 0.80D, 1.70R + 0.55D입니다. 이 값의 자연지수에 기준 중앙값을 곱합니다. 가중치는 장기로 갈수록 개별 신호를 줄이도록 설정한 가정입니다.</p></details><p>미래의 매도가, 상승 확률 또는 투자 수익을 보장하지 않습니다. 개발계획, 대출 이자, 세금, 거래 비용과 개별 주택의 상태는 반영하지 않았습니다.</p><p><a href="https://www.reb.or.kr/r-one/portal/bbs/rpt/selectBulletinPage.do?bbsCd=RPT&seq=3140" target="_blank" rel="noopener">한국부동산원 조사</a> · <a href="https://www.data.go.kr/data/15126468/openapi.do" target="_blank" rel="noopener">국토부 자료</a></p></article>';
  const panel='<h3>전망 상위권의 실제 결과</h3><p>전용 84㎡대만 비교했습니다. 시군구별 예상 상승률 상위 20% 중, 이후 실제 등락률이 그 지역의 84㎡대 중앙 등락률보다 높았던 비율입니다. 가격이 덜 내린 경우도 포함합니다.</p><table><thead><tr><th>기간</th><th>상위권</th><th>확인 가능</th><th>중앙값 초과</th></tr></thead><tbody>'+monthsF.map((h,i)=>{const v=stats.eval[h].top84;return '<tr><td>'+periodsF[i]+'</td><td>'+num(v[0])+'</td><td>'+num(v[1])+'</td><td>'+(v[2]/v[1]*100).toFixed(1)+'%</td></tr>'}).join('')+'</tbody></table><p>예상과 이후 실거래를 비교할 수 있는 단지가 10곳 이상인 시군구만 포함했습니다. 예상 시점의 상위 20%를 소수점 이하 버림으로 정하고, 이후 6개월 구간에 거래가 3건 이상인 경우만 확인했습니다. 기준 시점이 달라지면 같은 단지가 다시 포함됩니다.</p>';
  pop('전망 계산과 과거 오차',s.replace('<h3>계산에 쓴 가정',panel+'<h3>계산에 쓴 가정'))
}
Object.assign(commands,{
  method:forecastInfo,
  estimate:()=>{state.panel='estimate';state.type=0;state.metric='forecast';drawFilters();drawMarkers();renderDetail();$('#detail').scrollTop=0},
  actual:()=>{state.panel='actual';state.metric='price';drawFilters();drawMarkers();renderDetail();$('#detail').scrollTop=0}
});

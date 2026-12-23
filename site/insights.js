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
      compactOutlook=null
    }
  }
  if(state.tab==='map'&&records){renderDetail();drawMarkers()}else if(browse.active&&state.size!=null)drawMarkers();if(reach.active)renderScope();checkPins()
  if(state.tab==='future'||state.tab==='rank')renderRank();if(state.tab==='value')renderValue()
}
const missingStats=()=>staged?dataStatus(['stats'],'retryAnalysis'):'<p class="blank">'+(statsFailed?'분석 자료를 읽지 못했습니다. 새로고침하거나 파일 구성을 확인해 주세요.':'전국 단지의 순위와 전망을 준비하고 있습니다.')+'</p>';
function getRow(id,band,t=0){return byBand?.[id]?.[t].get(band)}
function prediction(r){return r&&r[1]===0&&outlookData()?.pred[r[0]]?.[r[2]]}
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
  const center=r[7][1]*(1+p[h+2]/10000),logerr=rangeError(all[r[0]],h);
  return {mid:center,lo:center*Math.exp(-logerr),hi:center*Math.exp(logerr),change:p[h+2]/100};
}
const pretty=v=>v>=10000?(v/10000).toFixed(2)+'억':num(Math.round(v))+'만';
const bandName=b=>b<0?'전체 면적':b+'㎡대';
const miniHouse='<svg width="21" height="21" viewBox="0 0 22 22" aria-hidden="true"><path stroke="#fff" stroke-width="1.4" fill="#6058db" d="M2 9 11 2 20 9V19H2Z"/><path d="M8 11v3m6-3v3" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/></svg>';
const roof='<svg class="roof" viewBox="0 0 78 26" aria-hidden="true"><path d="M0 26V22Q0 19 5 17L34 3Q39 .5 44 3L73 17Q78 19 78 22V26Z" fill="currentColor"/><path d="M34 13v5M44 13v5" stroke="white" stroke-width="3.8" stroke-linecap="round"/></svg>';
function pickRow(a){
  return byBand?(state.size==null?bestRow(a.id,true):getRow(a.id,state.size,0)):compactRow(a,state.size)
}
function pinSummary(a){
  if(state.metric==='forecast'){
    const r=pickRow(a),f=scenario(r,state.horizon);
    return f?[r[3],r[2],f.mid,r[8][0]]:null
  }
  if(state.size==null)return summary(a);
  if(!bandReady(state.size))return null;
  const r=getRow(a.id,state.size,state.type)||bandRows.get(state.size)?.get(2*a.id+state.type);
  const update=latestBand(a,state.type,state.size);
  const rolling=(r?.[8]?.[0]??r?.year??0)+(update?.[0]||0);
  if(update?.[1])return [update[1],update[2],update[3],rolling];
  if(!r&&a===chosen&&records){
    const q=records[state.type].find(r=>area(r[1])===state.size);
    if(q)return [q[0],q[1],q[2],0]
  }
  return r?(byBand?[r[3],r[4],r[5],rolling]:[r.day,r.size,r.price,rolling]):null
}
function housePin(a,vol,predict){
  const r=pinSummary(a),pick=predict?pickRow(a):null;
  const f=predict?scenario(pick,state.horizon):null;
  const amount=predict?short(f.mid):vol?num(r[3])+'건':short(r[2]),caption=predict?bandName(pick[2]):vol?'12개월':unitInfo(a,r[1]).label||bandName(area(r[1]));
  const tag=predict?pct(f.change):vol?short(r[2]):'거래 '+num(r[3]);
  const hint=predict?{type:0,label:periodsF[state.horizon]+' 전망',price:f.mid,unit:caption+' · '+pct(f.change),note:'매매 예상 중앙값 · '+horizonDate(state.horizon)+' 기준'}:tradeTip(r);
  return {band:predict?pick[2]:state.size,cls:predict?(f.change>0?'pos':f.change<0?'neg':'stable'):'',hint,
    html:(a===chosen?'<em>'+esc(a[3])+'</em>':'')+roof+'<div class="houseData"><small>'+caption+'</small><b>'+amount+'</b><span>'+tag+'</span></div>'}
}
function panelBar(){
  return '<div class="subtabs"><button class="'+(state.panel==='actual'?'on':'')+'" data-do="actual">실거래</button><button class="'+(state.panel==='estimate'?'on':'')+'" data-do="estimate">가격 전망</button><button class="'+(state.panel==='research'?'on':'')+'" data-do="research">미래 가치</button><button data-do="localRank">순위</button><button data-do="addCurrent">'+icon('chart',14)+'비교</button></div>'
}
function quickInsight(a){
  const card=a.card;
  if(!byBand&&!card)return '';
  const h=state.horizon,rows=card?.rank||[];
  const sale=rows.filter(q=>q[0]===0&&(state.size==null||q[1]===state.size)&&card.pred?.[q[1]])
    .sort((x,y)=>y[3][0]-x[3][0]||y[2]-x[2])[0];
  const r=byBand?pickRow(a):null;
  const p=byBand?prediction(r):card?.pred?.[sale?.[1]];
  const band=byBand?r?.[2]:sale?.[1],v=byBand?r?.[7]:sale?.[3];
  const title=periodsF[h]+' 매매 전망';
  const body=p&&v?'<span>'+title+'<small>'+sizeName(a,band)+' · 기준 '+short(v[1])+'</small></span><strong>'+pretty(v[1]*(1+p[h+2]/10000))+'</strong>'+rate(p[h+2]/100):
    '<span>매매 전망 · 거래 표본 부족<small>기준 확인과 가정별 가격 계산</small></span>';
  const forecast='<button class="previewF" data-do="estimate">'+icon('chart',19)+body+icon('next',15)+'</button>';
  if(!state.type)return forecast;
  const b=state.size??(records[1][0]?area(records[1][0][1]):null);
  const totals=[0,1].map(t=>getRow(a.id,b,t)?.[7]||rows.find(q=>q[0]===t&&q[1]===b)?.[3]);
  if(!totals.every(q=>q?.[0]>=3))return forecast;
  return '<button class="leaseRatio" data-do="addCurrent">'+bandName(b)+' 전세가율 · 6개월 <b>'+(100*totals[1][1]/totals[0][1]).toFixed(1)+'%</b>'+icon('next',14)+'</button>'+forecast
}
function forecastGraph(r){
  const fs=[0,1,2].map(h=>scenario(r,h)),base=r[7][1];
  const xs=[16,85,164,310],lo=Math.min(base,...fs.map(f=>f.lo)),hi=Math.max(base,...fs.map(f=>f.hi));
  const pos=v=>115-96*(v-lo)/(hi-lo||1),line=key=>[base,...fs.map(f=>f[key])].map((v,i)=>xs[i]+','+pos(v));
  const fill=line('lo').concat(line('hi').reverse()).join(' ');
  return '<svg class="fan" viewBox="0 0 332 155" role="img" aria-label="6개월, 1년, 2년 예상 가격과 과거 오차 범위"><path d="M16 '+pos(base)+'H316" stroke="#aaaec6" stroke-dasharray="4 3"/><polygon points="'+fill+'" fill="#e7e3fe"/><polyline points="'+line('mid').join(' ')+'" fill="none" stroke="#5646da" stroke-width="2.6"/>'+[base,...fs.map(f=>f.mid)].map((v,i)=>'<circle cx="'+xs[i]+'" cy="'+pos(v)+'" r="4.7" stroke="white" stroke-width="2" fill="#5141d7"/><text x="'+xs[i]+'" y="'+(pos(v)-10)+'" text-anchor="'+(!i?'start':i===3?'end':'middle')+'">'+pretty(v)+'</text><text x="'+xs[i]+'" y="142" text-anchor="middle" class="axis">'+['기준',...periodsF][i]+'</text>').join('')+'</svg>'
}
function manualScenario(base,v){
  return monthsF.map((h,i)=>'<span>'+periodsF[i]+' 뒤<b>'+pretty(base*(1+v/100)**(h/12))+'</b></span>').join('')
}
document.addEventListener('input',e=>{
  const el=e.target;
  if(el.id==='stressSlider'||el.id==='manualPrice'){
    const price=$('#manualPrice'),v=+$('#stressSlider').value;
    $('#stressVal').textContent=(v>0?'+':'')+v+'%';
    $('#trial').innerHTML=price.validity.valid&&+price.value>0?manualScenario(+price.value,v):'금액을 만원 단위로 입력하세요.'
  }
});
function forecastInfo(){
  const stats=outlookData();
  if(!stats)return pop('산출 기준',missingStats());
  let s='<article class="method"><h3>무엇을 예상하나요?</h3><p>'+asOf()+'까지 6개월간 같은 단지, 같은 전용면적대의 매매 중앙값을 기준으로 합니다. 각 목표 월을 마지막으로 하는 6개월의 매매 중앙값을 예상합니다. 예를 들어 84㎡대는 84㎡ 이상 85㎡ 미만입니다.</p><p>최근 6개월에 3건 이상, 각 3개월 구간에 1건 이상 거래된 경우만 계산합니다. 단지당 하나씩 보는 순위는 계산 가능한 면적 중 최근 6개월 거래가 가장 많은 면적을 씁니다.</p><h3>과거 자료로 검증한 결과</h3><p>과거 기준일에 계산한 값과 이후 실제 중앙값을 비교한 절대오차율의 중앙값입니다. ‘유지’는 기준 가격이 그대로였다고 가정한 경우입니다.</p><table><thead><tr><th>기간</th><th>시점</th><th>비교 수</th><th>전망</th><th>유지</th></tr></thead><tbody>';
  monthsF.forEach((h,i)=>{const v=stats.eval[h],a=v.all;s+='<tr><td>'+periodsF[i]+'</td><td>'+Object.keys(v.cuts).length+'회</td><td>'+num(a[0])+'</td><td>'+a[1]+'%</td><td>'+a[2]+'%</td></tr>'});
  s+='</tbody></table><p>검증은 거래일 기준으로 과거를 재구성했습니다. 목표 기간에도 3건 이상 거래된 경우만 포함했습니다. 같은 단지가 반복되고 기간이 겹칩니다. 신고 지연, 해제와 통계 개정 전 상태는 복원하지 못했습니다. 2년 전망은 검증 시점이 3개뿐입니다.</p><p>범위는 전국 검증의 절대 로그 오차 80번째 백분위수를 사용합니다. 시군구의 확인 표본 200건·시점 3회 이상이면 두 기준 중 더 넓은 범위를 씁니다. 표본 기준은 서비스의 보수적 표시 규칙입니다. 새로운 거래가 이 안에 들 확률을 뜻하지 않습니다.</p>';
  s+='<details><summary>시점별 검증 결과</summary>'+monthsF.map((h,i)=>'<h3>'+periodsF[i]+'</h3><table><thead><tr><th>기준 월</th><th>비교 수</th><th>전망</th><th>유지</th></tr></thead><tbody>'+Object.entries(stats.eval[h].cuts).map(([m,r])=>'<tr><td>'+ym(m)+'</td><td>'+num(r[0])+'</td><td>'+r[1]+'%</td><td>'+r[2]+'%</td></tr>').join('')+'</tbody></table>').join('')+'</details>';
  s+=monthlyReview(stats.eval[12])+changeReport(stats);
  s+='<h3>계산에 쓴 가정</h3><p>지역 매매지수 55%, 전세지수 20%, 지역 내 동일 단지·면적대의 가격 흐름 25%를 반영합니다. 한국부동산원 지수는 기준 월 말 7일 전까지의 최근 26주 변화입니다. 시군구 지수가 없으면 시도, 전국 순으로 대체합니다.</p><p>지역 거래 흐름은 각 3개월에 2건 이상 거래된 단지·면적 조합의 중앙값 변화를 다시 중앙값으로 집계합니다. 10개 미만이면 지역 매매지수를 사용합니다.</p><details><summary>수식과 가중치 보기</summary><p>변화는 로그 비율로 계산합니다. 3개월 변화는 두 배로 환산하고 입력 신호는 −0.12에서 +0.12로 제한합니다. 지역 혼합 신호를 R, 단지의 환산 신호를 A, 앞뒤 3개월 거래 건수 중 작은 값을 n이라고 놓습니다.</p><p>6개월과 1년은 지역 흐름이 약하면 변화를 작게 잡습니다. S는 |R| ÷ 0.02를 0.15~1로 제한한 값입니다. 최근 3개월 중앙값과 6개월 중앙값의 로그 비율을 ±0.08로 제한한 뒤 0.6 × n ÷ (n + 2)를 곱한 값을 M으로 둡니다. 이전 식은 각각 S × (0.95R + M), S × (1.35R + M)입니다.</p><p>지역 흐름이 약하면 추가로 보수적으로 봅니다. T는 |R| ÷ 0.035를 0.25~1로 제한한 값입니다. 6개월·1년은 이전 식에 T와 지역 방향 계수(상승 1.15, 그 외 0.70)를 곱하고, 최근 3개월과 6개월 중앙값의 로그 비율을 ±0.04로 제한해 0.2 × T만큼 더합니다. 2년의 기본 식은 1.70R + 0.55 × 0.35 × n ÷ (n + 5) × (A − R)입니다.</p><p>모든 기간에 각 거래와 6개월 중앙값의 로그 비율을 ±0.07로 제한한 평균을 더합니다. 직전 반기에도 3건 이상이면 두 반기 중앙값의 로그 변화를 ±0.1로 제한하고 0.2 × (1 − T)만큼 뺍니다. 이 값을 ±0.25로 제한하고 아래 보정을 적용합니다.</p><p>단기 기준은 거래별 로그 차이 평균의 70%와 최근 3개월·6개월 중앙값 로그 비율(±0.05)의 20%입니다. 직전 6개월간 기준금리가 0.25%p보다 많이 오르면 기존 식의 비중은 6개월 40%, 1년 20%, 2년 0%입니다. 나머지는 단기 기준에서 금리 상승폭(%p, 최대 1.5)의 0.01배를 뺀 값입니다. 0.25%p 이내 인상은 |R|이 0.02 이하이면 기존 식을 유지하고 이후 0.10까지 선형으로 비중을 낮추되 기간별 하한을 둡니다.</p><p>인상기가 아니면 1년만 보정합니다. 8주·13주 매매지수 변화를 26주로 환산한 뒤 각각 ±0.10으로 제한한 평균을 P로 둡니다. P와 26주 변화(±0.10)의 차이를 ±0.04로 제한해 1/4을 기존 식에 더합니다. 여기에 |P|를 0.015(R 양수) 또는 0.04로 나눈 비중(0.15~1.15)을 적용하고 나머지는 단기 기준으로 채웁니다. 이 결과 2/3와 기존 식 1/3을 합칩니다. 여기까지는 이전 전망식입니다.</p><p>현재는 금리 인상기에 최근 3개월과 6개월의 가격 차이(로그 ±0.05)의 30%를 추가합니다. 0.25%p 이내 인상에서 반기 가격과 지역 흐름이 같은 방향이면 반기 변화(±0.06)의 25%에 기간별 유지 비중을 곱해 더합니다. 그보다 큰 인상에서는 지역 상승 신호(최대 0.08)의 25%를 뺍니다.</p><p>금리가 오르지 않은 기간의 1년 전망에는 직전 두 분기의 거래량, 상승·하락한 단지와 면적 수, 4주 매매지수의 속도 변화와 마지막 달 거래를 반영합니다. 거래량이 늘고 상승한 곳이 더 많고 4주 지수도 오르면 가장 약한 신호에 맞춰 추가 상승 폭을 제한합니다. 최종 로그 변화는 ±0.25로 제한합니다. <a href="https://github.com/bodapick/realestate/blob/main/tools/insights.py" target="_blank" rel="noopener">세부 계산식 보기</a> 과거 결과를 보고 조정한 가정으로, 실제 하락을 과소평가할 수 있습니다.</p></details><p>미래의 매도가, 상승 확률 또는 투자 수익을 보장하지 않습니다. 정책·정비사업은 별도 자금 시나리오에서 비교합니다. 중심 가격에는 별도 가산점이나 세금, 비용, 개별 주택 상태를 적용하지 않습니다.</p><p><a href="https://www.reb.or.kr/r-one/portal/bbs/rpt/selectBulletinPage.do?bbsCd=RPT&seq=3140" target="_blank" rel="noopener">한국부동산원 조사</a> · <a href="https://www.data.go.kr/data/15126468/openapi.do" target="_blank" rel="noopener">국토부 자료</a></p></article>';
  const panel='<h3>전망 상위권의 실제 결과</h3><p>전용 84㎡대만 비교했습니다. 시군구별 예상 상승률 상위 20% 중, 이후 실제 등락률이 그 지역의 84㎡대 중앙 등락률보다 높았던 비율입니다. 가격이 덜 내린 경우도 포함합니다.</p><table><thead><tr><th>기간</th><th>상위권</th><th>확인 가능</th><th>중앙값 초과</th></tr></thead><tbody>'+monthsF.map((h,i)=>{const v=stats.eval[h].top84;return '<tr><td>'+periodsF[i]+'</td><td>'+num(v[0])+'</td><td>'+num(v[1])+'</td><td>'+(v[2]/v[1]*100).toFixed(1)+'%</td></tr>'}).join('')+'</tbody></table><p>예상과 이후 실거래를 비교할 수 있는 단지가 10곳 이상인 시군구만 포함했습니다. 예상 시점의 상위 20%를 소수점 이하 버림으로 정하고, 이후 6개월 구간에 거래가 3건 이상인 경우만 확인했습니다. 기준 시점이 달라지면 같은 단지가 다시 포함됩니다.</p>';
  pop('전망 계산과 과거 오차',s.replace('<h3>계산에 쓴 가정',panel+'<h3>계산에 쓴 가정'))
}
Object.assign(commands,{
  method:()=>outlookData()?forecastInfo():withDialog(['outlook'],forecastInfo),
  estimate:()=>{openProjection()},
  actual:()=>{state.panel='actual';state.metric='price';if(narrowScreen.matches)layout('both');drawFilters();drawMarkers();renderDetail();$('#detail').scrollTop=0}
});

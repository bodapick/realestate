'use strict';
let forceDB,loanTrial;
const signalScale=r=>Math.max(.15,Math.min(1,Math.abs(r)/.02));
const trendStrength=r=>Math.min(1,Math.max(.25,Math.abs(r)/.035));
const trendMultiplier=r=>trendStrength(r)*(r>0?1.15:.7);
function steadyChange(v,h,[,r,shift,pace,sale],recent=0,offset=0){
  const anchor=.7*offset+.2*Math.min(.05,Math.max(-.05,recent));
  if(shift>0){
    let keep=[.4,.2,0][h];
    if(shift<=.25)keep=Math.max(keep,Math.min(1,1-(Math.abs(r)-.02)/.08));
    v=keep*v+(1-keep)*(anchor-.01*Math.min(1.5,shift))
  }else if(h===1){
    const factor=Math.min(1.15,Math.max(.15,Math.abs(pace)/(r>0 ? .015 : .04)));
    const accel=.25*Math.min(.04,Math.max(-.04,pace-Math.min(.10,Math.max(-.10,sale))));
    v=(v+2*(factor*(v+accel)+(1-factor)*anchor))/3
  }
  return Math.min(.25,Math.max(-.25,v))
}
function adjustTrend(v,h,[,r,shift,pace,,signals],recent=0,offset=0,drift=0,last=0){
  const bound=(x,a)=>Math.min(a,Math.max(-a,x)),short=bound(recent,.05);
  if(shift>0){
    v+=.30*short;
    if(shift<=.25){
      const keep=Math.max([.4,.2,0][h],Math.min(1,1.25-12.5*Math.abs(r)));
      if(drift*r>0)v+=.25*keep*bound(drift,.06)
    }else v-=.25*Math.max(0,Math.min(.08,r))
  }else if(h===1){
    const [fast,left,right,up,down,total]=signals;
    const weak=Math.max(0,1-Math.abs(r)/.05);
    const volume=bound(Math.log((right+50)/(left+50)),.7),breadth=(up-down)/(total+20);
    const rebound=Math.max(0,Math.min(.8,2*volume,12*fast,2*breadth));
    const tilt=.02*volume+.15*bound(fast-pace,.05)+breadth*(.02*(1-weak)+(fast>0 ? .015 : 0));
    v+=tilt+.025*weak*rebound+.15*bound(last,.05)+weak*(.35*(.7*offset+.2*short)-.55*v)
  }
  return bound(v,.25)
}
const districtEstimates=new WeakMap();
function regionalChange(input,h){
  // A national ranking can visit the same district thousands of times.
  let cached=districtEstimates.get(input);
  if(!cached){cached=[];districtEstimates.set(input,cached)}
  if(cached[h]!=null)return cached[h];
  const r=input[1],trend=[.95,1.35,1.70][h]*r*(h<2?signalScale(r)*trendMultiplier(r):1);
  cached[h]=100*Math.expm1(adjustTrend(steadyChange(trend,h,input),h,input));
  return cached[h]
}
async function initForces(encoded){
  forceDB=await unpack(encoded);
  if(chosen&&records&&['research','estimate'].includes(state.panel))renderDetail()
}
function economyFor(a){
  const local=districtMarket(a)?.economy;
  if(local)return local;
  if(forceDB?.end===meta.months.at(-1))return {...forceDB,milestones:forceDB.milestones[a[0]],rows:forceDB.rows[a[0]]||[],other:forceDB.other[a[0]]||[],links:forceDB.links[a[0]]||{}}
}
function districtAudit(a,h){
  const db=outlookData(),key=monthsF[h],v=db.audit[a[0]].comparison[key];
  if(!v[0])return '';
  return '<details class="areaAudit"><summary>이 지역의 기존 식과 개선 식 비교</summary>'+
    '<p class="hint">같은 '+num(v[0])+'건의 중앙 오차율 · 기존 '+v[1]+'% → 현재 '+v[2]+'% · 보합 '+v[3]+'%</p>'+
    '<p class="hint">기존 식이 보합보다 빗나간 '+num(v[4]+v[5])+'건 중 '+num(v[4])+'건은 반대 방향 또는 실제 보합, '+num(v[5])+'건은 방향은 맞았지만 변동 폭을 과대평가했습니다. 과거 자료를 보고 조정한 결과입니다.</p>'+
    (h===1?'<table><thead><tr><th>기준 월</th><th>기존 예상</th><th>새 예상</th><th>실제</th></tr></thead><tbody>'+
      Object.entries(db.audit[a[0]].yearly).map(([m,[n,real,old,now]])=>'<tr><td>'+ym(m)+'<small>'+num(n)+'건</small></td>'+[old,now,real].map(x=>'<td>'+(x>0?'+':'')+x+'%</td>').join('')+'</tr>').join('')+
      '</tbody></table><p class="hint">각 기준 월에 전망과 실제 거래를 모두 확인한 단지·면적별 1년 등락률의 중앙값입니다. 위의 오차율은 건별로 계산합니다.</p>':'')+'</details>'
}
function missedCalls(surge){
  if(surge?.actual==null)return '';
  const {errors,hits,actual,rises,wrong}=surge;
  const missed=(total,correct)=>correct.map(v=>num(total-v)+'건').join(' → ');
  return '<h3>놓친 상승</h3><p>상승 '+num(actual)+'건 중 '+missed(actual,rises.map((n,j)=>n-wrong[j]))+
    '<br>급등(7% 이상) '+num(errors[0])+'건 중 '+missed(errors[0],hits)+'</p>'
}
function monthlyReview(report){
  const rows=Object.entries(report.monthly),[count,prev,now,flat]=report.pooled;
  const better=rows.filter(([,v])=>v[2]<v[1]).length;
  const {errors,hits,flags}=report.surge;
  const performance=(n,total)=>total?num(n)+'건 ('+(100*n/total).toFixed(1)+'%)':'—';
  return '<details class="monthlyAudit"><summary>월별 1년 전망 · '+rows.length+'개월 중 '+better+'개월 개선'+
    '<small>전국 중앙 오차율 '+prev+'% → '+now+'% · 보합 '+flat+'%</small></summary>'+
    '<p>기준 월을 한 달씩 옮겨 같은 단지와 면적의 1년 뒤 거래를 비교했습니다. '+num(count)+'건에는 겹치는 기간과 반복 단지가 있습니다. 오차율이 작을수록 좋습니다.</p>'+
    missedCalls(report.surge)+
    '<table><thead><tr><th>기준 월</th><th>기존</th><th>현재</th><th>보합</th></tr></thead><tbody>'+
    rows.map(([m,[,a,b,c]])=>'<tr><td>'+ym(m)+'</td><td>'+a+'%</td><td class="'+(b<a?'improved':b>a?'miss':'')+'">'+b+'%</td><td>'+c+'%</td></tr>').join('')+'</tbody></table>'+
    '<h3>1년간 7% 이상 오른 사례</h3><p>실제 급등 '+num(errors[0])+'건의 중앙 오차율은 '+errors[1]+'% → '+errors[2]+'%입니다. 비교를 위해 7%를 기준으로 정했습니다.</p>'+
    '<table class="surge"><thead><tr><th>결과</th><th>기존</th><th>현재</th></tr></thead><tbody>'+
    '<tr><td>급등 예상</td>'+flags.map(v=>'<td>'+num(v)+'건</td>').join('')+'</tr>'+
    '<tr><td>실제 급등 중 적중</td>'+hits.map(v=>'<td>'+performance(v,errors[0])+'</td>').join('')+'</tr>'+
    '<tr><td>급등 예상 중 적중</td>'+hits.map((v,j)=>'<td>'+performance(v,flags[j])+'</td>').join('')+'</tr>'+
    '<tr><td>예상했으나 미달</td>'+flags.map((v,j)=>'<td>'+num(v-hits[j])+'건</td>').join('')+'</tr></tbody></table>'+
    (report.surge.wrong?'<h3>상승을 예상했지만 오르지 않은 경우</h3><p>기존 '+performance(report.surge.wrong[0],report.surge.rises[0])+' → 현재 '+performance(report.surge.wrong[1],report.surge.rises[1])+'입니다. 상승 예상 중 보합·하락한 비율입니다.</p><p>실제 상승을 맞힌 건수는 '+report.surge.rises.map((n,j)=>num(n-report.surge.wrong[j])+'건').join(' → ')+'입니다. 7% 이상 상승을 예상했는데 보합·하락한 경우는 '+num(report.surge.flat[0])+'건 → '+num(report.surge.flat[1])+'건입니다.</p>':'')+
    '<p>예상가와 실제 가격은 각각 6개월 매매 중앙값을 기준으로 합니다. 과거 결과에 맞춰 조정했습니다. 향후 정확도는 달라질 수 있습니다.</p></details>'
}
function changeReport(db){
  const report=db.eval[12],old=report.prior,now=report.remaining,added=now.filter(k=>!old.includes(k)),won=old.filter(k=>!now.includes(k));
  const rows=[...old,...added].sort((a,b)=>meta.places[a].slice(0,2).join(' ').localeCompare(meta.places[b].slice(0,2).join(' '),'ko'));
  const weak=report.weak,e=report.extra;
  return '<details class="compareAudit"><summary>1년 전망 · 보합보다 오차가 크거나 같은 지역 '+old.length+' → '+now.length+'곳</summary>'+
    '<p>직전 1년 전망식과 같은 거래로 비교했습니다. 확인 200건·3시점 이상인 '+report.eligible+'곳 중 '+won.length+'곳이 보합보다 좋아졌고 '+added.length+'곳이 새로 뒤처지거나 같아졌습니다. 판정은 소수 둘째 자리 기준입니다.</p>'+
    (weak[0]?'<p>기존 취약 지역 '+num(weak[0])+'건을 합친 중앙 오차율은 '+weak[1]+'% → '+weak[2]+'%입니다. 보합은 '+weak[3]+'%입니다. 기존 식이 보합보다 크게 틀린 사례 중 방향 반대·실제 보합 '+num(weak[4])+'건, 변화 과대평가 '+num(weak[5])+'건입니다.</p>':'')+
    '<p>모든 지역에 같은 식을 적용했습니다. 과거 결과를 보고 조정한 수치이며 미래 적중률을 뜻하지 않습니다. 분기별 검증 사이의 다른 기준 월 '+num(e[0])+'건에서는 '+e[1]+'% → '+e[2]+'%였습니다. 자료가 겹치는 사후 비교입니다.</p>'+
    '<table><thead><tr><th>지역</th><th>기존</th><th>현재</th><th>보합</th></tr></thead><tbody>'+rows.map(k=>{
      const v=db.audit[k].comparison[12];
      return '<tr><td>'+esc(meta.places[k].slice(0,2).join(' '))+'<small>'+(won.includes(k)?'보합 추월':added.includes(k)?'신규 미달':'계속 미달')+'</small></td>'+v.slice(1,4).map(x=>'<td>'+x+'%</td>').join('')+'</tr>'
    }).join('')+'</tbody></table></details>'
}
function scoreComparison(audit,h){
  const r=audit.representative?.[monthsF[h]];
  if(!r)return historical84(audit,h);
  const share=x=>x[1]?(x[2]*100/x[1]).toFixed(1)+'%':'—';
  const cuts=Object.entries(r.cuts),nation=r.nation;
  const presets=['단지 중심','수급·대출 포함','가격 전망만'];
  const table=rows=>'<table><thead><tr><th>선정 기준</th><th>확인 / 선정</th><th>초과율</th><th>격차</th></tr></thead><tbody>'+
    rows.map(([n,ok,over,delta],i)=>'<tr><td>'+presets[i]+'</td><td>'+num(ok)+' / '+num(n)+'</td><td>'+share(rows[i])+'</td><td>'+(delta==null?'—':(delta>0?'+':'')+delta+'%p')+'</td></tr>').join('')+'</tbody></table>';
  return '<details class="scoreProof"><summary>과거 '+cuts.length+'개 시점 · '+periodsF[h]+' 뒤 전국 중앙 등락률을 넘은 비율'+
    '<small>'+presets.map((k,i)=>k+' '+share(nation[i])).join('　')+'</small></summary>'+
    '<p class="hint">각 시점에 가격 전망이 가능한 대표 면적 한 개씩으로 전국 상위 20%를 골랐습니다. 이후 같은 면적의 거래가 3건 이상인 사례만 비교했습니다.</p>'+table(nation)+
    '<p class="hint">초과율은 전국 비교 대상의 중앙 등락률보다 높았던 비율입니다. 하락 폭이 작아도 포함됩니다. 격차는 등락률 차이의 중앙값입니다.</p>'+
    '<details class="cutReview"><summary>전국 결과를 기준 월별로 보기</summary><table><thead><tr><th>기준 월</th>'+presets.map(k=>'<th>'+k+'</th>').join('')+'</tr></thead><tbody>'+
    cuts.map(([m,rows])=>'<tr><td>'+ym(m)+'</td>'+rows.map(x=>'<td>'+share(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table></details>'+
    '<details><summary>시군구 안에서 비교한 결과</summary><p class="hint">이후 거래를 확인한 단지가 10곳 이상인 시군구에서 각각 상위 20%를 골라 같은 시군구의 중앙 등락률과 비교했습니다.</p>'+table(r.local)+'</details>'+
    '<div class="driverCheck"><p class="hint">계약 시점과 목표 월까지 각 6개월의 매매 중앙값을 비교했습니다. 수급·대출 포함은 대출 50%, 연 4%, 30년 상환을 가정합니다. 개인별 설정과 지역 필터는 이 표에 적용하지 않습니다.</p>'+
    '<p class="hint">현재 입지와 수급 자료를 고정한 조건부 비교입니다. 기간과 단지가 겹치며 과거 결과로 기준을 골랐습니다. 이후 거래가 적은 단지가 빠져서 실제 성과와 다를 수 있습니다.</p></div>'+
    historical84(audit,h)+'</details>'
}
function historical84(audit,h){
  const v=audit.back[monthsF[h]],share=x=>x[1]?(x[2]*100/x[1]).toFixed(1)+'%':'—';
  const cuts=Object.entries(audit.cuts[monthsF[h]]).filter(([,row])=>row.every(x=>x[1]));
  const ahead=cuts.filter(([,row])=>row[0][2]/row[0][1]>row[2][2]/row[2][1]).length;
  const comparison=data=>'<table><thead><tr><th>상위 20%</th><th>확인 / 선정</th><th>초과율</th><th>차이</th></tr></thead><tbody>'+
    data.slice(0,3).map((x,k)=>'<tr><td>'+['새 종합점수','기존 종합','가격 전망'][k]+'</td><td>'+num(x[1])+' / '+num(x[0])+'</td><td>'+share(x)+'</td><td>'+(x[3]==null?'—':(x[3]>0?'+':'')+x[3]+'%p')+'</td></tr>').join('')+'</tbody></table>';
  return '<details class="previousProof"><summary>이전 평가식 비교 · 84㎡대 한정 · '+periodsF[h]+'</summary>'+
    '<p class="hint">당시 입지와 수급은 현재 자료로 고정했습니다. 과거 결과를 보고 식을 조정했으므로 향후 성과와 차이가 날 수 있습니다.</p>'+comparison(v)+
    '<details><summary>가격 전망보다 앞선 시점 '+ahead+' / '+cuts.length+'회</summary>'+
    '<table><thead><tr><th>기준 월</th><th>새 종합</th><th>기존 종합</th><th>가격 전망</th></tr></thead><tbody>'+
    cuts.map(([month,row])=>'<tr><td>'+ym(month)+'</td>'+row.map(x=>'<td>'+share(x)+'</td>').join('')+'</tr>').join('')+
    '</tbody></table><p class="hint">기간이 겹치고 단지별 거래 여부도 달라 작은 차이를 우위로 단정하기 어렵습니다.</p></details>'+
    '<div class="driverCheck"><b>무엇이 달라졌나요?</b>'+
    kv('기존 종합점수',share(v[1]))+kv('전망식만 변경',share(v[4]))+kv('거래량만 추가',share(v[5]))+kv('두 가지 모두 적용',share(v[0]))+
    '<p class="hint">상환 부담과 입지 비중을 유지하고 가격 전망 50% 중 10%p를 최근 6개월 거래량에 배분했습니다. 거래가 많은 대단지가 유리하고, 이후에도 거래가 있어 검증될 가능성이 높습니다. 확인 비율도 함께 보세요.</p></div>'+
    '<p class="hint">전국 같은 시군구에서 거래를 확인할 수 있는 84㎡대 단지가 10곳 이상인 기간을 비교합니다. 각 기준일에 상위 20%를 고른 뒤 목표 월까지 6개월간 매매가 3건 이상인 경우만 확인합니다. 거래가 없는 단지는 빠지고 단지와 시점은 반복됩니다.</p>'+
    '<p class="hint">초과율은 지역 중앙 등락률을 웃돈 비율입니다. 차이는 지역 대비 등락률 차이의 중앙값입니다. 하락 폭이 작아도 초과로 셉니다. 기본 비중 50·20·12·12·6, 대출 50%·연 4%·30년 기준이며 개인 설정은 제외합니다.</p>'+
    '<p class="hint">'+ym(audit.origin)+' 기준 '+num(audit.saved)+'개 단지의 기존·변경 점수를 따로 보관했습니다. '+(audit.verified[monthsF[h]]?'이후 거래로 확인한 결과입니다.':'해당 기간의 거래가 쌓이면 실제 성적을 비교합니다.')+'</p>'+
    (audit.verified[monthsF[h]]?comparison(audit.verified[monthsF[h]]):'')+'</details>'
}
function scoreReport(a){
  const audit=economyFor(a)?.scores;
  return audit?'<section class="marketBox">'+scoreComparison(audit,state.horizon)+'</section>':''
}
const govLink=(url,title)=>'<a href="'+url+'" target="_blank" rel="noopener noreferrer">'+esc(title)+' ↗</a>';
const bokSource='https://www.bok.or.kr/portal/singl/baseRate/list.do?dataSeCd=01&amp;menuNo=200643';
function sameRateHistory(archive,shift){
  return shift>0?archive?.byShift?.[Math.round(shift*100)]:null
}
function rateCaution(a,h){
  const db=economyFor(a);
  if(!db)return '';
  const input=outlookData().audit[a[0]].history.at(-1);
  const shift=input[2];
  if(!(shift>0))return '';
  const archive=db.regime.rising[monthsF[h]],same=sameRateHistory(archive,shift);
  const title=same?'같은 인상폭 오차 '+same.errors[2]+'%':'인상기 오차 '+archive.sum[2]+'%';
  return '<button class="rateTip" data-do="rateEvidence">기준금리 6개월 +'+shift.toFixed(2)+'%p · '+title+' '+icon('down',14)+'</button>'
}
commands.rateEvidence=()=>{
  const el=$('#detail .rateArchive');
  if(el){el.open=true;el.scrollIntoView({block:'start'})}
};
function eventStats(band,ymd){
  const m=meta.months.indexOf(ymd.slice(0,7).replace('-',''));
  if(m<3||m+3>=meta.months.length||band==null)return '전후 3개월 자료 부족';
  const windowAt=i=>records[0].filter(r=>area(r[1])===band&&r[0]>=+meta.months[i]*100&&r[0]<=+meta.months[i+2]*100+31).map(r=>r[2]);
  const left=windowAt(m-3),right=windowAt(m+1);
  if(Math.min(left.length,right.length)<3)return '표본 부족 · 전 '+left.length+'건 / 후 '+right.length+'건';
  return pretty(median(left))+' ('+left.length+'건) → '+pretty(median(right))+' ('+right.length+'건) '+pct(100*(median(right)/median(left)-1))
}
function marketEvents(band,data){
  const events=[['2022-11-10','규제지역 LTV 개정안 예고','https://www.fsc.go.kr/no010101/78887'],
    ['2023-03-02','다주택자 규제지역 주담대 허용 발표','https://www.fsc.go.kr/no010101/79514'],
    ['2024-06-25','스트레스 DSR 2단계 일정 발표','https://www.fsc.go.kr/po010106/82526?curPage=9&amp;srchCtgry=6'],
    ['2025-06-27','가계부채 관리 강화','https://fsc.go.kr/no010101/84824'],
    ['2025-10-15','주택가격별 대출 상한 발표','https://fsc.go.kr/no010101/85437'],
    ['2026-04-01','다주택자 주담대 만기 연장 제한 발표','https://fsc.go.kr/no010101/86606'],
    ...data.rates.filter(r=>r[0].slice(0,7).replace('-','')>=meta.months[0]).map(([date,value])=>[date,'기준금리 '+value+'%',bokSource])];
  return '<details class="eventHistory"><summary>금리·정책 발표 전후 실거래</summary><p class="hint">'+(band==null?'':bandName(band)+' · ')+'발표 월을 제외한 전후 3개월 매매 중앙값입니다. 정책은 주요 발표를 선별했습니다. 가격에 다른 영향이 섞여 있어 정책 효과로 단정할 수 없습니다.</p>'+
    events.sort((a,b)=>b[0].localeCompare(a[0])).map(([date,title,url])=>{
      const k=date.slice(0,7).replace('-',''),v=data.regime.policy[k];
      const local=k<meta.months[0]?'단지별 수록 기간 이전':eventStats(band,date);
      return '<div class="eventLine">'+date+' · '+govLink(url,title)+'<small>'+local+'</small>'+
        (v?'<small>과거 자료 전체 · '+num(v[0])+'개 단지·면적 조합 변화율 중앙값 '+pct(v[1])+'</small>':'')+'</div>'
    }).join('')+'</details>'
}
function sameRateReview(same,shift){
  if(!same)return '';
  const {errors:[n,old,now,flat],months,surge}=same;
  const hits=surge.hits[1],warnings=surge.flags[1];
  return '<div class="sameRate"><b>같은 금리 인상폭 · 6개월 +'+shift.toFixed(2)+'%p</b>'+
    '<p>전국 '+num(n)+'건 · '+months.length+'개 시점<br>'+months.map(ym).join(' · ')+'</p>'+
    kv('중앙 오차율',old+'% → '+now+'%')+kv('가격 유지 가정',flat+'%')+
    kv('실제 상승 중 적중',num(surge.rises[1]-surge.wrong[1])+' / '+num(surge.actual)+'건')+
    kv('상승 예상 후 보합·하락',surge.wrong.map(num).join(' → ')+'건')+
    '<p>실제 급등 '+num(surge.errors[0])+'건 중 '+num(hits)+'건'+(surge.errors[0]?' ('+(100*hits/surge.errors[0]).toFixed(1)+'%)':'')+'을 맞혔습니다. 급등으로 본 '+num(warnings)+'건 중 '+num(warnings-hits)+'건은 7%에 못 미쳤습니다.</p>'+
    kv('실제 급등 발견율',surge.hits.map(h=>surge.errors[0]?(100*h/surge.errors[0]).toFixed(1)+'%':'—').join(' → '))+
    kv('급등 예상 중 적중률',surge.hits.map((h,i)=>surge.flags[i]?(100*h/surge.flags[i]).toFixed(1)+'%':'—').join(' → '))+
    '<p>과거 결과를 보고 계산식을 조정했습니다. 같은 단지와 기간이 겹쳐 실제 미래 성과와 다를 수 있습니다.</p></div>'
}
function rateArchive(data,h,shift){
  const archive=data.regime.rising[monthsF[h]],r=archive.sum;
  const dates=Object.keys(archive.cuts).sort();
  return '<details class="rateArchive"><summary>금리 상승기에 얼마나 맞았나요?<small>'+periodsF[h]+' 오차 '+r[2]+'% · 보합 '+r[3]+'%'+(r[2]>=r[3]?' · 보합 우세':'')+'</small></summary>'+
    sameRateReview(sameRateHistory(archive,shift),shift)+
    '<p class="hint">'+ym(dates[0])+' ~ '+ym(dates.at(-1))+' 중 직전 6개월간 기준금리가 오른 '+dates.length+'개 시점 · '+num(r[0])+'건. 절대오차율 중앙값이 낮을수록 좋습니다.</p>'+
    kv('기존 식 → 새 전망',r[1]+'% → '+r[2]+'%')+kv('보합 가정',r[3]+'%')+
    [['2017~19년',archive.early],['2021~23년',archive.recent]].map(([title,x])=>kv(title+' · '+num(x[0])+'건',x[1]+'% → '+x[2]+'%')).join('')+
    kv('분기 사이 '+(archive.monthCount??Object.keys(archive.monthlyCuts).length)+'개월',archive.monthly[1]+'% → '+archive.monthly[2]+'%')+
    (archive.surge?'<p class="hint">분기와 중간 월을 합쳐 상승을 예상했지만 오르지 않은 사례 '+archive.surge.wrong.map(v=>num(v)+'건').join(' → ')+'. 7% 이상 상승 적중 '+archive.surge.hits.map(v=>num(v)+'건').join(' → ')+', 급등을 예상했지만 미달한 사례 '+archive.surge.flags.map((v,j)=>num(v-archive.surge.hits[j])+'건').join(' → ')+'.</p>':'')+
    missedCalls(archive.surge)+
    '<table><thead><tr><th>기준 월</th><th>금리 변화</th><th>전망</th><th>보합</th></tr></thead><tbody>'+
    dates.map(d=>{const x=archive.cuts[d];return '<tr><td>'+ym(d)+'</td><td>+'+x[0]+'%p</td><td>'+x[3]+'%</td><td>'+x[4]+'%</td></tr>'}).join('')+'</tbody></table>'+
    '<p class="hint">두 인상기의 과거 결과를 보고 보정했습니다. 단지와 기간이 겹쳐 독립된 검증이 아니며 금리의 인과 효과를 뜻하지 않습니다.</p>'+
    '<p class="hint">'+govLink('https://github.com/gerald0704/apt-data/tree/'+data.regime.revision.replace('apt-data-',''),'국토부 실거래 재가공 자료')+'와 한국부동산원 주간지수로 재구성했습니다. 전 기간을 통틀어 '+data.regime.areas+'개 시군구에서 비교 가능한 거래를 확인했습니다. 최근 검증과 자료 범위가 다르고 미래 거래 및 정정 결과를 미리 알 수 없는 실제 상황과도 차이가 있습니다.</p></details>'
}
const stepLabels=['정비구역 지정','추진위 승인','조합설립 인가','사업시행 인가','관리처분 인가','착공','준공'];
function milestonesFor(a,data){
  const history=data.milestones;
  if(!history)return '';
  const selected=history.links[a.id]||[],seoul=meta.places[a[0]][0]==='서울';
  function timeline([name,dates,url,asof],candidate){
    const [day,stage]=dates.at(-1);
    return '<details class="stepRow" '+(candidate?'open':'')+'><summary>'+esc(name)+'<small>'+day+' · '+stepLabels[stage]+'</small></summary>'+
      '<ol>'+dates.map(([d,s])=>'<li><span>'+d+'</span>'+stepLabels[s]+'</li>').join('')+'</ol>'+
      '<p class="hint">'+govLink(esc(url),seoul?'서울 정비사업 정보몽땅':meta.places[a[0]][0]+' 지자체 공개 자료')+' · '+asof+(seoul?' 확인':' 기준')+'</p></details>'
  }
  return (selected.length?'<div class="matchedSteps">단지명 일치 후보 · 지번 확인 필요'+selected.map(i=>timeline(history.rows[i],true)).join('')+'</div>':'')+
    '<details class="stageList"><summary>'+esc(history.city)+' 재건축 단계별 이력 '+history.rows.length+'곳</summary>'+
    '<p class="hint">일자가 확인되는 일부 사업의 주요 기록입니다. 시·도가 공개한 단계별 날짜를 표시합니다. 변경·취소와 미수록 단계는 원문 확인이 필요합니다. 지번이 일치한다고 단정할 수 없어 예상가에 별도 웃돈을 더하지 않았습니다.</p>'+
    '<input type="search" aria-label="재건축 이력 검색" class="projectSearch" placeholder="단지명 또는 사업 단계 검색"><div class="projects">'+history.rows.map(r=>timeline(r,false)).join('')+'</div><p hidden>검색 결과가 없습니다.</p></details>'
}
function renewalList(a,data){
  const candidates=data.links[a.id]||[],project=r=>'<div class="eventLine"><b>'+esc(r[0])+'</b> · '+esc(r[1])+'<small>'+esc(r[2])+' · 공급 예정 '+(r[3]?num(r[3])+'세대':'미확인')+'</small></div>';
  return (candidates.length?'<div class="projectMatch">국토부 명칭 일치 후보 · 지번 미확인 · '+data.asof+candidates.map(i=>project(data.rows[i])).join('')+'</div>':'')+
    '<details><summary>'+esc(meta.places[a[0]][1])+' 정비사업 '+(data.rows.length?data.rows.length+'건':'자료 미확인')+'</summary>'+
    '<p class="hint">'+govLink('https://www.data.go.kr/data/15160169/fileData.do','국토부 도시정비사업')+' · '+data.asof+' 자료 · '+data.survey+' 확인. 같은 시군구의 구역명과 단계입니다. 지번이 없어 단지 포함 여부는 관할 지자체에서 확인해야 합니다. 행정구역이 달라진 곳은 누락될 수 있습니다. 예정 세대는 순증 물량과 다릅니다.</p>'+
    (data.rows.length?'<input type="search" class="projectSearch" placeholder="정비구역명·사업 단계 검색" aria-label="정비구역명·사업 단계 검색"><div class="projects">'+data.rows.map(project).join('')+'</div><p hidden>검색 결과가 없습니다.</p>':'')+'</details>'+
    (data.other?.length?'<details><summary>현재 구역 미연결 · '+esc(meta.places[a[0]][0])+' '+data.other.length+'건</summary><p class="hint">자료에 적힌 시군구 이름으로 표시합니다. 이 단지와의 연관성은 확인되지 않았습니다.</p><div class="projects">'+data.other.map(project).join('')+'</div></details>':'')
}
const policyCap=base=>base<=150000?60000:base<=250000?40000:20000;
function loanDisplay(base,mid,initial,apr,policy,extra){
  const target=base*.5,principal=Math.min(target,policy?policyCap(base):target);
  const cost=annuity(principal,apr,30),diff=cost-annuity(principal,initial,30);
  const delta=x=>(Math.round(x)>0?'+':'')+num(Math.round(x))+'만원';
  return '<div class="loanHero"><span>월 원리금 <b>'+num(Math.round(cost))+'만원</b></span><span>금리 영향 <b>'+delta(diff)+'</b></span></div>'+
    kv('대출 가정 · 30년',money(principal))+kv('필요 현금 · 분담금 포함',money(base-principal+extra))+
    (policy?kv('상한으로 늘어난 현금',money(target-principal)):'')+
    (mid&&extra?kv('예상 가격 변화 − 분담금',deltaMoney(mid-base-extra)):'')
}
function marketPanel(a,b,base,f){
  const data=economyFor(a);
  if(!data)return '';
  const [date,value]=data.rates.at(-1),end=data.checked.slice(0,7),prior=new Date(end+'-01T00:00:00Z');
  prior.setUTCMonth(prior.getUTCMonth()-6);
  const before=data.rates.filter(r=>r[0].slice(0,7)<=prior.toISOString().slice(0,7)).at(-1);
  const shift=value-before[1],label=(shift>0?'+':'')+shift.toFixed(2)+'%p';
  const h=state.horizon,v=outlookData()?.eval[monthsF[h]],test=v?.rateTest;
  const cutoff=meta.months.at(-1),get=m=>data.rates.filter(r=>r[0].slice(0,7).replace('-','')<=m).at(-1)?.[1];
  const shock=get(cutoff)-get(meta.months.at(-7));
  const initial=lab.interest,mid=f?.mid||0,key=[a.id,b,initial].join('-');
  const trial=loanTrial?.key===key?loanTrial:null;
  const apr=trial?.apr??Math.min(25,Math.max(0,initial+shift)),extra=trial?.extra??0,cap=!!trial?.cap;
  return '<section class="marketBox"><h2>금리·정책과 재건축</h2>'+
    '<div class="bokStrip"><span>기준금리 <b>'+value.toFixed(2)+'%</b></span><span>6개월 전 대비 <b>'+label+'</b></span></div>'+
    '<p class="hint">'+govLink(bokSource,'한국은행')+' '+date+' 변경 · '+data.checked+' 확인<br>개인 대출금리와 다릅니다. 전망 기준 월까지 6개월간 금리가 오르면 상승 폭과 기간에 따라 과거 추세의 비중을 줄입니다.</p>'+
    rateArchive(data,h,outlookData().audit[a[0]].history.at(-1)[2])+milestonesFor(a,data)+renewalList(a,data)+
    (base?'<details class="funding" data-key="'+esc(key)+'" data-base="'+base+'" data-mid="'+mid+'" data-initial="'+initial+'"><summary>대출 상환액·분담금 계산</summary>'+
      '<p class="hint">기준 '+money(base)+'의 50%를 30년 원리금균등으로 빌린다고 가정합니다. 연 '+initial+'%에 최근 기준금리 변화폭을 한 번 더 적용한 예시로 시작합니다.</p>'+
      '<div class="fundEdit"><label>대출 연금리 (%)<input type="number" class="apr" inputmode="decimal" min="0" max="25" step="0.01" value="'+apr.toFixed(2)+'"></label><label>분담금 가정 (만원)<input type="number" class="levy" inputmode="numeric" min="0" max="10000000" value="'+extra+'"></label></div>'+
      '<label class="capLabel"><input type="checkbox" class="cap" '+(cap?'checked':'')+'> 2025.10.15 발표 대출 상한 가정</label>'+
      '<div class="loanResults" aria-live="polite">'+loanDisplay(base,mid,initial,apr,cap,extra)+'</div>'+
      '<p class="hint">'+govLink('https://www.korea.kr/news/policyNewsView.do?newsId=148950973','당시 수도권·규제지역 주택 구입 상한')+'을 선택하면 15억 이하 6억, 25억 이하 4억, 초과 2억을 적용합니다. 시가 대신 거래 중앙값을 썼습니다. 현행 한도·대출 자격은 확인하지 않으며 DSR·LTV·예외·세금 등을 제외했습니다. 분담금은 직접 입력한 가정이며 실제 사업비나 투자 수익을 뜻하지 않습니다.</p></details>':'')+
    (f&&test&&Number.isFinite(shock)&&test[0]===v.comparison[0]?'<details class="sensitivity"><summary>금리가 한 번 더 변한다면?</summary><p class="hint">'+asOf()+'까지 6개월간 기준금리 변화 '+(shock>0?'+':'')+shock.toFixed(2)+'%p가 다시 발생한다고 본 추가 시나리오입니다. 1%p 오를 때 예상 로그 가격이 0.01 낮아진다고 가정했습니다.</p>'+
      kv('기준 전망',money(mid))+kv('추가 금리 변화 가정',money(mid*Math.exp(-.01*shock)))+
      '<p class="hint">'+periodsF[h]+' 과거 중앙 오차율 '+v.comparison[2]+'% → '+test[1]+'% · 검증 시점 중 금리 상승 '+test[2]+'회, 하락 '+test[3]+'회입니다. '+(!test[2]||!test[3]?'이 표본에 없는 시기는 별도의 금리 상승기 검증에서 확인하세요. ':'')+'가정에 따른 민감도이며 인과관계를 추정한 결과는 아닙니다.</p></details>':'')+
    marketEvents(b,data)+'</section>'
}
document.addEventListener('input',event=>{
  const input=event.target;
  if(input.classList.contains('projectSearch')){
    const list=input.nextElementSibling,query=input.value.trim().replaceAll(' ','').toLowerCase();
    let shown=0;
    for(const row of list.children){row.hidden=!row.textContent.replaceAll(' ','').toLowerCase().includes(query);if(!row.hidden)shown++}
    list.nextElementSibling.hidden=!!shown;
  }
  const el=input.closest('.funding');
  if(!el)return;
  const apr=el.querySelector('.apr'),extra=el.querySelector('.levy'),cap=el.querySelector('.cap'),d=el.dataset;
  const valid=[apr,extra].every(x=>x.value!==''&&x.validity.valid);
  if(valid)loanTrial={key:d.key,apr:+apr.value,extra:+extra.value,cap:cap.checked};
  el.querySelector('.loanResults').innerHTML=valid?
    loanDisplay(+d.base,+d.mid,+d.initial,+apr.value,cap.checked,+extra.value):'금리 0~25%, 분담금 0~1,000억원 범위로 입력하세요.'
});

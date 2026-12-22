'use strict';
let forceDB,loanTrial;
const signalScale=r=>Math.max(.15,Math.min(1,Math.abs(r)/.02));
async function initForces(encoded){
  forceDB=await unpack(encoded);
  if(chosen&&records&&['research','estimate'].includes(state.panel))renderDetail()
}
function economyFor(a){
  const local=districtMarket(a)?.economy;
  if(local)return local;
  if(forceDB?.end===meta.months.at(-1))return {...forceDB,rows:forceDB.rows[a[0]]||[],other:forceDB.other[a[0]]||[],links:forceDB.links[a[0]]||{}}
}
function districtAudit(a,h){
  const db=outlookData(),key=monthsF[h],v=db.audit[a[0]].comparison[key];
  if(!v[0])return '';
  return '<details class="areaAudit"><summary>이 지역의 기존 식과 개선 식 비교</summary>'+
    '<p class="hint">같은 '+num(v[0])+'건의 중앙 오차율 · 기존 '+v[1]+'% → 현재 '+v[2]+'% · 보합 '+v[3]+'%</p>'+
    '<p class="hint">기존 식이 보합보다 빗나간 '+num(v[4]+v[5])+'건 중 '+num(v[4])+'건은 반대 방향 또는 실제 보합, '+num(v[5])+'건은 방향은 맞았지만 변동 폭을 과대평가했습니다. '+(h===2?'2년은 기존 식을 유지합니다.':'과거 자료를 보고 조정한 결과입니다.')+'</p></details>'
}
function changeReport(db){
  const report=db.eval[12],old=report.prior,now=report.remaining,added=now.filter(k=>!old.includes(k)),won=old.filter(k=>!now.includes(k));
  const rows=[...old,...added].sort((a,b)=>meta.places[a].slice(0,2).join(' ').localeCompare(meta.places[b].slice(0,2).join(' '),'ko'));
  const weak=report.weak,e=report.extra;
  return '<details class="compareAudit"><summary>1년 전망 · 보합을 넘지 못한 지역 '+old.length+' → '+now.length+'곳</summary>'+
    '<p>확인 200건·3시점 이상인 '+report.eligible+'곳 중 '+won.length+'곳이 보합보다 좋아졌고 '+added.length+'곳이 새로 뒤처지거나 같아졌습니다. 판정은 소수 둘째 자리 기준입니다.</p>'+
    (weak[0]?'<p>기존 취약 지역 '+num(weak[0])+'건을 합친 중앙 오차율은 '+weak[1]+'% → '+weak[2]+'%입니다. 보합은 '+weak[3]+'%입니다. 기존 식이 보합보다 크게 틀린 사례 중 방향 반대·실제 보합 '+num(weak[4])+'건, 변화 과대평가 '+num(weak[5])+'건입니다.</p>':'')+
    '<p>지역 구분 없이 같은 식을 적용했습니다. 분기별 검증 사이의 다른 기준 월 '+num(e[0])+'건에서는 '+e[1]+'% → '+e[2]+'%였습니다. 자료가 겹치는 사후 비교입니다.</p>'+
    '<table><thead><tr><th>지역</th><th>기존</th><th>현재</th><th>보합</th></tr></thead><tbody>'+rows.map(k=>{
      const v=db.audit[k].comparison[12];
      return '<tr><td>'+esc(meta.places[k].slice(0,2).join(' '))+'<small>'+(won.includes(k)?'보합 추월':added.includes(k)?'신규 미달':'계속 미달')+'</small></td>'+v.slice(1,4).map(x=>'<td>'+x+'%</td>').join('')+'</tr>'
    }).join('')+'</tbody></table></details>'
}
function scoreComparison(audit,h){
  const v=audit.back[monthsF[h]];
  const share=x=>x[1]?(x[2]*100/x[1]).toFixed(1)+'%':'—';
  const comparison=data=>'<table><thead><tr><th>상위 20%</th><th>확인 / 선정</th><th>초과율</th><th>차이</th></tr></thead><tbody>'+
    data.map((x,k)=>'<tr><td>'+['종합점수','가격·상환','가격 전망'][k]+'</td><td>'+num(x[1])+' / '+num(x[0])+'</td><td>'+share(x)+'</td><td>'+(x[3]==null?'—':(x[3]>0?'+':'')+x[3]+'%p')+'</td></tr>').join('')+'</tbody></table>';
  return '<details class="scoreProof"><summary>'+periodsF[h]+' 뒤 지역 중앙값을 넘은 비율 · 84㎡대<small>종합점수 상위 '+share(v[0])+'　가격 전망 상위 '+share(v[2])+'</small></summary>'+
    '<p class="hint">전국 조건부 비교 · 당시 입지·수급 자료가 없어 해당 항목은 현재 자료로 고정했습니다. 과거에 실제로 낸 점수의 성적과 다를 수 있습니다.</p>'+comparison(v)+
    '<p class="hint">같은 시군구에서 실제 등락률을 확인할 수 있는 단지가 10곳 이상인 기간을 비교했습니다. 각 기준 시점에 상위 20%를 고른 뒤 목표 월까지 6개월간 매매 3건 이상인 단지만 확인했습니다. 같은 단지와 기간이 겹치고 거래가 없으면 빠집니다.</p>'+
    '<p class="hint">초과율은 지역 중앙 등락률을 웃돈 비율입니다. 차이는 지역 대비 등락률 차이의 중앙값입니다. 하락 폭이 작아도 초과로 셉니다. 가격·상환은 당시 거래와 고정 대출 가정만 씁니다. 기본 비중 30·20·20·20·10, 대출 50%·연 4%·30년 기준입니다. 개인별 가중치는 제외했습니다.</p>'+
    '<p class="hint">'+ym(audit.origin)+' 기준 '+num(audit.saved)+'개 단지의 점수를 별도로 보관했습니다. '+(audit.verified[monthsF[h]]?'이후 거래로 확인한 결과입니다.':'해당 기간의 거래가 쌓이면 실제 성적을 비교합니다.')+'</p>'+
    (audit.verified[monthsF[h]]?comparison(audit.verified[monthsF[h]]):'')+'</details>'
}
function scoreReport(a){
  const audit=economyFor(a)?.scores;
  return audit?'<section class="marketBox">'+scoreComparison(audit,state.horizon)+'</section>':''
}
const govLink=(url,title)=>'<a href="'+url+'" target="_blank" rel="noopener noreferrer">'+esc(title)+' ↗</a>';
const bokSource='https://www.bok.or.kr/portal/singl/baseRate/list.do?dataSeCd=01&amp;menuNo=200643';
function eventStats(band,ymd){
  const m=meta.months.indexOf(ymd.slice(0,7).replace('-',''));
  if(m<3||m+3>=meta.months.length||band==null)return '전후 3개월 자료 부족';
  const windowAt=i=>records[0].filter(r=>area(r[1])===band&&r[0]>=+meta.months[i]*100&&r[0]<=+meta.months[i+2]*100+31).map(r=>r[2]);
  const left=windowAt(m-3),right=windowAt(m+1);
  if(Math.min(left.length,right.length)<3)return '표본 부족 · 전 '+left.length+'건 / 후 '+right.length+'건';
  return pretty(median(left))+' ('+left.length+'건) → '+pretty(median(right))+' ('+right.length+'건) '+pct(100*(median(right)/median(left)-1))
}
function marketEvents(band,data){
  const events=[['2025-06-27','가계부채 관리 강화','https://fsc.go.kr/no010101/84824'],
    ['2025-10-15','주택가격별 대출 상한 발표','https://fsc.go.kr/no010101/85437'],
    ['2026-04-01','다주택자 주담대 만기 연장 제한 발표','https://fsc.go.kr/no010101/86606'],
    ...data.rates.filter(r=>r[0].slice(0,7).replace('-','')>=meta.months[0]).map(([date,value])=>[date,'기준금리 '+value+'%',bokSource])];
  return '<details><summary>금리·정책 발표 전후 실거래</summary><p class="hint">'+(band==null?'':bandName(band)+' · ')+'발표 월을 제외한 전후 3개월 매매 중앙값입니다. 시점별 다른 영향이 섞여 있어 정책 효과로 단정할 수 없습니다. 정책은 주요 발표를 선정한 기록입니다.</p>'+
    events.sort((a,b)=>b[0].localeCompare(a[0])).map(([date,title,url])=>'<div class="eventLine">'+date+' · '+govLink(url,title)+'<small>'+eventStats(band,date)+'</small></div>').join('')+'</details>'
}
function renewalList(a,data){
  const candidates=data.links[a.id]||[],project=r=>'<div class="eventLine"><b>'+esc(r[0])+'</b> · '+esc(r[1])+'<small>'+esc(r[2])+' · 공급 예정 '+(r[3]?num(r[3])+'세대':'미확인')+'</small></div>';
  return (candidates.length?'<div class="projectMatch">재건축 명칭 일치 후보 · 지번 미확인 · '+data.asof+candidates.map(i=>project(data.rows[i])).join('')+'</div>':'')+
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
    '<p class="hint">'+govLink(bokSource,'한국은행')+' '+date+' 변경 · '+data.checked+' 확인<br>개인 대출금리와 다릅니다. 기준 전망에 별도 가산하지 않습니다.</p>'+
    renewalList(a,data)+
    (base?'<details class="funding" data-key="'+esc(key)+'" data-base="'+base+'" data-mid="'+mid+'" data-initial="'+initial+'"><summary>대출 상환액·분담금 계산</summary>'+
      '<p class="hint">기준 '+money(base)+'의 50%를 30년 원리금균등으로 빌린다고 가정합니다. 연 '+initial+'%에 최근 기준금리 변화폭을 한 번 더 적용한 예시로 시작합니다.</p>'+
      '<div class="fundEdit"><label>대출 연금리 (%)<input type="number" class="apr" inputmode="decimal" min="0" max="25" step="0.01" value="'+apr.toFixed(2)+'"></label><label>분담금 가정 (만원)<input type="number" class="levy" inputmode="numeric" min="0" max="10000000" value="'+extra+'"></label></div>'+
      '<label class="capLabel"><input type="checkbox" class="cap" '+(cap?'checked':'')+'> 2025.10.15 발표 대출 상한 가정</label>'+
      '<div class="loanResults" aria-live="polite">'+loanDisplay(base,mid,initial,apr,cap,extra)+'</div>'+
      '<p class="hint">'+govLink('https://www.korea.kr/news/policyNewsView.do?newsId=148950973','당시 수도권·규제지역 주택 구입 상한')+'을 선택하면 15억 이하 6억, 25억 이하 4억, 초과 2억을 적용합니다. 시가 대신 거래 중앙값을 썼습니다. 현행 한도·대출 자격은 확인하지 않으며 DSR·LTV·예외·세금 등을 제외했습니다. 분담금은 직접 입력한 가정이며 실제 사업비나 투자 수익을 뜻하지 않습니다.</p></details>':'')+
    (f&&test&&Number.isFinite(shock)&&test[0]===v.comparison[0]?'<details class="sensitivity"><summary>금리를 가격에 반영해 보면?</summary><p class="hint">'+asOf()+'까지 6개월간 기준금리 변화 '+(shock>0?'+':'')+shock.toFixed(2)+'%p를 적용한 예시입니다. 1%p 오를 때 예상 로그 가격이 0.01 낮아진다고 가정했습니다.</p>'+
      kv('기준 전망',money(mid))+kv('금리 가정 적용',money(mid*Math.exp(-.01*shock)))+
      '<p class="hint">'+periodsF[h]+' 과거 중앙 오차율 '+v.comparison[2]+'% → '+test[1]+'% · 검증 시점 중 금리 상승 '+test[2]+'회, 하락 '+test[3]+'회입니다. '+(!test[2]||!test[3]?'상승·하락 양쪽에서 검증되지 않았습니다. ':'')+'가정에 따른 민감도이며 인과관계를 추정한 결과는 아닙니다.</p></details>':'')+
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

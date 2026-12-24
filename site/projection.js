'use strict';
// The forecast view needs a small subset of the national ranking. When the
// full index arrives it becomes the sole source for both map and comparisons.
let compactOutlook;
const outlookData=()=>byBand?stats:compactOutlook;
function requestOutlook(){
  if(!outlookData()&&!failedFiles.has('outlook')&&!requestsInFlight.has('stats')&&!requestsInFlight.has('outlook'))needData(['outlook'])
}
async function initOutlook(encoded){
  const raw=await unpack(encoded);
  if(raw.end!==meta.months.at(-1)||!raw.audit||!raw.eval)throw Error('Inconsistent outlook dates');
  if(byBand)return;
  const index=new Map();
  for(const [id,b,day,n,base,volume] of raw.rows){
    if(!all[id]||!raw.pred[id]?.[b]||!raw.audit[all[id][0]]||n<3||!(base>0))throw Error('Invalid outlook record');
    const r=[id,0,b,day,null,null,null,[n,base],[volume]];
    if(!index.has(id))index.set(id,new Map());
    index.get(id).set(b,r)
  }
  delete raw.rows;
  compactOutlook={...raw,index};
  if(state.tab==='map'&&['estimate','research'].includes(state.panel)){
    if(records)renderDetail();
    drawMarkers()
  }
}
function outlookRows(a){
  const bands=byBand?.[a.id]?.[0]||compactOutlook?.index.get(a.id);
  return bands?[...bands.values()].filter(prediction).sort((x,y)=>y[7][0]-x[7][0]||y[3]-x[3]):[]
}
function compactRow(a,b){
  const rows=compactOutlook?.index.get(a.id);
  if(!rows)return;
  return b==null?outlookRows(a)[0]:rows.get(b)
}
function chooseHorizon(h){
  if(Number.isInteger(h)&&h>=0&&h<3)state.horizon=h
}
function openProjection(){
  if(!chosen||browse.active)return;
  state.panel='estimate';state.type=0;state.metric='forecast';
  requestOutlook();
  if(narrowScreen.matches)layout('detail');
  drawFilters();drawMarkers();renderDetail();$('#detail').scrollTop=0
}
function areaTest(a,h){return outlookData().audit[a[0]].by[monthsF[h]]}
function sufficientTest(v){return v[0]>=200&&v[5]>=3}
function rangeError(a,h){
  const local=areaTest(a,h),national=outlookData().eval[monthsF[h]].all[3];
  return sufficientTest(local)?Math.max(local[3],national):national
}
const deltaMoney=n=>Math.abs(n)<.5?'0원':(n>0?'+':'−')+money(Math.abs(n));
const outlookWindow=h=>{
  const end=meta.months.at(-1);
  const start=new Date(Date.UTC(+end.slice(0,4),+end.slice(4)-1+monthsF[h]-5,1));
  return start.toISOString().slice(0,7).replace('-','.')+' ~ '+horizonDate(h)
};
function floorMix(sample,base){
  if(!sample.length||sample.some(t=>!(t[3]>=1))||!sample.some(t=>t[3]>=6)
     ||sample.filter(t=>t[3]<=2).length*3<sample.length)return 0;
  const middle=median(sample.filter(t=>t[3]>=4).map(t=>t[2]));
  return .35*Math.max(0,Math.min(.05,Math.log(middle/base)))
}
function priceMix(sample,base,shift,region=0){
  const floors=floorMix(sample,base);
  if(!sample.length||shift>0||sample.some(t=>t[4]!==0&&t[4]!==1))return {floors,total:floors};
  const band=area(sample[0][1]);
  const tier=band>0 ? .01*Math.max(region<0?-1:0,Math.min(1,Math.log(base/band/450))):0;
  const broker=sample.filter(t=>!t[4]);
  const low=broker.filter(t=>t[3]===1||t[3]===2).map(t=>t[2]);
  const high=broker.filter(t=>t[3]>=4).map(t=>t[2]);
  if(floors&&low.length&&high.length&&median(high)>median(low))return {floors,tier,total:tier+floors};
  const mix=broker.length>=2&&broker.length<sample.length?
    .25*Math.min(.04,Math.max(-.04,Math.log(median(broker.map(t=>t[2]))/base))):0;
  return {floors:0,tier,mix,total:tier+mix}
}
function demandCheck(previous,base,band,input,drift=0,recent=0){
  const [,region,shift,pace,sale,signals,rent]=input;
  if(!band||rent==null||shift==null)return previous;
  const unit=base/band,bound=(x,a)=>Math.max(-a,Math.min(a,x)),scale=x=>Math.max(0,Math.min(1,x));
  if(shift>0){
    const [fast,left,right]=signals,volume=bound(Math.log((right+50)/(left+50)),.7);
    const correction=.30*bound(fast-sale,.05)+.10*bound(sale-rent,.04)+.01*volume;
    const tier=shift<=.25 ? .01*bound(Math.log(unit/450),1)*scale(1-Math.abs(previous)/.06):0;
    const initial=bound(previous+correction+tier,.25),strong=scale((initial-.015)/.05);
    const [,,,up,down,total]=signals,breadth=bound((up-down)/(total+20),.45);
    const turn=.012*breadth*(1-.7*strong)+.10*bound(fast-pace,.05)
      +.30*scale((shift-.25)/.5)*bound(fast-sale,.03)-.01*strong*bound(Math.log(unit/450),1);
    const prior=bound(initial+turn,.25),pressure=scale((shift-.25)/.5);
    const cost=bound(.65*Math.log(unit/230)+.35*Math.log(base/16500),1);
    const evidence=.4*bound(fast-pace,.025)+.2*bound(recent-.04,.04);
    return bound(prior-.05*pressure*scale((region+.03)/.05)*cost+
      (1-pressure)*scale((prior-.02)/.04)*evidence,.25)
  }
  const gap=bound(sale-rent,.04),premium=.01*scale(Math.log(unit/450));
  const conflict=.5*premium*scale(-sale/.01)*scale((800-unit)/300);
  const trend=scale((previous-.02)/.05)*bound(.03*bound(Math.log(unit/1000),1)-.02*shift,.03);
  const initial=bound(previous+gap*(gap<0 ? .25 : .10)-conflict+trend-.01*shift*scale((unit-650)/350),.25);
  const sparse=scale((45-signals[5])/20);
  const seed=initial-.10*Math.max(0,gap)*scale(-sale/.01);
  const balanced=seed-.25*Math.min(0,gap)*sparse;
  const caution=Math.max(.6*scale((.005-region)/.012),.5*sparse);
  const adjusted=(balanced-.1*scale(1-Math.abs(balanced)/.03)*bound(drift,.06))*(1-caution*scale(1-Math.abs(balanced)/.04));
  const warning=scale(rent/.02)*scale(1-signals[0]/.01);
  const anchor=seed-.1*scale(1-Math.abs(seed)/.03)*bound(drift,.06);
  const prior=bound(adjusted+warning*(anchor-adjusted)+.023*scale((unit-950)/550)*(.4+.6*scale((region+.02)/.04)),.25);
  const liquid=scale((signals[1]+signals[2]-800)/700);
  const balance=.015*scale((unit-900)/400)-.10*bound(drift,.06)-.003*scale(1-Math.abs(sale)/.02);
  const weak=.004*scale((unit-400)/200)*scale(rent/.02)*scale((.005-sale)/.02)*scale((signals[5]-40)/20);
  const momentum=.012*scale((prior-.035)/.03)*bound(Math.log(unit/900),1);
  const premiumMove=.02*scale((unit-1400)/500)*scale(prior/.025)*scale((.08-prior)/.04);
  return bound(prior+scale(1-Math.abs(prior)/.04)*(liquid*balance-weak)+momentum+premiumMove,.25)
}
function confirmMarket(change,base,band,input,drift){
  const [, ,shift,,sale,[,left,right,up,down,total],rent]=input;
  if(!band||shift==null||rent==null)return change;
  const limit=x=>Math.min(1,Math.max(0,x)),breadth=(up-down)/(total+20);
  const flow=Math.log((right+50)/(left+50));
  let step;
  if(shift>0){
    const cost=.65*Math.log(base/(230*band))+.35*Math.log(base/16500);
    const support=limit(breadth/.25)*limit((.10-flow)/.30)*(1-.5*limit(drift/.08));
    const heat=.20*Math.max(-.05,Math.min(.05,drift))*limit(change/.04);
    step=limit((shift-.25)/.5)*(limit(-cost)*(.05*support-heat)-.025*limit(cost)*limit((.005-change)/.025))
  }else{
    const rise=limit(breadth/.20)*limit((breadth-.05)/.15)*limit(rent/.015)*limit(-sale/.005)*limit((.25-flow)/.10);
    const weak=limit(-rent/.01)*limit(-breadth/.20)*limit((80-total)/30)*limit(-flow/.15);
    step=.035*rise*limit(1-Math.abs(change)/.04)-.003*weak*limit((.02-Math.abs(change))/.01)
  }
  return Math.min(.25,Math.max(-.25,change+step))
}
function balanceForecast(previous,base,band,input,recent,offset,n){
  const [,region,shift,pace,sale,[fast,left,right,up,down,total],rent]=input;
  if(!band||shift==null||rent==null)return previous;
  const gate=v=>Math.min(1,Math.max(0,v)),bound=(v,k)=>Math.min(k,Math.max(-k,v));
  let extra;
  if(shift>0){
    const cost=.65*Math.log(base/band/230)+.35*Math.log(base/16500);
    const flow=Math.log((right+50)/(left+50));
    const support=gate((.10-flow)/.30)*gate((.03-fast)/.025)*gate(region/.025);
    extra=.06*gate(-cost)*gate(previous/.03)*gate((shift-.25)/.5)*support*gate((n-1)/3)
  }else{
    const small=gate((80-total)/40),balance=gate(1-Math.abs((up-down)/(total+20))/.15);
    const quiet=small*balance*gate((total-35)/10)*gate(-sale/.005);
    const noise=-.75*quiet*(.30*bound(recent,.03)+bound(previous,.025));
    const cooling=.25*small*gate((pace-fast)/.01)*gate(rent/.02)*bound(offset,.02);
    const active=gate((total-150)/100)*gate(1-Math.abs(region)/.02);
    const tier=.02*active*bound(Math.log(base/band/500),.5);
    extra=(noise+cooling+tier)*gate(1-Math.abs(previous)/.05)
  }
  return bound(previous+extra,.25)
}
function sampleMonths(trades){
  const start=+meta.months[0],monthIndex=m=>12*(Math.floor(m/100)-Math.floor(start/100))+m%100-start%100;
  const blocks=meta.months.map(()=>[]);
  blocks.rows=meta.months.map(()=>[]);
  for(const row of trades){
    const idx=monthIndex(Math.floor(row[0]/100));
    blocks[idx]?.push(row[2]);blocks.rows[idx]?.push(row)
  }
  return blocks
}
// Replay the published signal with only the six months ending at each origin.
// Nothing from the following period, including trade count, enters the estimate.
function replayBase(blocks,end,input,h){
  const region=input[1];
  const left=blocks.slice(end-6,end-3).flat(),right=blocks.slice(end-3,end).flat();
  const n=Math.min(left.length,right.length);
  if(!n||left.length+right.length<3)return null;
  const base=median([...left,...right]);
  const own=Math.max(-.12,Math.min(.12,2*Math.log(median(right)/median(left))));
  const correction=.35*n/(n+5)*(own-region);
  const move=.6*Math.min(.08,Math.max(-.08,Math.log(median(right)/base)))*n/(n+2);
  const strength=trendStrength(region),prices=[...left,...right];
  const prior=end>=12?blocks.slice(end-12,end-6).flat():[];
  const drift=prior.length>=3?Math.log(base/median(prior)):0;
  const offset=prices.reduce((s,p)=>s+Math.min(.07,Math.max(-.07,Math.log(p/base))),0)/prices.length;
  const extra=.2*strength*Math.min(.04,Math.max(-.04,Math.log(median(right)/base)));
  const trend=h<2?trendMultiplier(region)*signalScale(region)*([.95,1.35][h]*region+move)+extra:1.70*region+.55*correction;
  const priorGain=Math.min(.25,Math.max(-.25,trend+offset-.2*Math.max(-.1,Math.min(.1,drift))*(1-strength)));
  const recent=Math.log(median(right)/base),latest=blocks[end-1];
  let logChange=adjustTrend(steadyChange(priorGain,h,input,recent,offset),h,input,recent,offset,drift,
    latest.length?Math.log(median(latest)/base):0);
  if(h===1){
    const sample=blocks.rows.slice(end-6,end).flat(),mix=priceMix(sample,base,input[2],region);
    logChange=Math.min(.25,Math.max(-.25,logChange+mix.total));
    if(input[2]>0||mix.tier!=null){
      const band=area(sample[0][1]);
      logChange=confirmMarket(demandCheck(logChange,base,band,input,drift,recent),base,band,input,drift)
      logChange=balanceForecast(logChange,base,band,input,recent,offset,n)
    }
  }
  return {base,n,mid:base*Math.exp(logChange),change:100*Math.expm1(logChange)}
}
function historicalChecks(a,trades,h){
  const rows=[],blocks=sampleMonths(trades);
  for(const input of outlookData().audit[a[0]].history){
    const ym=input[0];
    const cut=meta.months.indexOf(ym)+1,target=cut+monthsF[h];
    if(cut<6||target>blocks.length)continue;
    const estimate=replayBase(blocks,cut,input,h);
    if(!estimate)continue;
    const realized=blocks.slice(target-6,target).flat(),actual=realized.length>=3?median(realized):null;
    rows.push({ym,target:meta.months[target-1],...estimate,actual,count:realized.length})
  }
  return rows.reverse()
}
function replayReport(a,trades,h){
  const rows=historicalChecks(a,trades,h),valid=rows.filter(x=>x.actual);
  if(!rows.length)return '<p class="hint">당시 표본 기준을 만족한 기간이 없어 이 면적의 과거 전망을 비교할 수 없습니다.</p>';
  const latest=valid[0];
  const detail=rows.map(row=>'<tr><td>'+ym(row.ym)+'<small>→ '+ym(row.target)+'</small></td><td>'+pretty(row.mid)+'</td><td>'+(row.actual?pretty(row.actual):'표본 부족')+'<small>'+row.count+'건</small></td><td>'+(row.actual?(100*Math.abs(row.mid/row.actual-1)).toFixed(1)+'%':'—')+'</td></tr>').join('');
  return '<details class="pastCalls"><summary>이 단지의 과거 전망 · '+valid.length+'/'+rows.length+'회 확인</summary>'+
    (latest?'<p class="hint">'+ym(latest.ym)+' 기준 '+periodsF[h]+' 전망 '+pretty(latest.mid)+' · 실제 '+pretty(latest.actual)+'</p>':'')+
    '<table><thead><tr><th>기준 → 목표</th><th>예상</th><th>실제</th><th>오차율</th></tr></thead><tbody>'+detail+'</tbody></table>'+
    '<p class="hint">같은 면적대의 당시 거래와 지역 지표로 다시 계산했습니다. 목표 월까지 6개월간 거래가 3건 미만이면 실제값을 비워 둡니다. 당시 신고 지연과 정정 전 기록은 복원하지 못했습니다.</p></details>'
}
function errorReport(a,trades,h){
  const v=areaTest(a,h),nation=outlookData().eval[monthsF[h]],ok=sufficientTest(v),city=esc(meta.places[a[0]][1]);
  const row=(label,x)=>'<tr><td>'+label+'</td><td>'+num(x[0])+'</td><td>'+(x[0]?x[1]+'%':'—')+'</td><td>'+(x[0]?x[2]+'%':'—')+'</td></tr>';
  const verdict=!ok?'지역 검증 기준(확인 200건·3개 시점)에 미달해 전국 기준을 씁니다.':v[1]<v[2]?'이 지역에서 기존 가격을 유지한다고 본 경우보다 오차가 작았습니다.':v[1]===v[2]?'이 지역에서는 보합 가정과 오차가 같았습니다.':'이 지역에서는 보합 가정이 더 정확했습니다. 전망을 보수적으로 해석하세요.';
  return '<section class="proof"><div class="row"><h2>'+periodsF[h]+' 전망은 얼마나 맞았나요?</h2><button class="explain" data-do="method">검증 방식</button></div>'+
    '<p class="hint">절대오차율 중앙값 · 낮을수록 정확합니다.</p>'+
    '<table><thead><tr><th>검증 범위</th><th>확인 수</th><th>전망</th><th>보합 가정</th></tr></thead><tbody>'+row(city,v)+row('전국',nation.all)+'</tbody></table>'+
    '<p class="auditVerdict">'+verdict+'</p><p class="hint">지역 내 거래 요건을 충족한 모든 면적을 합쳐 '+num(v[4])+'건 중 '+num(v[0])+'건을 확인했습니다. '+(v[5]?'기준 시점 '+v[5]+'회 중 '+v[6]+'회에서 전망의 중앙 오차가 더 작았습니다. ':'')+'같은 단지와 기간이 겹쳐 독립된 사례는 아닙니다.</p>'+
    districtAudit(a,h)+replayReport(a,trades,h)+'</section>'
}
function comparableOutlook(a,band,h){
  const peers=[];
  for(const other of byDistrict.get(a[0])){
    const row=byBand?getRow(other.id,band):compactRow(other,band),p=prediction(row);
    if(p)peers.push({a:other,r:row,gain:p[h+2]})
  }
  peers.sort((x,y)=>y.gain-x.gain||y.r[7][0]-x.r[7][0]||y.r[3]-x.r[3]||x.a.id-y.a.id);
  const mine=peers.find(x=>x.a===a);
  if(!mine||peers.length<3)return '<section class="peerForecast"><h2>같은 면적대 비교</h2><p class="hint">같은 시군구에 전망이 있는 '+bandName(band)+' 단지가 3곳 미만입니다.</p>'+jumpBtn('지역 전체 전망 보기','localFuture')+'</section>';
  const mid=median(peers.map(x=>x.gain))/100;
  const diff=mine.gain/100-mid;
  return '<section class="peerForecast"><div class="row"><h2>'+esc(meta.places[a[0]][1])+' · '+bandName(band)+'</h2><b>'+periodsF[h]+' 전망</b></div>'+
    '<p class="hint">전망 가능 '+peers.length+'곳의 예상 등락률 중앙값 '+pct(mid)+' · 이 단지 '+(diff>0?'+':'')+diff.toFixed(2)+'%p</p>'+
    peers.slice(0,3).map(({a:other,gain,r},i)=>'<button class="peerOut" data-out-apt="'+other.id+'" data-out-band="'+band+'" '+(other===a?'disabled':'')+'><span>'+(i+1)+'</span><span>'+esc(other[3])+'<small>'+esc(other[4])+' · '+r[7][0]+'건 · 기준 '+short(r[7][1])+'</small></span>'+rate(gain/100)+'</button>').join('')+
    '<button class="more" data-out-rank="'+band+'">같은 면적 전망 순위 전체 보기 '+icon('next',14)+'</button><p class="hint">거래 표본이 다른 단지끼리의 계산 순위입니다. 근소한 차이는 오차 범위 안에서 바뀔 수 있습니다.</p></section>'
}
function customPrices(base,metaNote){
  return '<section class="stress"><h2>내가 생각하는 가격으로 계산</h2><p class="hint">'+esc(metaNote)+'</p>'+
    '<label>기준 금액 (만원)<input type="number" id="manualPrice" inputmode="numeric" min="1" max="100000000" value="'+(base?Math.round(base):'')+'" placeholder="금액 입력"></label>'+
    '<label>연간 변동률 <output id="stressVal">0%</output></label><input id="stressSlider" type="range" aria-label="직접 가정하는 연간 변동률" min="-15" max="15" value="0" step="0.5">'+
    '<div class="range"><span>−15%</span><span>+15%</span></div><div class="trial" id="trial" aria-live="polite">'+(base?manualScenario(Math.round(base),0):'기준 금액을 입력하세요.')+'</div><p class="hint">직접 정한 연간 변동률을 복리로 적용한 예시입니다. 전망과 순위에는 영향을 주지 않습니다.</p></section>'
}
function noProjection(a,rows){
  const from=+meta.months.at(-6)*100,mid=+meta.months.at(-3)*100,end=+meta.months.at(-1)*100+31;
  const trades=records[0].filter(r=>r[0]<=end&&(state.size==null||area(r[1])===state.size));
  const b=state.size??trades.map(t=>area(t[1]))[0];
  const subset=trades.filter(t=>area(t[1])===b),sample=subset.filter(t=>t[0]>=from);
  const recent=sample.filter(t=>t[0]>=mid).length;
  const detail=b==null?'완료 월까지 매매 기록이 없습니다.':bandName(b)+' 매매 '+sample.length+'건 · 앞 3개월 '+(sample.length-recent)+'건, 뒤 3개월 '+recent+'건';
  return '<section class="insufficient"><h2>매매 전망을 보류했어요</h2><p>'+detail+'</p><p>같은 단지·전용면적대에서 6개월 동안 3건 이상, 앞뒤 3개월에 각각 거래가 필요합니다. 집계 중인 거래는 제외합니다.</p>'+
    (rows.length?'<h3>전망이 있는 면적</h3><div class="altBands">'+rows.map(v=>'<button data-size="'+v[2]+'">'+bandName(v[2])+' · '+v[7][0]+'건</button>').join('')+'</div>':'')+
    jumpBtn('같은 지역의 전망 가능 단지 보기','localFuture')+jumpBtn('거래와 무관한 입지 근거 보기','grade')+'</section>'+
    marketPanel(a,b,sample.length?median(sample.map(t=>t[2])):null,null)+customPrices(sample.length?median(sample.map(t=>t[2])):null,sample.length?bandName(b)+' 6개월 매매 중앙값으로 시작합니다. 거래가 드문 면적이므로 참고만 하세요.':'매매가 또는 확인한 호가를 직접 입력하세요.')
}
function marketPulse(a,h){
  const db=outlookData(),input=db.audit[a[0]].history.at(-1);
  const [fast,left,right,up,down,total]=input[5];
  const title=esc(meta.places[a[0]][1]),sufficient=total>=10;
  const ratio=left?100*(right/left-1):null;
  const volume=ratio==null?num(right)+'건':(ratio>0?'+':'')+ratio.toFixed(1)+'%';
  const price=!sufficient?'표본 부족':up>down?'상승 우세':up<down?'하락 우세':'비슷함';
  const text=!sufficient?'가격을 비교할 거래가 적어요':right>left&&up>down?'거래가 늘고 오른 곳이 더 많아요':
    right<left&&up<down?'거래가 줄고 내린 곳이 더 많아요':right<left&&up>down?'거래는 줄었지만 오른 곳이 더 많아요':
    right>left&&up<down?'거래는 늘었지만 내린 곳이 더 많아요':'직전 3개월과 비교한 결과예요';
  const note=input[2]>0&&h!==1?'금리 인상기에는 금리와 단지 가격 변화를 반영합니다. 이 기간의 거래량은 참고용입니다.':
    h===1&&input[2]>0?'금리 인상기에는 가격대와 지역 흐름을 함께 봅니다. 어느 한 분기의 거래가 한 건뿐이면 급등 가능성을 추가로 높이지 않습니다.':
    h===1?'반등을 예상할 때는 전세와 주변 실거래를 함께 봅니다. 매매지수가 내리고 상승·하락이 비슷하면 적은 거래로 생긴 변동은 작게 반영합니다.':'거래량은 1년 전망에 반영합니다.';
  return '<details class="marketPulse"><summary><span>'+title+' · 최근 3개월 '+icon('down',14)+'</span>'+
    '<span class="pulseGrid"><span>매매량<b>'+volume+'</b></span><span>매매가<b>'+price+'</b></span>'+
    '<span>4주 지수<b>'+(fast>0?'상승':fast<0?'하락':'보합')+'</b></span></span></summary>'+
    '<p><strong>'+text+'</strong>'+ym(meta.months.at(-6))+'~'+ym(meta.months.at(-4))+' '+num(left)+'건 → '+ym(meta.months.at(-3))+'~'+asOf()+' '+num(right)+'건</p>'+
    '<p>두 기간에 각각 2건 이상 거래된 단지·면적 '+num(total)+'개 중 상승 '+num(up)+'개, 하락 '+num(down)+'개, 보합 '+num(total-up-down)+'개입니다. 10개 미만이면 우세 방향을 표시하지 않습니다.</p>'+
    '<p>4주 지수는 '+esc(db.features[a[0]][2])+' 매매지수의 변화입니다. '+note+' 집계 중인 거래는 제외합니다.</p></details>'
}
function forecastPanel(a){
  const db=outlookData();
  if(!db)return staged?dataStatus(['outlook'],'retryAnalysis'):missingStats();
  const h=state.horizon,rows=outlookRows(a),r=state.size==null?rows[0]:rows.find(s=>s[2]===state.size);
  if(!r)return noProjection(a,rows);
  const band=r[2],p=prediction(r),base=r[7][1],f=scenario(r,h),feature=db.features[a[0]];
  const error=areaTest(a,h),nation=db.eval[monthsF[h]].all;
  const local=sufficientTest(error),bound=rangeError(a,h),district=esc(meta.places[a[0]][1]);
  const uncertain=f.lo<=base&&f.hi>=base;
  const trades=records[0].filter(t=>area(t[1])===band),last=trades[0];
  const sample=trades.filter(t=>t[0]>=+meta.months.at(-6)*100&&t[0]<=+meta.months.at(-1)*100+31);
  const n=sample.filter(t=>t[0]>=+meta.months.at(-3)*100).length;
  const risk=[];
  const input=db.audit[a[0]].history.at(-1);
  if(h===1&&f.change>=7){
    const rising=input[2]>0,archive=economyFor(a)?.regime.rising[12],same=sameRateHistory(archive,input[2]);
    const check=rising?(same?.surge||archive?.surge):db.eval[12].surge;
    if(check?.flags[1])risk.push((same?'같은 금리 인상폭에서':rising?'과거 금리 인상기':'최근 전국 검증')+' 급등 전망 중 '+(100*check.hits[1]/check.flags[1]).toFixed(1)+'%가 실제로 7% 이상 올랐습니다. 이 단지의 상승 확률과는 다릅니다.')
  }else if(h===1&&f.change>0&&input[4]<0&&input[6]>0){
    risk.push('최근 26주간 지역 전세지수는 올랐지만 매매지수는 내렸습니다.')
  }
  if(!local)risk.push('지역 검증 표본이 부족해 전국 오차를 사용했습니다.');
  if(p[1]===1)risk.push('한쪽 3개월 구간의 거래가 1건뿐입니다.');
  if(local&&error[1]>=error[2])risk.push('이 지역에서는 가격이 그대로라고 봤을 때 오차가 같거나 더 작았습니다.');
  if(h===2)risk.push('2년 전망은 과거 검증 시점이 3회뿐입니다.');
  if(uncertain)risk.push('과거 오차를 반영하면 상승과 하락이 모두 가능합니다.');
  const tabs=seg(periodsF.map((v,i)=>[i,v]),h,'map-h');
  let html='<section class="projection"><div class="row"><h2>'+sizeName(a,band)+' 매매 전망</h2><button class="explain" data-do="method">'+icon('info',15)+' 계산 기준</button></div>'+
    '<div class="horizonPick">'+tabs+'</div><div class="priceOut" aria-live="polite"><span>'+horizonDate(h)+'까지 6개월 예상 중앙값</span>'+
    '<div class="outTotal"><strong>약 '+money(f.mid)+'</strong>'+rate(f.change)+'</div>'+
    '<div class="baseOut"><span>기준 '+money(base)+'</span><b>'+deltaMoney(f.mid-base)+'</b></div>'+
    '<div class="outBand"><span>과거 오차 반영 범위</span><b>'+pretty(f.lo)+' ~ '+pretty(f.hi)+'</b></div></div>'+
    '<p class="hint">'+ym(meta.months.at(-6))+' ~ '+asOf()+' 매매 '+r[7][0]+'건의 중앙값 기준'+(state.size==null?' · 전망 가능한 거래 최다 면적':'')+'</p>'+
    '<div class="outLinks"><button data-do="research">미래 가치 분석 '+icon('next',15)+'</button><button data-do="outProof" aria-label="과거 오차와 보합 기준 비교">'+(local?'지역':'전국')+' 과거 오차 '+(local?error[1]:nation[1])+'% '+icon('down',15)+'</button></div>'+
    (risk.length?'<p class="riskOut">'+risk.join(' ')+'</p>':'')+marketPulse(a,h)+rateCaution(a,h)+
    (last?'<div class="lastOut"><span>최근 실거래 '+money(last[2])+'<small>'+ymd(last[0])+' · '+(last[3]?last[3]+'층':'층 미상')+' '+contractTag(last[0])+'</small></span><span>최근 거래 대비<b>'+deltaMoney(f.mid-last[2])+'</b></span></div>':'')+
    forecastGraph(r)+'<div class="flegend"><i></i>예상 중앙값 <i></i>과거 오차 범위</div>'+
    '<div class="outTargets">'+periodsF.map((label,k)=>{
      const v=scenario(r,k);
      return '<button data-map-h="'+k+'" aria-pressed="'+(k===h)+'"><span>'+label+'<small>'+horizonDate(k)+'</small></span><span>'+money(v.mid)+'<small>'+deltaMoney(v.mid-base)+'</small></span>'+rate(v.change)+'</button>'
    }).join('')+'</div><p class="hint">'+outlookWindow(h)+' 매매 중앙값 추정치입니다. 범위는 '+(bound>nation[3]?district:'전국')+' 과거 절대 로그 오차의 80번째 백분위수로 계산했습니다. 향후 포함 확률을 뜻하지 않습니다.</p></section>';
  html+=marketPanel(a,band,base,f)+errorReport(a,trades,h);
  const regionShift=db.audit[a[0]].history.at(-1);
  const regionRate=regionalChange(regionShift,h);
  const mix=h===1?priceMix(sample,base,regionShift[2],regionShift[1]):null;
  const delta=f.change-regionRate;
  const rent=getRow(a.id,band,1)?.[7]||a.card?.rank.find(q=>q[0]===1&&q[1]===band)?.[3];
  const g=locationGrade(a);
  html+='<section class="outReasons"><h2>가격 전망을 움직인 요인</h2>'+
    '<p class="auditVerdict">단지별 거래 보정 전 기준은 '+pct(regionRate)+'입니다. 단지 거래를 반영해 '+(delta>0?'+':'')+delta.toFixed(2)+'%p 조정했습니다.</p>'+
    kv('단지 · 직전 3개월 대비',rate(p[0]/100))+kv('앞 3개월 / 뒤 3개월',num(sample.length-n)+'건 / '+n+'건')+
    kv('직거래 / 1~2층 거래',sample.filter(t=>t[4]).length+'건 / '+sample.filter(t=>t[3]>=1&&t[3]<=2).length+'건')+
    kv(esc(feature[2])+' 매매지수 · 26주',rate(feature[0]/100))+kv(esc(feature[2])+' 전세지수 · 26주',rate(feature[1]/100))+
    kv('지역 거래 흐름 · 3개월',feature[4]==null?'매매지수 대체':rate(feature[4]/100))+
    '<p class="hint">한국부동산원 지수 '+esc(feature[3])+' 기준 · 지역 비교 조합 '+num(feature[5])+'개. 직거래와 저층도 포함합니다. 개별 호수의 향과 상태는 반영하지 않습니다.</p>'+
    (mix?.tier!=null?kv('㎡당 가격대 보정',pct(100*Math.expm1(mix.tier)))+
      '<p class="hint">전용면적대 기준 ㎡당 450만원을 중심으로 1년 전망에 최대 약 ±1%를 반영합니다. 지역 매매가가 약할 때는 가격대에 따른 상승폭을 줄일 수 있습니다.</p>':'')+
    (mix?.mix?kv('중개거래 가격 차이 보정',pct(100*Math.expm1(mix.mix))):'')+
    (mix?.floors?'<p class="hint">1~2층이 거래의 3분의 1 이상이라 4층 이상 거래와의 가격 차이를 일부 반영했습니다. 실제 거래 금액은 그대로입니다.</p>':'')+
    (rent?.[0]>=3?kv('같은 면적 전세가율 · 6개월',(100*rent[1]/base).toFixed(1)+'%'):'')+
    (g?.total!=null?kv('생활 입지',pts(g.total)):'')+
    '<p class="hint">전세가율·입지·공급·개발 계획은 참고용입니다. '+(h!==1?'거래량과 매매·전세 지수 차이에 따른 추가 조정은 1년 전망에만 적용합니다.':regionShift[2]>0?'인상 폭이 커질수록 거래 총액과 ㎡당 가격대, 지역 흐름을 함께 반영합니다. 개인별 대출액은 알 수 없습니다.':'1년 전망은 매매·전세 지수의 차이와 가격대, 금리 변화를 함께 반영합니다. 가격 흐름이 약할 때는 지역 거래량과 직전 6개월 가격 변화를 추가로 확인합니다.')+'</p>'+
    jumpBtn('입지·수요·공급과 미래 가치 분석','research')+'</section>';
  return html+comparableOutlook(a,band,h)+customPrices(base,'같은 면적대의 6개월 매매 중앙값으로 시작합니다.')+
    '<footer>소수점 이하는 반올림합니다. 개별 주택의 매도가와 투자 수익을 보장하지 않습니다. <button data-do="method">전체 검증 결과</button></footer>'
}
document.addEventListener('click',e=>{
  const el=e.target.closest('button');if(!el)return;
  const v=el.dataset;
  if(v.outApt!=null)selectApt(all[+v.outApt],false,false,+v.outBand,'estimate');
  if(v.outRank!=null){state.size=+v.outRank;localBoard(true)}
});
commands.outProof=()=>$('#detail .proof')?.scrollIntoView({block:'start'});

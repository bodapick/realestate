'use strict';
// Apartment plans group by net area on both the detail and the ranking page.
function unitInfo(a,size,whole=false,gross=0){
  const [rates,plans]=meta.units||(typeof unitPlans!=='undefined'?[unitRatios,unitPlans]:[{},{}]);
  const list=plans[a[2]]||[],b=area(size);
  const exact=n=>Math.round(n*1e4);
  const observed=whole&&a===chosen&&records?.[state.type]?
    new Set(records[state.type].filter(r=>area(r[1])===b).map(r=>exact(r[1]))):null;
  const same=r=>observed?observed.has(exact(r[0])):whole?area(r[0])===b:exact(r[0])===exact(size);
  const plansHere=list.length?list.filter(same):list;
  const registry=gross?[Array.isArray(gross)?[size,gross[0],null,gross[1]]:[size,gross]]:(a.card?.ledger||[]).filter(same);
  const extra=registry.filter(r=>!plansHere.some(p=>exact(r[0])===exact(p[0])));
  const matches=extra.length?plansHere.concat(extra):plansHere;
  const values=matches.map(r=>Math.round(r[1]*.3025));
  for(const r of extra)if(r[3])values.push(Math.round(r[3]*.3025));
  if(values.length){
    const low=Math.min(...values),high=Math.max(...values);
    return {low,high,known:true,label:(low===high?low:low+'~'+high)+'평',matches,ledger:!!extra.length,range:extra.some(r=>r[3])}
  }
  const scale=rates[Math.floor(b/5)];
  if(!scale)return {label:'',low:null,known:false};
  const low=Math.round((whole?b+.5:size)*scale*.3025);
  return {low,known:false,label:'약 '+low+'평'}
}
function supplyLabel(m){
  return m[1]+(m[3]?'~'+m[3]:'')+'㎡'
}
function supplySource(u){
  return u.range?'대장 산출 범위':u.ledger?'대장 산출':'공고·면적표'
}
function sizeName(a,b){
  if(b==null||b<0)return '전체 면적';
  const {label}=unitInfo(a,b,true);
  return (label?label+' · ':'')+bandName(b)
}
function unitDate(){
  const sources=meta.units?.[2]||(typeof unitSources!=='undefined'&&unitSources);
  const registry=sources?.ledger?.[1]?'건축물대장 '+ym(sources.ledger[1]):'';
  if(!sources?.APT)return registry;
  const rows=[['APT','일반'],['Remndr','무순위'],['PblPvtRent','공공지원 민간임대']].filter(([k])=>sources[k]?.[1]);
  return '공고일·대장 기준월 · '+rows.map(([k,title])=>title+' '+esc(sources[k][1])).concat(registry||[]).join(' · ')
}
function unitGuide(){
  const rows=[...new Set(records[state.type].map(row=>row[1]))].sort((a,b)=>a-b);
  pop('평형과 전용면적','<p class="hint">평형은 주거 공용면적을 포함한 공급면적 기준입니다. 전용면적은 집 안에서 사용하는 면적입니다. 같은 전용면적도 공급면적은 다를 수 있어요.</p>'+
    '<table><thead><tr><th>전용</th><th>공급</th><th>평형</th></tr></thead><tbody>'+rows.map(n=>{
      const u=unitInfo(chosen,n);
      return '<tr><td>'+n+'㎡</td><td>'+(u.known?u.matches.map(supplyLabel).join(' / ')+'<small class="dealNet">'+supplySource(u)+'</small>':'미확인')+'</td><td>'+(u.label||'—')+'</td></tr>'
    }).join('')+'</tbody></table><p class="hint">대장 산출은 같은 단지·전용면적의 5세대 이상에서 전용면적과 계단·복도 등 주거 공용면적을 합산한 값입니다. 주차장·관리실은 제외했습니다. 한 지번에서 같은 이름을 쓰는 여러 단지는 해당 전용면적의 대장 계산값이 모두 일치할 때만 함께 적용합니다. 대장 기재 방식에 따라 실제 공급면적과 다를 수 있어 공고·면적표를 우선합니다.</p><p class="hint">‘약’은 청약홈 주택형 자료에서 비슷한 전용면적(5㎡ 구간)의 공급·전용면적 비율 중앙값으로 추정한 값입니다. 실제와 다를 수 있습니다. 미확인 면적은 계약 전 평면도와 주택형을 확인하세요.</p>'+
    '<p class="hint">같은 전용면적에 공급면적이 여러 개면 공고의 각 면적 또는 대장에서 확인한 최소~최대 범위를 표시합니다. 개별 세대 면적은 주택형을 확인하세요. 공고와 단지의 주소·이름·준공 시기를 대조하며 이름이 달라진 경우 실거래 전용면적도 확인합니다.</p><p class="hint">자료 · 국토교통부 건축HUB 전유공용면적, 한국부동산원 청약홈 주택형별 분양정보, 병점역아이파크캐슬·진안골마을주공10단지 단지별 면적표. ㎡ × 0.3025 후 반올림.</p><p class="hint">'+unitDate()+'</p>')
}
const freshTrade=d=>d>+meta.months.at(-1)*100+31;
function monthMark(d){
  if(!freshTrade(d))return '';
  const month=String(d).slice(0,6);
  return month===new Date(Date.now()+9*3600000).toISOString().slice(0,7).replace('-','')?'이번 달':+month.slice(4)+'월 집계 중'
}
function freshNote(){
  pop('이번 달 거래는 집계 중이에요','<p>국토부에 신고된 실제 계약입니다. 추가 신고나 해제에 따라 금액과 건수가 달라질 수 있습니다.</p><p class="hint">'+esc(meta.feed?.asof||'')+' 집계 · 계약일 기준<br>가격 전망과 미래 가치는 '+asOf()+'까지의 완료 월 거래로 계산합니다.</p>')
}
const fitCache={},fitLoads=new Map();
function receiveFit(k,encoded){
  fitCache[k]=unpack(encoded).then(data=>{
    if(data.end!==meta.months.at(-1)||(data.asof||null)!==(meta.feed?.asof||null))throw Error('Snapshot changed');
    if(data.gross){
      if(data.gross.length!==data.rows.length)throw Error('Mismatched supply areas');
      data.gross.forEach((g,i)=>{if(g)data.rows[i].ledger=Array.isArray(g)?g.map(v=>v/1e4):g/1e4});
      delete data.gross
    }
    return data
  });
  fitCache[k].catch(()=>{})
}
function getFit(k){
  if(!fitLoads.has(k))fitLoads.set(k,(async()=>{
    if(!staged)return rawFit(k);
    await loadPack(k);
    if(!fitCache[k])throw Error('Missing search index');
    return await fitCache[k]
  })().catch(e=>{fitLoads.delete(k);packs.delete(k);delete fitCache[k];throw e}));
  return fitLoads.get(k)
}
const fitKey=t=>t?'fitRent':'fitSale';
let homeSearch=null,fitOpenId=0;
async function openHomes(){
  const id=++fitOpenId;
  $('#dashboard').innerHTML='<div class="blank" role="status">맞춤 조건을 준비하고 있어요…</div>';
  try{
    if(!homeSearch)await loadPack('homeFinder');
    if(state.tab==='match'&&fitOpenId===id)homeSearch.open()
  }catch(e){
    if(state.tab==='match')$('#dashboard').innerHTML=dataStatusFallback()
  }
}
function dataStatusFallback(){
  return '<div class="blank">자료를 불러오지 못했어요.<br><button data-do="match" class="primary">다시 시도</button></div>'
}
Object.assign(commands,{unitGuide,freshNote,match:()=>setTab('match')});
const mapShifts=[null,null],shiftBusy=[false,false];
function showMapShift(){
  const t=state.type;
  if(shiftBusy[t])return;
  if(mapShifts[t]){drawMarkers();return}
  shiftBusy[t]=true;
  getFit(fitKey(t)).then(({rows})=>{
    const index=new Map();
    for(const row of rows)if(row[7]!=null)index.set(row[0]*1000+row[1],row[7]/100);
    mapShifts[t]=index
  }).catch(()=>{if(t===state.type&&browse.movement){browse.movement=false;toast('등락률을 불러오지 못했어요. 다시 시도해 주세요.')}})
    .finally(()=>{shiftBusy[t]=false;if(state.tab==='map'&&browse.active&&state.type===t)drawMarkers()})
}
commands.shiftMap=()=>{browse.movement=!browse.movement;if(browse.movement)showMapShift();drawMarkers()};
function pinChange(a,r){
  if(!browse.movement)return '';
  const delta=mapShifts[state.type]?.get(1000*a.id+area(r[1]));
  return delta==null?'':pct(delta)
}
function mapBasis(){
  return '<button class="mapShift" data-do="shiftMap" aria-pressed="'+!!browse.movement+'">'+(browse.movement?'✓ ':'')+'6개월 등락률</button>'
}
// Fetch just the selected districts, plus shared forecast coefficients.
const compareRows=new Map();
const compareBand=(id,b,t=0)=>getRow(id,b,t)||compareRows.get([id,b,t].join('/'));
async function loadComparison(){
  if(!compareSet.length||readyLab())return showCompare();
  pop('단지 비교','<div id="compareWait" class="blank" role="status">선택한 단지의 거래와 주변 시설을 확인하고 있어요…</div>');
  const wait=$('#compareWait'),targets=compareSet.slice();
  try{
    const blocks=await Promise.all(targets.map(([id])=>requestArea(all[id][0])));
    if(!outlookData()&&!await needData(['outlook']))throw Error('Outlook');
    if(!wait.isConnected||!$('#popup').open)return;
    compareRows.clear();
    for(const [i,[id,b]] of targets.entries()){
      const a=all[id];
      if(!readyResearch(a))return withDialog(labFiles,showCompare);
      for(const t of [0,1]){
        const tx=blocks[i][a[1]][t].filter(x=>x[0]>=+meta.months.at(-6)*100&&(b===-1||area(x[1])===b));
        if(!tx.length)continue;
        const [day,size,last]=tx[0],six=[tx.length,median(tx.map(x=>x[2])),null,Math.round(median(tx.map(x=>x[2]*3.3/x[1])))];
        compareRows.set([id,b,t].join('/'),[id,t,b,day,size,last,null,six])
      }
    }
    showCompare()
  }catch(e){
    if(wait.isConnected)wait.innerHTML='자료를 열 수 없습니다.<button class="more" data-do="versus">다시 시도</button>'
  }
}
function homeCompareExtras(a,b){
  const near=contextDB?.nearby[a.id]||a.card?.near,g=locationGrade(a);
  const dist=i=>near?.[i]?esc(near[i][1])+'<br>'+measure(near[i][0]):'—';
  return [dist(0),dist(1),dist(4),dist(2),dist(3),g?pts(g.scores[2]):'—',a[6]?a[6]+'년':'—',
    homeSearch?.travel(a)??'—']
}

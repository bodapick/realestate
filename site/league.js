'use strict';
const league={province:'',code:'',dong:'',band:-1,window:7,min:3,sort:'median',futureSort:'gain',cap:0,page:1,search:'',live:true};
let compareSet=[],lastLeague=[];
let rolling,rollingFailed=false;
async function initRolling(encoded){
  try{
    const data=await unpack(encoded);
    if(!Array.isArray(data.rank))throw Error('Missing rolling ranks');
    rolling=data;rollingFailed=false;
  }catch{rollingError();return}
  if(state.tab==='rank')renderRank();
}
function rollingError(){
  rollingFailed=true;
  if(state.tab==='rank'){
    if(!byBand)needData(['stats']);
    renderRank()
  }
}
function rollingPriceRanks(){
  if(state.tab!=='rank'||!league.live||!meta.feed||!rolling||rollingFailed)return null;
  if(rolling.asof!==meta.feed.asof||rolling.end!==meta.months.at(-1))return null;
  if(!rolling.index){
    const index=all.map(()=>[new Map(),new Map()]);
    for(const row of rolling.rank)index[row[0]][row[1]].set(row[2],row);
    rolling.index=index;
  }
  return rolling;
}
const fTab=()=>state.tab==='future';
const salesBand=(id,b)=>getRow(id,b,0);
const zoneName=()=>[league.province,meta.places[league.code]?.[1],league.dong].filter(Boolean).join(' ')||'전국';
const duo=(r,read=getRow)=>r&&r[2]!==-1&&r[7]?.[0]>=3&&read(r[0],r[2],1-r[1])?.[7]?.[0]>=3;
const ratioOf=(r,read=getRow)=>duo(r,read)?100*read(r[0],r[2],1)[7][1]/read(r[0],r[2],0)[7][1]:null;
const KRsort=(a,b)=>a.localeCompare(b,'ko');
function choose(id,name,pairs,value,extra=''){
  return '<label class="facet"><span>'+name+'</span><select id="'+id+'" aria-label="'+name+'" '+extra+'>'+pairs.map(([v,label])=>'<option value="'+esc(v)+'" '+(String(value)===String(v)?'selected':'')+'>'+esc(label)+'</option>').join('')+'</select></label>'
}
function leagueFilters(){
  const provinces=[...new Set(Object.values(meta.places).map(a=>a[0]))].sort(KRsort);
  const codes=Object.entries(meta.places).filter(([k,r])=>r[0]===league.province).map(([k,r])=>[k,r[1]]).sort((a,b)=>KRsort(a[1],b[1]));
  const dongs=[...new Set((byDistrict.get(league.code)||[]).map(a=>a[4]))].sort(KRsort);
  const bands=[59,84,49,74,75,99,101,114,119,129,134];
  const options=new Set();
  const live=rollingPriceRanks(),index=live?.index||byBand;
  if(league.code)for(const a of byDistrict.get(league.code)||[])for(const [k,r] of index[a.id][fTab()?0:state.type]){if(k>=0&&(!fTab()||prediction(r)))options.add(k)}
  else for(const row of (live||stats).rank)if(row[2]>=0)options.add(row[2]);
  if(league.band>=0)options.add(league.band);
  const areaChoices=[...bands,...[...options].filter(b=>!bands.includes(b)).sort((a,b)=>a-b)];
  const compact=state.tab==='rank'||state.tab==='future';
  return '<div class="facets'+(compact?' rankFilters'+(league.expanded?' expanded':''):'')+'">'+choose('rankRegion','시도',[['','전국'],...provinces.map(k=>[k,k])],league.province)+
    choose('rankDistrict','시군구',[['','전체 시군구'],...codes],league.code,league.province?'':'disabled')+
    choose('rankTown','읍면동',[['','전체 읍면동'],...dongs.map(k=>[k,k])],league.dong,league.code?'':'disabled')+
    choose('rankArea','전용면적',[[-1,state.tab==='value'||fTab()||['change','ratio','gap'].includes(league.sort)?'대표 면적':'전체 면적'],...areaChoices.map(k=>[k,bandName(k)])],league.band)+
    choose('rankMin','최소 거래량',[[1,'1건 이상'],[3,'3건 이상'],[5,'5건 이상'],[10,'10건 이상'],[20,'20건 이상'],[50,'50건 이상']].filter(([n])=>!fTab()||n>=3),fTab()?Math.max(3,league.min):league.min)+
    choose('rankCap','중앙값 상한',[[0,'제한 없음'],[30000,'3억 이하'],[50000,'5억 이하'],[70000,'7억 이하'],[100000,'10억 이하'],[150000,'15억 이하'],[200000,'20억 이하'],[300000,'30억 이하']],league.cap)+
    (compact?'<button data-do="advancedRank" aria-expanded="'+!!league.expanded+'">'+(league.expanded?'접기':(league.band>0?bandName(league.band)+' · ':'')+league.min+'건 이상'+(league.cap?' · '+short(league.cap)+' 이하':'')+' · 조건')+icon('down',14)+'</button>':'')+
    '<button data-do="leagueReset" title="조건 초기화" aria-label="조건 초기화">'+icon('refresh',17)+'초기화</button></div>';
}
const sortNames={median:'중앙값',high:'최고가',unit:'3.3㎡당',count:'거래량',latest:'최근 가격',date:'최근 거래일',change:'6개월 등락률',ratio:'전세가율',gap:'갭 낮은 순',gain:'예상 상승률',estimated:'예상 가격'};
function sortedRows(){
  const future=fTab(),sort=future?league.futureSort:league.sort,ts=future?0:state.type;
  const same=['change','ratio','gap'].includes(sort);
  const idx=future||same?7:league.window;
  const rows=league.code?byDistrict.get(league.code):all;
  const index=rollingPriceRanks()?.index||byBand;
  const read=(id,b,t)=>index[id][t].get(b);
  const out=[];
  for(const a of rows){
    if(league.province&&meta.places[a[0]][0]!==league.province||league.dong&&a[4]!==league.dong)continue;
    let r;
    if(league.band!==-1)r=read(a.id,league.band,ts);
    else if(future)r=bestRow(a.id,true);
    else if(same){
      for(const b of index[a.id][ts].values()){
        if(b[2]<0||!b[7]||(sort==='change'?b[7][4]==null:!duo(b,read)))continue;
        if(!r||b[7][0]>r[7][0]||b[7][0]===r[7][0]&&b[3]>r[3])r=b
      }
    }else r=read(a.id,-1,ts);
    if(!r?.[idx])continue;
    const v=r[idx],f=future?scenario(r,state.horizon):null;
    if(v[0]<league.min||league.cap&&v[1]>league.cap||future&&!f)continue;
    const value=sort==='gain'?f.change:sort==='estimated'?f.mid:sort==='median'?v[1]:sort==='high'?v[2]:sort==='unit'?v[3]:sort==='latest'?r[5]:sort==='date'?r[3]:sort==='change'?v[4]==null?null:v[4]/100:sort==='ratio'?ratioOf(r,read):sort==='gap'?(duo(r,read)?read(a.id,r[2],0)[7][1]-read(a.id,r[2],1)[7][1]:null):v[0];
    if(value==null)continue;
    out.push({a,r,v,f,value})
  }
  out.sort((x,y)=>(sort==='gap'?-1:1)*(y.value-x.value)||y.v[0]-x.v[0]||y.r[3]-x.r[3]||x.a.id-y.a.id);
  return out
}
function pinCompare(a,band){
  const item=compareSet.find(v=>v[0]===a.id&&v[1]===band);
  return '<button class="comparePin '+(item?'added':'')+'" aria-label="'+esc(a[3])+' 비교 '+(item?'해제':'추가')+'" data-compare="'+a.id+'" data-cband="'+band+'" aria-pressed="'+!!item+'">'+(item?'✓':'＋')+'</button>'
}
function valueLabel(x,sort){
  if(sort==='gain'||sort==='change')return rate(x);
  if(sort==='ratio')return x.toFixed(1)+'%';
  if(sort==='count')return num(x)+'건';
  if(sort==='estimated')return pretty(x);
  return (x<0?'−':'')+money(Math.abs(x));
}
function renderRank(){
  if(state.tab==='value'){renderValue();return}
  const target=$('#dashboard');
  const future=fTab(),sort=future?league.futureSort:league.sort;
  const wantsLive=!future&&league.live&&meta.feed;
  const live=rollingPriceRanks();
  if(wantsLive&&!rolling&&!rollingFailed){
    target.innerHTML='<p class="blank" role="status">최신 거래를 포함한 순위를 불러오고 있습니다.</p>';return
  }
  if(!live&&!byBand){
    if(wantsLive&&!rollingFailed&&!failedFiles.has('stats'))needData(['stats']);
    target.innerHTML=missingStats();return
  }
  const fixed=future||['change','ratio','gap'].includes(sort);
  const nMonths=fixed?6:[3,6,12][league.window-6];
  const list=sortedRows(),total=list.length;
  lastLeague=list;
  const months=live?meta.months.concat(meta.feed.months):meta.months;
  const span=ym(months.at(-nMonths))+' – '+ym(months.at(-1));
  const caption=future?horizonDate(state.horizon)+'까지 '+periodsF[state.horizon]+' 전망':live?esc(live.asof.slice(5).replace('-','.'))+' 집계':'완료 월 기준';
  const toggle=!future&&meta.feed?'<button class="rankLive" data-do="rankLive" aria-pressed="'+!!live+'">'+(live?'✓ ':'')+meta.feed.months.map(m=>Number(m.slice(-2))+'월').join('·')+' 거래 포함</button>':'';
  let s='<div class="frame board"><div class="row dashhead"><div><h1>'+(future?'매매가격 전망 순위':'지역별 아파트 가격 순위')+'</h1><p class="rankPeriod">'+span+' 계약 · '+caption+toggle+'</p></div><div class="dashopts">'+(future?seg(periodsF.map((s,i)=>[i,s]),state.horizon,'horizon'):tradeSwitch()+(!fixed?seg([[6,'3개월'],[7,'6개월'],[8,'1년']],league.window,'window'):'<small>6개월 기준</small>'))+'</div></div>';
  if(wantsLive&&!live)s+='<p class="rankWarning">최신 자료를 확인할 수 없어 '+asOf()+'까지의 순위를 표시합니다. 최근 월 포함을 눌러 다시 시도하세요.</p>';
  if(live&&meta.feed.skipped.length)s+='<p class="rankWarning">최신 자료가 없는 '+num(meta.feed.skipped.length)+'개 지역은 제외했습니다. 최근 월 포함을 끄면 완료 월 순위를 볼 수 있습니다.</p>';
  s+=leagueFilters();
  const options=future?['gain','estimated']:['median','high','count','date','latest','unit','change','ratio','gap'];
  s+='<div class="sortLine">'+options.map(k=>'<button data-orderby="'+k+'" class="'+(k===sort?'on':'')+'">'+sortNames[k]+'</button>').join('')+'</div>';
  if(future){
    const info=stats.eval[monthsF[state.horizon]];
    const v=info.top84;
    const test=stats.audit[league.code]?.by[monthsF[state.horizon]];
    const regionCheck=test?'<br>'+esc(meta.places[league.code][1])+' · '+(sufficientTest(test)?'지역 오차 '+test[1]+'% · 보합 가정 '+test[2]+'%'+(test[1]>=test[2]?' · 보합 가정 대비 개선 미확인':''):'지역 검증 표본 부족'):'';
    s+='<div class="alertF">'+icon('info',19)+'<span>'+periodsF[state.horizon]+' 전망의 전국 과거 절대오차율 중앙값 <b>'+info.all[1]+'%</b> · '+Object.keys(info.cuts).length+'개 시점. '+(league.band<0?'단지마다 거래가 가장 많은 추정 가능 면적을 표시합니다. ':'')+'예상 순위는 투자 수익을 보장하지 않습니다.'+regionCheck+(sort==='gain'&&league.band===84?'<br>전국 84㎡대 검증에서 지역별 상위 20% 중 이후 등락률이 지역 중앙값을 넘은 비율은 <b>'+(v[2]/v[1]*100).toFixed(1)+'%</b>였습니다.':'')+'</span><button data-do="method">검증 보기 '+icon('next',14)+'</button></div>'
  }
  const notes={
    date:'최근 계약일이 늦은 순입니다. 같은 날에는 거래량이 많은 단지가 먼저 나옵니다.',
    median:'거래 가격의 중앙값이 높은 순입니다.',high:'기간 중 가장 비싼 계약을 비교합니다.',unit:'거래별 가격을 전용면적 3.3㎡로 환산한 중앙값입니다.',latest:'선택 기간의 마지막 계약 금액입니다.',count:'해당 기간의 계약 건수 순입니다.',
    change:'최근 6개월과 직전 6개월에 각각 3건 이상 거래된 같은 면적대의 중앙값을 비교합니다.',
    ratio:'같은 면적대의 전세 중앙값을 매매 중앙값으로 나눕니다. 각 3건 이상입니다.',
    gap:'같은 면적대의 매매 중앙값에서 전세 중앙값을 뺀 금액입니다. 각 3건 이상입니다.',
    gain:'기준 중앙값 대비 예상 변화가 큰 순입니다.',estimated:'목표 월까지 6개월 예상 중앙값이 높은 순입니다.'
  };
  const first=(league.page-1)*40;
  if(first>=total&&first>0){league.page=1;return renderRank()}
  s+='<section class="leagueList"><div class="row regionHead"><div><h2>'+esc(zoneName())+' <small>'+num(total)+'개 단지</small></h2><p>'+notes[sort]+(!future&&league.band<0?(fixed?' 거래가 많은 비교 가능 면적을 대표로 표시합니다.':' 면적이 섞여 있으니 같은 크기끼리도 비교해 보세요.'):'')+'</p></div><button data-do="versus">비교함 <b>'+compareSet.length+'</b> '+icon('next',15)+'</button></div>';
  const byDate=sort==='date',showPrice=sort==='count'||byDate;
  s+='<div class="headingRow placeLine"><span>순위</span><span>단지 · 전용면적대</span><span class="desktopOnly">'+(future?'6개월 중앙값':byDate?'거래량':'최근 거래일')+'</span><span class="desktopOnly">'+(future?sort==='gain'?'예상 중앙값':'예상 상승률':sort==='median'?'3.3㎡당':'중앙값')+'</span><span class="countCol">'+(showPrice?'최근가':'거래량')+'</span><span>'+sortNames[sort]+'</span><span>비교</span></div>';
  const scale=Math.max(1,Math.abs(list[0]?.value||0),Math.abs(list.at(-1)?.value||0));
  s+=list.slice(first,first+40).map(({a,r,v,f,value},i)=>{
    const numRank=first+i+1;
    const aux=future?(sort==='gain'?pretty(f.mid):rate(f.change)):(sort==='median'?money(v[3]):money(v[1]));
    const date=ymd(r[3]).slice(2),provisional=!!live&&r[3]>Number(meta.months.at(-1))*100+31;
    const stamp='<span class="contractDay">'+(provisional?'<em>'+monthMark(r[3])+'</em>':'')+date+'</span>';
    const size=r[2]>=0?sizeName(a,r[2]):sort==='latest'||byDate?sizeName(a,area(r[4])):'전체';
    const mobile=future||byDate?'':'<span class="mobileAux">'+stamp+'</span>';
    const bar='<i style="width:'+Math.min(100,Math.abs(value)*100/scale).toFixed(1)+'%"></i>';
    const main=byDate?stamp:valueLabel(value,sort)+bar;
    return '<div class="placeLine"><button class="placeBtn" data-place="'+(numRank-1)+'"><span class="position '+(numRank<=3?'best':'')+'">'+numRank+'</span>'+
      '<span class="aptCell"><b>'+esc(a[3])+'</b><small>'+esc(region(a)+' '+a[4])+' · '+size+'</small>'+mobile+'</span>'+
      '<span class="desktopOnly">'+(future?money(v[1]):byDate?num(v[0])+'건':stamp)+'</span><span class="desktopOnly">'+aux+'</span>'+
      '<span class="countCol">'+(showPrice?money(r[5]):num(v[0])+'건')+'</span><span class="hotValue">'+main+
      (future?'<small class="mobileAux">'+(sort==='gain'?pretty(f.mid):pct(f.change))+'</small>':'')+'</span></button>'+pinCompare(a,r[2])+'</div>'
  }).join('');
  if(!total)s+='<div class="blank">이 조건에 해당하는 단지가 없습니다.<button class="more" data-do="leagueReset">전체 조건으로 돌아가기</button></div>';
  if(total>40)s+='<div class="pages"><button data-page="'+(league.page-1)+'" '+(!first?'disabled':'')+'>'+icon('back',16)+' 이전</button><span>'+league.page+' / '+Math.ceil(total/40)+'</span><button data-page="'+(league.page+1)+'" '+(first+40>=total?'disabled':'')+'>다음 '+icon('next',16)+'</button></div>';
  const tie='같은 값은 거래량, 최근 계약일, 단지 순서로 정렬합니다.';
  target.innerHTML=s+'</section><footer>'+tie+' '+(future?'선택한 기간의 예상 가격은 목표 월까지 6개월의 매매 중앙값을 뜻합니다.':'국토교통부 실거래 공개자료에서 해제 거래와 월세가 있는 계약을 제외했습니다.'+(live?' 최신 거래는 추가 신고와 해제에 따라 바뀔 수 있습니다.':''))+' <button data-do="info">자료 안내</button></footer></div>';
}
function localBoard(future,a=chosen){
  league.province=meta.places[a[0]][0];league.code=a[0];league.dong='';league.page=1;
  league.band=future&&a===chosen&&!prediction(pickRow(a))?-1:state.size??-1;league.window=7;league.cap=0;
  league.sort='median';league.futureSort='gain';league.min=3;
  setTab(future?'future':'rank')
}
function compareToggle(id,b){
  const at=compareSet.findIndex(r=>r[0]===id&&r[1]===b);
  if(at!==-1)compareSet.splice(at,1);
  else{
    if(compareSet.length>=4){commands.versus();return}
    compareSet.push([id,b]);
  }
  $('#compCount').textContent=compareSet.length||'';
  if(['rank','future','value'].includes(state.tab)){
    const offset=$('#dashboard').scrollTop;renderRank();$('#dashboard').scrollTop=offset
  }
  if($('#popup').open){showCompare();return}
  toast(at===-1?'비교함에 추가했습니다. 상단의 비교에서 확인하세요.':'비교함에서 뺐습니다.')
}
function showCompare(){
  const rows=compareSet.map(([id,band])=>{
    const a=all[id],r=compareBand(id,band,0),v=compareBand(id,band,1),f=scenario(r,state.horizon);
    const view=[r?.[7]?money(r[7][1]):'—',v?.[7]?money(v[7][1]):'—',num(r?.[7]?.[0]||0)+'건',r?.[7]?.[3]?money(r[7][3]):'—',!duo(r,compareBand)?'—':ratioOf(r,compareBand).toFixed(1)+'%',f?pretty(f.mid):'—',f?rate(f.change):'—',...moreCompare(a,r),...homeCompareExtras(a,band)];
    return {a,band,view}
  });
  const labels=['매매 중앙값','전세 중앙값','매매 거래량','매매 3.3㎡당','전세가율',periodsF[state.horizon]+' 예상가','예상 변화','주변 대비 보정 차이','미래 가치','생활 접근성','미분양 주택','가까운 역','가까운 초등학교','생활 상점','공원','병의원','상권 접근성','준공','맞춤 출근'];
  let s='<p class="hint">최대 4개 단지·면적을 비교합니다. '+asOf()+'까지 6개월 기준입니다. 시설은 직선거리이며 학교 배정과 다를 수 있습니다.</p>';
  if(rows.length){
    s+='<div class="scrollTable"><table><thead><tr><th>비교 기준</th>'+rows.map(({a,band})=>'<th><button data-open-comp="'+a.id+'" data-cband="'+band+'">'+esc(a[3])+'</button><small>'+esc(a[4])+' · '+sizeName(a,band)+'</small></th>').join('')+'</tr></thead><tbody>';
    s+=labels.map((k,i)=>'<tr><td>'+k+'</td>'+rows.map(r=>'<td>'+r.view[i]+'</td>').join('')+'</tr>').join('');
    s+='<tr><td></td>'+rows.map(({a,band})=>'<td><button data-compare="'+a.id+'" data-cband="'+band+'">삭제</button></td>').join('')+'</tr></tbody></table></div><p class="hint">전체 면적과 표본 부족 항목에는 전세가율과 예상가가 표시되지 않습니다. 같은 크기의 면적대를 선택해 비교해 보세요.</p>'
  }else s+='<p class="blank">가격 순위에서 ＋를 누르거나<br>단지에서 비교를 눌러 추가하세요.</p>';
  s+='<button class="more" data-do="rank">가격 순위에서 단지 고르기 '+icon('next',15)+'</button>';
  pop('단지 비교 · '+rows.length+'/4',s)
}
Object.assign(commands,{
  rankLive:()=>{
    league.live=!rollingPriceRanks();league.page=1;
    if(league.live){rollingFailed=false;needData(['rolling'])}
    else needData(['stats']);
    renderRank()
  },
  advancedRank:()=>{league.expanded=!league.expanded;renderRank()},
  future:()=>setTab('future'),localRank:()=>localBoard(false),localFuture:()=>localBoard(true),versus:showCompare,
  addCurrent:()=>{
    const b=activeRow(chosen)?.[2]??state.size??-1;
    if(!compareSet.some(r=>r[0]===chosen.id&&r[1]===b))compareToggle(chosen.id,b);
    showCompare()
  },
  leagueReset:()=>{if(state.tab==='value'){lab.wider=false;lab.strict=true}Object.assign(league,{province:'',code:'',dong:'',band:-1,window:7,min:3,cap:0,page:1});renderRank()}
});
document.addEventListener('click',e=>{
  const el=e.target.closest('button');if(!el)return;
  const v=el.dataset;
  if(v.place!=null){
    const {a,r}=lastLeague[+v.place];const isF=fTab();
    if(isF)state.type=0;
    state.period=[3,6,12][league.window-6];if(isF||['ratio','gap','change'].includes(league.sort))state.period=6;
    selectApt(a,false,false,r[2]===-1?null:r[2],isF?'estimate':'actual');return
  }
  if(v.openComp!=null){selectApt(all[+v.openComp],false,false,+v.cband===-1?null:+v.cband);return}
  if(v.compare!=null){compareToggle(+v.compare,+v.cband);return}
  if(v.horizon!=null)chooseHorizon(+v.horizon);
  else if(v.window!=null)league.window=+v.window;
  else if(v.orderby)league[fTab()?'futureSort':'sort']=v.orderby;
  else if(v.page){league.page=+v.page;renderRank();$('#dashboard').scrollTop=0;return}
  else return;
  league.page=1;renderRank()
});
document.addEventListener('change',e=>{
  const id=e.target.id,attr={rankRegion:'province',rankDistrict:'code',rankTown:'dong',rankArea:'band',rankCap:'cap',rankMin:'min'}[id];
  if(!attr)return;
  if(attr==='province')league.code='';
  if(attr==='province'||attr==='code')league.dong='';
  league[attr]=['min','cap','band'].includes(attr)?+e.target.value:e.target.value;
  league.page=1;renderRank()
})

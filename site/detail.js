'use strict';
function plot(series,{format,color='#2466ef',volumes=[],dates,unit}){
  const valid=series.filter(x=>x!=null);if(!valid.length)return '';
  const w=356,h=166,top=13,bottom=volumes.length?108:137;
  const lo=Math.min(...valid),hi=Math.max(...valid),mid=(lo+hi)/2,range=hi-lo||Math.max(0.04,Math.abs(hi)*.05),n=series.length;
  const step=295/n,x=i=>3+step*(i+.5),y=v=>(bottom+top)/2-(v-mid)*(bottom-top)/range;
  let bg='',bars='',line='',pts='',hit='',ticks='',fill='',first=null,prev=null;
  for(const v of [mid+range/2,mid,mid-range/2]){
    bg+='<path d="M3 '+y(v)+'H301" stroke="#e4e9f1" stroke-dasharray="3 3"/><text x="354" y="'+(y(v)+4)+'" text-anchor="end">'+esc(format(v))+'</text>';
  }
  const maxVol=Math.max(1,...volumes),every=Math.ceil(n/5);
  for(let i=0;i<n;i++){
    const v=series[i],cx=x(i),cy=y(v);
    if(v!=null){
      if(first==null)first=i;
      if(prev!==null&&prev!==i-1)line+='<path d="M'+x(prev)+' '+y(series[prev])+'L'+cx+' '+cy+'" fill="none" stroke="'+color+'" stroke-width="1.4" stroke-dasharray="3 4"/>';
      if(prev===i-1&&prev!=null)line+='<path d="M'+x(prev)+' '+y(series[prev])+'L'+cx+' '+cy+'" fill="none" stroke="'+color+'" stroke-width="2.5"/>';
      fill+=(prev==null?'M':'L')+cx+','+cy;
      prev=i;
      if(n<20||i===n-1||i===0||series[i-1]==null)pts+='<circle cx="'+cx+'" cy="'+cy+'" r="'+(i===n-1?4.4:2.9)+'" stroke="#fff" stroke-width="1.5" fill="'+color+'"/>';
    }
    if(volumes[i]){const vh=26*volumes[i]/maxVol;bars+='<rect x="'+(cx-step*.32)+'" y="'+(142-vh)+'" width="'+step*.64+'" height="'+vh+'" rx="1.7" fill="#bed5fc"/>'}
    if((i%every===0&&n-i>every*.63)||i===n-1)ticks+='<text x="'+Math.max(16,cx)+'" y="161" text-anchor="middle">'+esc(dates[i].slice(2))+'</text>';
    const title=dates[i]+'  ·  '+(v==null?'자료 없음':unit(v))+(volumes.length?'  ·  '+volumes[i]+'건':'');
    hit+='<rect class="hit" data-tip="'+esc(title)+'" x="'+(3+step*i)+'" y="1" width="'+step+'" height="144" />'
  }
  if(volumes.length)bars+='<text x="354" y="139" text-anchor="end">'+maxVol+'건</text>';
  const shade=valid.length===n?'<path d="'+fill+'L'+x(prev)+','+bottom+'H'+x(first)+'Z" fill="url(#shade)"/>':'';
  return '<div class="plot"><svg role="img" aria-label="기간별 추이" viewBox="0 0 '+w+' '+h+'"><defs><linearGradient id="shade" x1="0" x2="0" y1="0" y2="1"><stop stop-color="'+color+'" stop-opacity=".15"/><stop offset="1" stop-color="'+color+'" stop-opacity="0"/></linearGradient></defs>'+bg+bars+shade+line+pts+ticks+hit+'</svg><div class="tip" hidden></div></div>';
}
document.addEventListener('pointerover',e=>{
  const el=e.target.closest('[data-tip]');
  if(!el)return;
  const panel=el.closest('.plot'),t=panel.querySelector('.tip');
  t.textContent=el.dataset.tip;t.hidden=false;
  panel.onpointerleave=()=>t.hidden=true;
});
function pricePair(last){
  const months=[...meta.months,...(feedOK(chosen)?meta.feed.months:[])];
  const start=Number(months.at(-12))*100;
  const band=last&&area(last[1]),from=Number(months.at(-3))*100;
  const prices=last?records[state.type].filter(v=>area(v[1])===band&&v[0]>=from).map(v=>v[2]):[];
  const mid=prices.length?'중앙값 '+money(median(prices)):'거래 없음';
  const recent=last?'<div class="recentBand" title="'+ym(months.at(-3))+' ~ '+ym(months.at(-1))+' 계약 기준"><span>'+bandName(band)+' · 3개월 '+kind()+' '+num(prices.length)+'건</span><b>'+mid+'</b></div>':'';
  return '<div class="dealTop pricePair">'+records.map((rows,t)=>{
    const r=rows.find(v=>state.size==null||area(v[1])===state.size),on=t===state.type;
    const badge=r?contractTag(r[0]):'';
    const count=rows.filter(v=>(state.size==null||area(v[1])===state.size)&&v[0]>=start).length;
    return '<button data-type="'+t+'" aria-pressed="'+on+'" '+(!r?'disabled':'')+'><span>최근 '+(t?'전세':'매매')+' 실거래</span>'+
      (r?'<b class="value">'+money(r[2])+'</b><small>'+ymd(r[0])+(badge?' · '+badge:'')+'</small><small>'+r[1]+'㎡ · '+(r[3]||'미상')+'층 · 1년 '+num(count)+'건</small>':'<b>거래 없음</b>')+'</button>'
  }).join('')+'</div>'+recent
}
function renderDetail(){
  if(!records)return;
  const a=chosen,rs=records[state.type],fav=favorites.includes(a[2]);
  const groups=new Map();
  for(const row of rs){
    const key=area(row[1]);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(row)
  }
  if(state.size!=null&&!groups.has(state.size)){
    if(state.panel==='actual')state.size=null;
    else groups.set(state.size,[])
  }
  if(state.panel==='research'&&!readyLab()){
    if(a.card&&districtMarket(a))requestOutlook();
    else if(labFiles.every(k=>!failedFiles.has(k)))needData(labFiles)
  }
  if(state.panel==='estimate')requestOutlook();
  if(state.size!=null&&state.panel==='actual')requestBand(state.size);
  const sorted=[...groups.keys()].sort((a,b)=>a-b);
  const sizes=sorted.map(k=>[k,sizeName(a,k)]);
  const selectSize=sizes.length>3?'<label class="drop"><span>'+(state.size==null?'전용 전체':sizeName(a,state.size))+'</span>'+icon('down')+'<select id="size" aria-label="전용면적대"><option value="">전체 면적</option>'+sizes.map(([k,l])=>'<option value="'+k+'" '+(k===state.size?'selected':'')+'>'+l+' ('+groups.get(k).length+'건)</option>').join('')+'</select></label>':'<div class="sizes">'+[['','전체'],...sizes].map(([k,l])=>'<button class="'+(k===(state.size??'')?'on':'')+'" data-size="'+k+'">'+(k===''?l:l.split(' · ').map(v=>'<span>'+v+'</span>').join(''))+'</button>').join('')+'</div>';
  const chosenRows=state.size==null?rs:groups.get(state.size);
  const months=[...meta.months,...(feedOK(a)?meta.feed.months:[])].slice(-state.period);
  const subset=chosenRows.filter(r=>r[0]>=Number(months[0])*100);
  const last=chosenRows[0],priceRows=subset.map(r=>r[2]),byMonth=months.map(m=>subset.filter(r=>Math.floor(r[0]/100)===Number(m)));
  const trend=byMonth.map(arr=>arr.length?median(arr.map(r=>r[2])):null),counts=byMonth.map(r=>r.length);
  const findIndex=meta.idx.findIndex(r=>r[0]===meta.places[a[0]][0]&&r[1]===meta.places[a[0]][1]);
  const idx=findIndex>=0?findIndex:meta.idx.findIndex(r=>r[0]===meta.places[a[0]][0]&&r[2]===1);
  const rec=meta.idx[idx],change=rec?delta(rec,4):null;
  const url='https://map.naver.com/p/search/'+encodeURIComponent(addr(a)+' '+a[3]);
  let html=(homeSearch?.back(a)||'')+scopeBack()+'<section class="summary"><div class="row start"><button class="square backList" aria-label="지도 목록으로" title="지도 목록으로" data-do="listBack">'+icon('back',21)+'</button><div class="title"><h1>'+esc(a[3])+'</h1><a class="addr" href="'+url+'" target="_blank" rel="noopener">'+esc(addr(a))+' '+icon('ext',13)+'</a></div><button class="square '+(fav?'filled':'')+'" data-do="star" title="관심 단지" aria-label="관심 단지" aria-pressed="'+fav+'">'+icon('star',21)+'</button><button class="square" data-do="share" aria-label="단지 링크 복사" title="단지 링크 복사">'+icon('share',20)+'</button></div>';
  if(!feedOK(a)||daysOld(meta.feed.asof)>2)html+='<button data-do="info" class="ageNote">'+icon('info',14)+(feedOK(a)?'갱신 지연 · '+esc(meta.feed.asof.slice(0,10))+' 집계':'최근 월 미수록 · '+asOf()+'까지')+'</button>';
  const facts='<div class="facts">'+(a[6]?a[6]+'년 준공':'준공연도 미상')+'<i></i>'+(a[9]===1?(atlas?.detail[a[2]]?.[0]||a.card?.label||'단지 위치 추정'):a[9]===2?'읍면동 중심 · 단지 좌표 미확인':'시군구 중심 · 단지 좌표 미확인')+'</div>';
  if(sizes.length)html+='<div class="row sizeLine"><button class="unitHelp" data-do="unitGuide">평형 '+icon('info',14)+'</button>'+selectSize+'</div>';
  if(state.panel==='actual'&&last){
    const unit=unitInfo(a,last[1]);
    if(unit.known&&unit.matches.length===1)html+='<button class="unitHelp supplyInfo" data-do="unitGuide"><span>전용 '+last[1]+'㎡</span><span>공급 '+supplyLabel(unit.matches[0])+'</span><span>'+supplySource(unit)+icon('info',13)+'</span></button>'
  }
  if(state.panel==='actual')html+=pricePair(last)+quickInsight(a)+nearbyOffers('detail')+'<div class="simpleActions">'+button('quick',icon('pin',15)+'주변 시설')+button('travel','길찾기')+'<button data-do="deals">거래 내역 '+icon('down',14)+'</button></div>';

  if(state.panel==='actual')html+=userPosition(a);
  else if(state.panel!=='estimate')html+='<p class="basisLine">'+(a[6]?a[6]+'년 준공 · ':'')+asOf()+' 매매 집계 기준</p>';
  html+='</section>'+panelBar();
  if(state.panel==='research'){ $('#detail').innerHTML=html+researchPanel(a)+'<section class="aroundApt">'+facts+evidenceLink(a)+'</section>';setHash();return }
  if(state.panel==='estimate'&&!state.type){
    $('#detail').innerHTML=html+forecastPanel(a)+'<section class="aroundApt">'+facts+evidenceLink(a)+'</section>';
    setHash();return
  }
  if(!last){
    html+='<section class="blank">수록 기간에 '+kind()+' 거래가 없습니다.<br><button class="primary" data-type="'+(1-state.type)+'">'+(state.type?'매매':'전세')+' 내역 보기</button></section>';
  }else{
    const prior=chosenRows.find(r=>r[1]===last[1]&&r[0]<last[0]);
    const diff=prior?Math.round((last[2]/prior[2]-1)*10000)/100:null;
    const compare=prior?'<button class="compare" data-do="comparison" title="동일 면적 직전 거래 보기">직전 동일 면적 대비 '+rate(diff)+'</button>':'';
    html+='<section class="pricing"><div class="metrics"><button data-do="deals" '+(!subset.length?'disabled':'')+'><small>'+state.period+'개월 '+kind()+' 거래</small><strong>'+num(subset.length)+'건 '+icon('next',15)+'</strong></button><div><small>'+state.period+'개월 '+(state.size==null?'전체 면적':state.size+'㎡대')+' 중앙값</small><strong>'+(priceRows.length?money(median(priceRows)):'—')+'</strong></div></div>';
    html+='</section>';
    const periods=[[3,'3개월'],[6,'6개월'],[12,'1년']];if(!state.type)periods.push([36,'3년']);
    html+='<section class="history"><div class="row"><h2>가격과 거래량</h2>'+seg(periods,state.period,'period')+'</div><div class="legend"><b></b>월별 중앙값<i></i>거래량<span>'+ym(months[0])+' – '+ym(months.at(-1))+'</span></div>';
    html+=subset.length?plot(trend,{format:v=>short(Math.round(v)),volumes:counts,dates:months.map(ym),unit:v=>money(v)+'원'}):'<p class="blank">이 기간에 거래가 없습니다.</p>';
    if(subset.length)html+='<div class="range"><span>최저 <b>'+money(Math.min(...priceRows))+'원</b></span><span>최고 <b>'+money(Math.max(...priceRows))+'원</b></span></div>';
    html+='</section>';
    html+='<details class="dealCheck"><summary>직전 거래·비슷한 층 비교</summary>'+compare+fairChange(last,prior,rs)+'</details>';
  }
  if(subset.length){
    html+='<section class="deals"><div class="row"><h2>실거래 내역 <small>'+num(subset.length)+'건</small></h2><span class="asof">계약일 기준</span></div><div class="dealFilter">'+(sizes.length>3?selectSize.replace('id="size"','id="tableSize"'):seg([['','전체'],...sizes],state.size??'','size'))+'</div><table><thead><tr><th>계약일</th><th>평형 / 전용</th><th>층</th><th>'+kind()+'가</th></tr></thead><tbody>';
    html+=subset.slice(0,state.limit).map(r=>'<tr><td>'+ymd(r[0]).slice(2)+(freshTrade(r[0])?'<button class="fresh" data-do="freshNote">'+monthMark(r[0])+'</button>':'')+(r[4]?'<small>'+(state.type?['','신규','갱신'][r[4]]:'직거래')+'</small>':'')+'</td><td><b>'+unitInfo(a,r[1]).label+'</b><small class="dealNet">'+r[1]+'㎡</small></td><td>'+r[3]+'</td><td>'+money(r[2])+'</td></tr>').join('');
    html+='</tbody></table>'+(subset.length>state.limit?'<button class="more" data-do="more">거래 더 보기 '+icon('down',16)+'</button>':'')+'</section>';
  }
  if(!subset.length)html+='<section class="deals"><h2>실거래 내역</h2><p>이 기간에 '+kind()+' 거래가 없습니다.</p></section>';
  html+='<section class="aroundApt"><h2>단지와 주변</h2>'+facts+evidenceLink(a,true)+'</section>'+feedLine(a);
  if(rec)html+='<button class="indexjump" data-jump="'+idx+'">'+icon('chart')+'<span>'+esc(rec[1])+' '+kind()+'지수 · 4주</span>'+rate(change)+icon('next',16)+'</button>';
  html+='<footer>국토교통부 실거래 공개자료 · '+ym(months.at(-1))+' 계약분까지<br>최근 신고분은 추가·해제될 수 있습니다. 중앙값은 수록 거래의 중간 가격으로, 매물 호가나 감정가와 다릅니다. <button data-do="info">집계 기준</button> · <a target="_blank" rel="noopener" href="https://rt.molit.go.kr/pt/gis/gis.do">국토부에서 대조하기 ↗</a></footer>';
  $('#detail').innerHTML=html;
  setHash();
}

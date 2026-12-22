'use strict';
// Public map permalink state for the open apartment list. Never fetch listings
// or contact the provider in the background. The provider controls the viewport.
const listingLayer='NobwRAlgJmBcYEMBOAXCBjANgUwPqYgGcUwAaMQ7ZdACwAVkEBbQucFATwAds4wBhAIJ0AygFUAMgFEwAX1kBdIA';
function listingUrl(pos,zoom,type,{budget=0,cap=0,area:group=0,size=null}={}){
  if(!validPos(pos))return '';
  const center=pos[1].toFixed(5)+'-'+pos[0].toFixed(5);
  const params=new URLSearchParams({center,zoom:Math.min(17,Math.max(14,Math.round(zoom))),tradeTypes:type?'B1':'A1',realEstateTypes:'A01-A04',layer:listingLayer});
  // Local prices are in 10,000 won. The lower bound on the local filter is exclusive.
  const limits=[0,30000,60000,100000,200000,Infinity];
  if(cap>0||budget>0&&budget<limits.length){
    const low=cap>0||budget===1?0:limits[budget-1]+1;
    const high=cap>0?cap:limits[budget];
    params.set(type?'warrantyPrice':'dealPrice',Math.round(low*10000)+'-'+Math.round(high*10000))
  }
  const space=size>0?size+'-'+(+size+1):['','0-60','60-85','85-115','115-Infinity'][group];
  if(space){params.set('exclusiveSpaceMode','true');params.set('space',space)}
  return 'https://fin.land.naver.com/map/redirect?'+params
}
function externalOffer(href,label,tip){
  return '<a href="'+esc(href)+'" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer" aria-label="'+esc(tip)+' (새 탭)" title="'+esc(tip)+'">'+label+icon('ext',15)+'</a>'
}
function nearbyOffers(scope){
  const local=scope==='scope',detail=scope==='detail',overlay=scope==='overlay';
  const type=local?reach.type:state.type;
  const pos=local?reach.p.pos:detail?here():framePos();
  if(!validPos(pos))return '';
  const rough=detail&&chosen[9]!==1&&!chosen.manual;
  const zoom=local?(reach.rad<=500?16:reach.rad<=1000?15:14):detail?(rough?14:17):map.getZoom();
  const filters=local?{size:reach.band,cap:reach.cap}:state;
  const place=local?'기준점 주변':detail?(rough?'행정구역 중심 주변':'단지 주변'):'지도 중심 주변';
  const link=t=>{
    const trade=t?'전세':'매매';
    return externalOffer(listingUrl(pos,zoom,t,filters),detail?'주변 '+trade:'네이버 '+trade+' 매물','네이버 부동산에서 '+place+' '+trade+' 매물 보기')
  };
  if(overlay)return '<div class="mapOffers">'+link(type)+'</div>';
  const action=detail?'<button data-do="noteOffer">＋ 매물 저장</button>':'<button data-do="offers">'+icon('star',15)+'저장 매물'+(offers.length?' '+offers.length:'')+'</button>';
  const links=detail?'<span>네이버 매물</span>'+link(0)+link(1):link(type);
  const note=rough?'단지 좌표가 없어 행정구역 중심을 엽니다.':local?'네이버 지도 범위는 지정한 반경과 다릅니다.':state.age?'준공 조건은 네이버에서 다시 선택해 주세요.':'';
  return '<div class="offerStrip">'+links+action+'</div>'+(note?'<p class="offerNote">'+note+'</p>':'')
}

// Only keep URLs from known listing providers. Saved links and asking prices
// are private browser notes, never included in shared URLs or the search index.
function offerSource(input){
  try{
    const url=new URL(input.trim());
    if(url.protocol!=='https:'||url.username||url.password||url.port||url.href.length>2048)return '';
    if(['fin.land.naver.com','new.land.naver.com','land.naver.com','m.land.naver.com','naver.me','hogangnono.com','www.hogangnono.com'].includes(url.hostname))return url.href
  }catch{}
  return ''
}
function offerStats(a,b,t){
  if(!a)return;
  const stat=getRow(a.id,b,t)?.[7]||a.card?.rank?.find(r=>r[0]===t&&r[1]===b)?.[3];
  if(stat)return stat;
  if(a!==chosen||!records)return byBand?[0,0]:undefined;
  const from=+meta.months.at(-6)*100,end=+meta.months.at(-1)*100+31;
  const prices=records[t].filter(r=>area(r[1])===b&&r[0]>=from&&r[0]<=end).map(r=>r[2]);
  return [prices.length,prices.length?median(prices):0]
}
function noteOffer(){
  if(!records||browse.active||reach.active)return;
  const bands=[...new Set(records.flat().map(r=>area(r[1])))].sort((a,b)=>a-b);
  if(!bands.length)return toast('전용면적을 확인할 수 없는 단지입니다.');
  const selected=state.size??area((records[state.type][0]||records[1-state.type][0])[1]);
  pop('매물 저장','<form id="offerForm" class="toolForm"><h3>'+esc(chosen[3])+'</h3><div class="offerFields">'+
    choose('offerType','거래 방식',[[0,'매매'],[1,'전세']],state.type)+choose('offerBand','전용면적',bands.map(b=>[b,bandName(b)]),selected)+'</div>'+
    '<label class="offerField">호가 또는 전세보증금 (만원)<input required type="number" inputmode="numeric" id="offerPrice" min="1" max="100000000" placeholder="예) 65000"></label>'+
    '<div id="askDelta" aria-live="polite"></div>'+
    '<label class="offerField">원문 링크 (선택)<input type="url" id="offerUrl" maxlength="2048" placeholder="네이버 부동산 또는 호갱노노 공유 링크"></label>'+
    '<label class="offerField">메모 (선택)<input id="offerMemo" maxlength="80" placeholder="예) 102동 고층 · 남향"></label>'+
    '<p class="hint">이 브라우저에만 저장됩니다. 매물 상태와 금액은 원문을 확인하세요.</p>'+
    '<div class="offerFields"><button type="button" data-do="offers">저장 매물 '+offers.length+'</button><button type="submit" class="primary">저장하기</button></div></form>');
  $('#offerForm').onsubmit=saveOffer;offerDiff()
}
function offerDiff(){
  const el=$('#askDelta');if(!el)return;
  const v=offerStats(chosen,+$('#offerBand').value,+$('#offerType').value),price=+$('#offerPrice').value;
  $('#offerUrl').setCustomValidity('');
  el.innerHTML=(price>0?labRow('입력 금액',money(price)):'')+(v?.[0]>=3?
    labRow('6개월 중앙값 · '+v[0]+'건',money(v[1]))+(price>0?labRow('호가 차이',rate((price/v[1]-1)*100)):''):
    '<p class="hint">6개월 거래가 3건 미만이라 가격 비교는 생략합니다.</p>')
}
function saveOffer(e){
  e.preventDefault();
  const field=$('#offerUrl'),url=offerSource(field.value);
  if(field.value.trim()&&!url){field.setCustomValidity('네이버 부동산, naver.me 또는 호갱노노의 https 링크를 입력하세요.');field.reportValidity();return}
  const b=+$('#offerBand').value,t=+$('#offerType').value,price=+$('#offerPrice').value;
  const o={key:chosen[2],name:chosen[3],b,t,price,url,memo:$('#offerMemo').value.trim(),date:new Date().toLocaleDateString('ko-KR')};
  const v=offerStats(chosen,b,t);
  if(v)o.base=[v[0],v[1],asOf()];
  offers.unshift(o);syncOffers()
}
function syncOffers(){
  if(!saveLocal('offers',offers))toast('브라우저 저장 실패 · 이 탭에만 반영됩니다.');
  if(reach.active)renderScope();
  else if(browse.active)drawMarkers();
  showOffers()
}
function refreshOffers(){
  for(const o of offers){
    const v=offerStats(byKey.get(o.key),o.b,o.t===1?1:0);
    if(v)o.base=[v[0],v[1],asOf()]
  }
  syncOffers()
}
function showOffers(){
  const rows=offers.map((o,index)=>{
    const a=byKey.get(o.key),t=o.t===1?1:0;
    const now=offerStats(a,o.b,t),v=now||o.base;
    const diff=v?.[0]>=3&&v[1]>0?100*(o.price/v[1]-1):null;
    return {o,index,a,t,v,diff,date:now?asOf():o.base?.[2]}
  }).sort((x,y)=>(x.diff??Infinity)-(y.diff??Infinity));
  const items=rows.map(({o,index,a,t,v,diff,date})=>{
    const source=offerSource(o.url||'');
    const compare=diff==null?'<small>'+(v?'비교할 거래 부족':'비교 자료 없음')+'</small>':rate(diff);
    return '<article class="offerCard"><div class="row"><b>'+esc(a?.[3]||o.name||o.key)+'</b><button data-remove="'+index+'" aria-label="저장 매물 삭제">삭제</button></div>'+
      '<div class="row"><strong>'+(t?'전세':'매매')+' · '+esc(bandName(o.b))+' · '+money(+o.price)+'</strong>'+compare+'</div>'+
      (diff!=null?'<small>'+esc(date)+'까지 6개월 중앙값 '+money(+v[1])+' · '+num(+v[0])+'건</small>':'')+
      (o.memo?'<p>'+esc(o.memo)+'</p>':'')+'<div class="offerLinks"><small>'+esc(o.date)+' 저장</small>'+
      (a?'<button data-offer-apt="'+index+'">단지 보기</button>':'')+(source?externalOffer(source,'원문','저장한 매물 원문 열기'):'')+'</div></article>'
  }).join('');
  const canAdd=state.tab==='map'&&!browse.active&&!reach.active&&records;
  const refresh=!byBand&&rows.some(r=>r.a&&r.date!==asOf());
  pop('저장 매물 '+offers.length,'<div class="toolForm"><p class="hint">직접 입력한 호가입니다. 매물 상태는 원문에서 확인하세요. 이 브라우저에만 저장됩니다.</p>'+
    (canAdd?'<button class="primary" data-do="noteOffer">＋ '+esc(chosen[3])+' 매물 저장</button>':'')+
    (refresh?'<button class="more" data-do="refreshOffers">최근 실거래로 비교 갱신</button>':'')+
    (items?'<h3>6개월 실거래 대비 낮은 순</h3><p class="hint">같은 단지·거래 방식·전용면적대의 계약이 3건 이상이면 중앙값과 비교합니다.</p>'+items:'<p class="blank">아파트를 선택하고 ‘매물 저장’을 눌러<br>호가와 원문 링크를 추가하세요.</p>')+
    jumpBtn('낮은 실거래 찾기','lowSales')+'</div>')
}

'use strict';

// The catalog already contains the legal district and lot. No geocoder on hover.
const tipProvinces={
  서울:'서울특별시',부산:'부산광역시',인천:'인천광역시',대구:'대구광역시',대전:'대전광역시',울산:'울산광역시',광주:'광주광역시',
  경기:'경기도',강원:'강원특별자치도',충북:'충청북도',충남:'충청남도',경북:'경상북도',경남:'경상남도',
  전북:'전북특별자치도',전남:'전라남도',전남광주:'전남광주통합특별시',제주:'제주특별자치도'
};
const aptHover=matchMedia('(any-hover: hover)');
function tipAddress(a){
  const [province,district]=meta.places[a[0]];
  const prefix=province==='세종'?'세종특별자치시':[tipProvinces[province]||province,district].filter(Boolean).join(' ');
  return [prefix,a[4],a[5]].filter(Boolean).join(' ');
}
function tradeTip(r){
  const basis=state.size==null?'전체':bandName(state.size);
  return {type:state.type,band:area(r[1]),label:kind(),price:r[2],unit:'전용 '+r[1]+'㎡',
    note:ymd(r[0])+' 계약'+(freshTrade(r[0])?' ('+monthMark(r[0])+')':'')+' · 1년 '+basis+' '+num(r[3])+'건'};
}
function scopeTip(h){
  const period=[3,6,12][reach.period-6]+'개월',last=reach.basis==='last';
  if(h.b==null)return {type:reach.type,label:reachKind(),unit:distanceLabel(h.d),note:period+' 내 거래 미확인'};
  const count=period+' '+num(h.count)+'건';
  return {type:reach.type,band:h.b,label:reachKind(),price:last?h.last:h.mid,unit:bandName(h.b),
    note:(last?ymd(h.day)+' 계약'+(freshTrade(h.day)?' ('+monthMark(h.day)+')':'')+' · '+count:period+' 중앙값 · '+num(h.count)+'건')+' · '+distanceLabel(h.d)};
}
function aptTipMarkup(a,address,deal){
  const price=deal.price==null?'':money(deal.price)+'원';
  return '<div class="aptHeading"><strong>'+esc(a[3])+'</strong>'+
    (a[6]?'<span>'+esc(a[6])+'년 준공</span>':'')+'</div>'+
    '<div class="aptAddress">'+esc(address)+'</div>'+
    '<div class="aptFacts'+(deal.type?' lease':'')+'"><div><div class="aptAmount"><span>'+esc(deal.label)+'</span>'+
    '<b>'+esc(price)+'</b></div><div class="aptUnit">'+esc(deal.unit+(deal.band!=null&&deal.band>=0&&unitInfo(a,deal.band,true).label?' · '+unitInfo(a,deal.band,true).label:''))+'</div></div>'+
    (deal.band!=null?'<div class="aptTrend"></div>':'')+'</div>'+
    '<div class="aptNote">'+esc(deal.note)+'</div>';
}

// Reuse the detail view's cached district file. Only request it after a deliberate hover.
async function fillAptTrend(marker,host,a,{type,band}){
  if(!host.isConnected||!marker.isTooltipOpen())return;
  try{
    const data=await requestArea(a[0]);
    if(!host.isConnected||!marker.isTooltipOpen())return;
    const rows=[...newRows(a,type),...data[a[1]][type]];
    const values=rows.filter(r=>area(r[1])===band).slice(0,12).reverse().map(r=>r[2]);
    if(values.length<3)return;
    const min=Math.min(...values),max=Math.max(...values);
    const xy=values.map((v,i)=>[2+i*78/(values.length-1),max===min?14:24-20*(v-min)/(max-min)]);
    const line=xy.map(([x,y])=>x.toFixed(1)+','+y.toFixed(1)).join(' ');
    host.innerHTML='<svg viewBox="0 0 84 28" aria-hidden="true"><polygon points="2,28 '+line+' 80,28" fill="currentColor" opacity=".12"/>'+
      '<polyline points="'+line+'" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>'+
      '<circle cx="80" cy="'+xy.at(-1)[1]+'" r="2.7" fill="currentColor"/></svg>'+
      '<span>'+band+'㎡대 최근 '+values.length+'건</span>';
  }catch{/* Address and price stay usable when the optional trend is unavailable. */}
}

function placeAptTip(tip,above,below){
  const el=tip.getElement(),size=map.getSize(),pt=map.latLngToContainerPoint(tip.getLatLng());
  el.style.maxWidth=Math.max(1,size.x-16)+'px';
  const width=el.offsetWidth,height=el.offsetHeight;
  const left=Math.max(8,Math.min(pt.x-width/2,size.x-width-8)),dx=left+width/2-pt.x;
  const origin=map.getContainer().getBoundingClientRect();
  const controls=$$('#filters,#commerce,#pinbar,#mapTools,#mode,#mapnote').map(n=>n.getBoundingClientRect());
  const covered=y=>controls.some(b=>b.width&&b.height&&left+origin.left<b.right&&left+width+origin.left>b.left&&
    y+origin.top<b.bottom&&y+height+origin.top>b.top);
  const top=pt.y-above-11-height,bottom=pt.y+below+11;
  const flip=(top<8||covered(top))&&bottom+height<=size.y-8;
  const y=Math.max(8,Math.min(size.y-height-8,flip?bottom:top));
  tip.options.direction=flip?'bottom':'top';
  tip.options.offset=L.point(dx,y-pt.y+(flip?0:height));
  el.style.setProperty('--pointer-x',Math.max(16,Math.min(width-16,pt.x-left))+'px');
  tip.update();
}
function bindAptTip(marker,a,deal,above,below=0){
  const address=tipAddress(a),el=marker.getElement();
  if(el){
    const label=[a[3],address,deal.label,deal.price==null?'':money(deal.price)+'원',deal.unit,deal.note].filter(Boolean);
    el.setAttribute('aria-label',label.join(' · '));
  }
  if(firstView||!aptHover.matches)return;
  let timer;
  marker.bindTooltip(()=>aptTipMarkup(a,address,deal),{className:'aptTip',direction:'top',opacity:1});
  marker.on('tooltipopen',({tooltip})=>{
    placeAptTip(tooltip,above,below);
    const host=tooltip.getElement().querySelector('.aptTrend');
    if(host)timer=setTimeout(()=>fillAptTrend(marker,host,a,deal),loads.get(a[0])?.done?0:300);
  }).on('tooltipclose',()=>clearTimeout(timer));
}

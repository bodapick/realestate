'use strict';
// The viewport and the optional radius report are independent. Opening an apartment
// keeps the previous list's zoom, filters and scroll position for the return trip.
const browse={active:false,order:'date',limit:40,rows:[],regions:[],pins:new Map(),band:null};
const sorts={date:'최근 계약순',low:'낮은 가격',high:'높은 가격',count:'거래 많은 순'};
const mapFrame=()=>({center:map.getCenter(),zoom:map.getZoom()});
const framePos=()=>{const p=map.getCenter();return [p.lat,p.lng]};
function syncPanels(){
  const list=browse.active&&!reach.active;
  $('#workspace').classList.toggle('browsing',list);
  $('#browse').hidden=!list;
  $('#detail').hidden=list||reach.active;
  $('#layoutName').textContent=list?'목록 크게':'상세 크게';
  if(map.getZoom()&&state.tab==='map')map.invalidateSize({animate:false,pan:false});
  const centerButton=$('#mapTools [data-do=center]');
  const tip=reach.active?'기준점으로 돌아가기':list?'처음 지도 위치로':'선택한 단지로 돌아가기';
  centerButton.title=tip;centerButton.setAttribute('aria-label',tip)
}
function startBrowse(q){
  const [y,x,z]=(q.get('map')||'').split(',').map(Number);
  const pos=validPos([y,x])?[y,x]:here();
  browse.active=true;
  if(Object.hasOwn(sorts,q.get('sort')))browse.order=q.get('sort');
  for(const [k,max] of [['budget',5],['area',4],['age',4]]){
    const v=Number(q.get(k));
    if(Number.isInteger(v)&&v>=0&&v<=max)state[k]=v
  }
  if(!Number.isInteger(state.size)||state.size<=0||state.size>500)state.size=null;
  if(state.size!=null){browse.band=state.size;state.area=0;requestBand(state.size)}
  syncPanels();drawFilters();
  map.setView(pos,Number.isInteger(z)&&z>=7&&z<=18?z:narrowScreen.matches?13:15,{animate:false});
  drawMarkers()
}
function browseHash(){
  if(state.tab==='match')return;
  if(!map.getZoom()||reach.active||reach.pick||layerMode||!explorerReady)return;
  const q=new URLSearchParams({map:[...framePos().map(n=>n.toFixed(5)),map.getZoom()].join(','),type:state.type?'rent':'sale'});
  for(const k of ['budget','area','age'])if(state[k])q.set(k,state[k]);
  if(state.size!=null)q.set('band',state.size);
  if(browse.order!=='date')q.set('sort',browse.order);
  if(['rank','market','future','value'].includes(state.tab))q.set(state.tab,state.tab==='value'?lab.sort:'1');
  try{history.replaceState(null,'','#'+q)}catch{}
}
function exitBrowse(keep){
  if(browse.active){
    if(keep&&!reach.active)browse.back={...mapFrame(),scroll:$('#browse').scrollTop,limit:browse.limit};
    else browse.back=null
  }
  if(!keep){browse.band=null;browse.back=null}
  browse.active=false;browse.pins.clear();syncPanels()
}
function showBrowse(frame=null){
  ++version;records=null;
  shops.active=false;layerMode='';pauseScope();map.closePopup();
  reach.p=reach.b=null;reach.shape=[];reach.tab='homes';trip.version++;
  browse.active=true;browse.back=null;browse.key='';browse.limit=frame?.limit||40;
  state.panel='actual';state.metric='price';state.size=browse.band;
  if(state.size!=null)requestBand(state.size);
  $('#query').value='';$('#query').blur();$('#clear').hidden=true;
  $('#detail').replaceChildren();syncPanels();
  if(state.tab!=='map')setTab('map');
  else{hideResults();closePop();drawFilters()}
  revealMap(true);
  if(frame)map.setView(frame.center,frame.zoom,{animate:false});
  drawMarkers();$('#browse').scrollTop=frame?.scroll||0
}
function browseFilters(){
  const sel=$('#filters [data-filter=area]'),label=sel.parentElement;
  const sizes=[59,84,74,49,39,75,99,101,114,119,129,134];
  if(state.size!=null&&!sizes.includes(state.size))sizes.push(state.size);
  sel.insertAdjacentHTML('beforeend','<optgroup label="전용면적대">'+sizes.map(n=>'<option value="b'+n+'">'+bandName(n)+'</option>').join('')+'</optgroup>');
  if(state.size!=null){
    sel.value='b'+state.size;label.classList.add('filteron');label.title=bandName(state.size);
    const span=label.querySelector('span');span.textContent=span.dataset.short=label.title
  }
  $('#filters .reset').disabled=!state.size&&!state.area&&!state.age&&!state.budget;
}
function showRegions(groups,z){
  browse.pins.clear();browse.regions=groups;browse.rows=[];
  const body=groups.map((g,i)=>'<button class="townRow" data-town="'+i+'"><b>'+esc(z<=9?g.n:g.s+' '+g.n)+'</b><strong>'+num(g.count)+'건</strong>'+icon('next',16)+'</button>').join('');
  $('#browse').innerHTML='<div class="viewHead"><h1>지역별 '+kind()+' 거래량</h1><p>최근 1년 · 지역을 누르면 지도를 확대합니다.</p></div>'+body+'<button class="more" data-do="zoomArea">이 위치에서 아파트 보기 '+icon('next')+'</button>';
  $('#browse').scrollTop=0;browse.key='';browseHash()
}
function regionResult(q,match){
  browse.zones=[];
  if(!q||q.length<2||reach.pick)return '';
  const seen=new Set();
  for(const a of match){
    const [s,r]=meta.places[a[0]],district=r.split(' ').at(-1);
    const town=[a[4],district+a[4],r+a[4],s+r+a[4]].some(x=>clean(x)===q);
    if(!town&&![district,r,s+r].some(x=>clean(x)===q))continue;
    const key=a[0]+(town?a[4]:'');if(seen.has(key))continue;
    seen.add(key);
    const cells=byDistrict.get(a[0]).filter(v=>(!town||v[4]===a[4])&&(v[9]===1||v.manual));
    if(!cells.length)continue;
    browse.zones.push({name:region(a)+(town?' '+a[4]:''),cells,town});
    if(browse.zones.length>=4)break
  }
  return browse.zones.map(({name},i)=>'<button class="item zoneResult" data-zone="'+i+'">'+icon('map')+'<b>'+esc(name)+'</b><small>지도에서 보기</small>'+icon('next',15)+'</button>').join('')
}
function visitZone(i){
  browse.place=null;
  const {cells,town}=browse.zones[i],axis=n=>median(cells.map(v=>v[n]));
  state.area=state.age=state.budget=0;browse.band=null;
  showBrowse({center:[axis(7),axis(8)],zoom:town?(narrowScreen.matches?13:14):12})
}
function visitPlace(a){
  browse.place=a;
  showBrowse({center:a.pos,zoom:narrowScreen.matches?14:15})
}
function focusedPlace(){
  return browse.place&&gap(browse.place.pos,framePos())<20?browse.place:null
}
function placeRadius(){
  const p=browse.place;if(!p)return;
  reach.tab='homes';reach.b=null;setPoint(p.pos,p.n)
}
function drawBrowse(bounds,size,zoom,checkPreview=false){
  const south=bounds.getSouth(),north=bounds.getNorth(),west=bounds.getWest(),east=bounds.getEast();
  const list=[];
  let nearest,dist=Infinity;
  const [y,x]=framePos();
  for(const a of all){
    if((a[9]!==1&&!a.manual)||a[7]<south||a[7]>north||a[8]<west||a[8]>east)continue;
    const d=(a[7]-y)**2+.64*(a[8]-x)**2;
    if(d<dist){nearest=a;dist=d}
    const r=pinSummary(a);
    if(r&&filtered(a,r))list.push({a,r,d})
  }
  const sort=browse.order;
  list.sort((a,b)=>(sort==='low'?a.r[2]-b.r[2]:sort==='high'?b.r[2]-a.r[2]:sort==='count'?b.r[3]-a.r[3]:0)||b.r[0]-a.r[0]||b.r[3]-a.r[3]||a.d-b.d);
  const key=[zoom,y.toFixed(5),x.toFixed(5),state.type,state.size,state.budget,state.area,state.age,sort,list.length].join('/');
  const changed=browse.key!==key;
  // Keep the real marker elements under a finger when the national snapshot
  // arrives. Any difference in view, identity, location or trade repaints.
  const samePins=checkPreview&&!changed&&browse.rows.length===list.length&&list.every(({a,r},i)=>{
    const old=browse.rows[i];
    return a.id===old.a.id&&a[2]===old.a[2]&&a[7]===old.a[7]&&a[8]===old.a[8]&&
      r.length===old.r.length&&r.every((v,j)=>v===old.r[j])
  });
  if(changed&&browse.key)browse.limit=40;
  browse.key=key;browse.rows=list;browse.nearest=nearest;
  if(!firstView)renderBrowse(changed);
  if(!samePins){
    if(checkPreview)marks.clearLayers();
    browse.pins.clear();
    if(!layerMode)paintPrices(list,size,zoom)
  }
  // Read map bounds before replacing the list to avoid two forced layouts.
  if(firstView)renderBrowse(changed);
  const last=meta.feed?.months.at(-1);
  $('#mapnote').textContent=kind()+' 최근가 · 1년 거래량 · '+(last?ym(last)+' 집계 중':asOf()+'까지');
  browseHash()
}
function contractTag(day){
  if(day>+meta.months.at(-1)*100+31)return monthMark(day);
  if(day<+meta.months.at(-6)*100)return '6개월 경과';
  return ''
}
function renderBrowse(reset=false){
  const box=$('#browse'),a=browse.nearest,list=browse.rows;
  const heading=a?esc(meta.places[a[0]][1].split(' ').at(-1))+' 순위':'전국 순위';
  const filters=state.budget||state.age||state.area||state.size;
  const waiting=state.size!=null&&!bandReady(state.size);
  const note=state.area?'최근 거래의 면적으로 분류':state.size!=null?bandName(state.size):'전용 전체';
  const header='<div class="viewHead"><div class="row"><h1>지도 안 아파트 <span aria-live="polite">'+(waiting?'':num(list.length))+'</span></h1><button data-do="areaRank">'+heading+icon('next',15)+'</button></div>'+
    '<div class="sortMap">'+Object.entries(sorts).map(([k,l])=>'<button data-sort-map="'+k+'" aria-pressed="'+(browse.order===k)+'">'+l+'</button>').join('')+'</div></div>';
  const line='<div class="viewLegend">'+mapBasis()+'<span>'+kind()+' · '+note+' · 1년 거래량</span></div>'+
    (browse.movement?'<p class="shiftHint">'+(shiftBusy[state.type]?'등락률 계산 중…':'최근 거래 면적대의 6개월 중앙값을 직전 6개월과 비교 · 각 3건 이상')+'</p>':'');
  const limit=firstView?8:browse.limit;
  const rows=list.slice(0,limit).map(({a,r},i)=>{
    const tag=contractTag(r[0]),diff=pinChange(a,r),unit=unitInfo(a,r[1]).label;
    return '<button class="homeRow" data-view-apt="'+a.id+'"><span class="posNo">'+(i+1)+'</span>'+
      '<span class="rowInfo"><b>'+esc(a[3])+'</b><small>'+esc(a[4])+' · '+(unit?unit+' / ':'')+r[1]+'㎡</small></span>'+
      '<span class="rowPrice"><strong>'+(diff?'<i class="shiftText '+(diff[0]==='+'?'up':'dn')+'">'+diff+'</i> ':'')+money(r[2])+'</strong><small>'+(tag?'<em>'+tag+'</em> ':'')+ymd(r[0]).slice(2)+' · '+num(r[3])+'건</small></span></button>'
  }).join('');
  const empty='<div class="viewEmpty">'+icon('map',28)+'<b>이 화면에 '+kind()+' 거래가 없어요</b><p>'+(filters?'조건을 풀거나 지도를 이동해 보세요.':'지도를 이동하거나 축소해 보세요.')+'</p><button data-do="'+(filters?'reset':'minus')+'">'+(filters?'조건 초기화':'지도 축소')+'</button></div>';
  const more=firstView&&list.length>limit?'<p role="status" class="blank">나머지 단지 준비 중…</p>':list.length>limit?'<button class="more" data-do="moreHomes">단지 더 보기 '+icon('down',16)+'</button>':'';
  const info='<footer>국토교통부 실거래 · 단지 위치 추정 포함<br>표시 가격은 신고된 계약 금액입니다. <button data-do="info">자료 기준</button></footer>';
  const previous=reset?0:box.scrollTop;
  box.innerHTML=header+nearbyOffers('browse')+(waiting?(failedFiles.has('stats')?'<button class="more" data-do="reloadBand">면적 자료 다시 받기</button>':'<p role="status" class="blank">면적별 거래를 불러오는 중…</p>'):list.length?line+rows+more+info:empty);
  if(!firstView)box.scrollTop=previous
}
function paintPrices(list,size,zoom){
  // Prioritize the rows at the top. Keep controls and attribution clear.
  const used=[],small=narrowScreen.matches;
  const width=small?78:87,height=(small?47:51)+(browse.movement?14:0);
  const origin=$('#map').getBoundingClientRect();
  const reserved=$$('#filters,#commerce,#mapTools,#mode,#mapnote').map(el=>el.getBoundingClientRect()).filter(r=>r.width&&r.height);
  const focus=browse.place;
  if(focus&&map.getBounds().contains(focus.pos)){
    const anchor=L.divIcon({className:'placePin',iconSize:[116,36],iconAnchor:[58,42],
      html:'<button data-do="placeRadius" title="이 위치에서 반경 검색">'+icon('pin',15)+'<b>'+esc(focus.n)+'</b></button>'});
    L.marker(focus.pos,{icon:anchor,keyboard:false,zIndexOffset:3000}).addTo(marks);
    const pt=map.latLngToContainerPoint(focus.pos);
    used.push(pt.add([-25,0]),pt.add([25,0]))
  }
  for(const {a,r} of list){
    const pos=[a[7],a[8]],pt=map.latLngToContainerPoint(pos),{x,y}=pt;
    if(x<width/2||x>size.x-width/2||y<height||y>size.y-12)continue;
    if(reserved.some(b=>origin.left+x+width/2>b.left-3&&origin.left+x-width/2<b.right+3&&origin.top+y>b.top-3&&origin.top+y-height<b.bottom+3))continue;
    if(used.some(v=>Math.abs(v.x-x)<width+5&&Math.abs(v.y-y)<height+5))continue;
    used.push(pt);
    const label=unitInfo(a,r[1]).label,diff=pinChange(a,r);
    const html='<b>'+short(r[2])+'</b><small>'+(r[3]?(label||area(r[1])+'㎡')+' · '+num(r[3])+'건':ymd(r[0]).slice(2,7)+' 계약')+'</small>'+
      (browse.movement?'<small class="movePct">'+(diff||'비교 부족')+'</small>':'');
    const pin=L.divIcon({className:'priceTag'+(diff?(diff[0]==='+'?' rising':diff[0]==='-'?' falling':''):'')+(!r[3]?' inactivePrice':''),iconSize:[width,height-7],iconAnchor:[width/2,height],html});
    const marker=L.marker(pos,{icon:pin,riseOnHover:true}).on('click',()=>openFromMap(a)).addTo(marks);
    const el=marker.getElement();
    if(!el)continue;
    el.dataset.priceId=a.id;
    bindAptTip(marker,a,tradeTip(r),height);
    browse.pins.set(a.id,el)
  }
  // Canvas points preserve access to less active complexes without thousands of DOM nodes.
  if(zoom>=15)for(const {a,r} of list){
    if(browse.pins.has(a.id))continue;
    const pt=map.latLngToContainerPoint([a[7],a[8]]);
    if(used.some(v=>Math.abs(v.x-pt.x)<width/2+5&&pt.y>v.y-height-6&&pt.y<v.y+5))continue;
    const point=L.circleMarker([a[7],a[8]],{radius:3.5,weight:1.5,color:'#fff',fillColor:state.type?'#008576':'#524bd8',fillOpacity:.75,bubblingMouseEvents:false})
      .on('click',()=>openFromMap(a)).addTo(marks);
    bindAptTip(point,a,tradeTip(r),5,5)
  }
}
function openFromMap(a){
  if(firstView)return waitForCatalog(()=>openFromMap(all[a.id]));
  if(a&&browse.active)selectApt(all[a.id]||a,false,true,state.size)
}
function atMapCenter(tab){
  const place=focusedPlace(),pos=place?.pos||framePos();
  if(!validPos(pos))return toast('국내 위치로 지도를 옮겨 주세요.');
  reach.p=point(pos,place?.n||'지도 중심');reach.b=null;reach.category=-1;reach.keyword='';reach.shape=[];trip.back=null;
  switchScope(tab)
}
function openAreaRank(){
  const a=browse.nearest;
  if(!a){Object.assign(league,{code:'',province:'',dong:'',page:1,band:state.size??-1});return setTab('rank')}
  localBoard(false,a)
}
Object.assign(commands,{
  placeRadius,
  listBack:()=>showBrowse(browse.back),
  viewHomes:()=>showBrowse(),
  moreHomes:()=>{browse.limit+=40;renderBrowse()},
  areaRank:openAreaRank,
  zoomArea:()=>map.setZoom(13),
  reloadBand:()=>{failedFiles.delete('stats');requestBand(state.size);drawMarkers()},
  viewServices:()=>atMapCenter('services'),
  viewTravel:()=>atMapCenter('travel')
});
document.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;
  const d=b.dataset;
  if(d.viewApt!=null)openFromMap(all[+d.viewApt]);
  if(d.town!=null)map.setView(browse.regions[+d.town].ll,map.getZoom()<=9?11:13);
  if(d.zone!=null)visitZone(+d.zone);
  if(d.sortMap){
    browse.order=d.sortMap;state.metric='price';drawFilters();drawMarkers()
  }
});
for(const event of ['pointerover','pointerout','focusin','focusout']){
  $('#workspace').addEventListener(event,e=>{
    const row=e.target.closest('[data-view-apt],[data-price-id]');
    if(firstView||!row||!browse.active||row.contains(e.relatedTarget))return;
    const id=+(row.dataset.viewApt??row.dataset.priceId);
    const link=row.dataset.viewApt!=null?browse.pins.get(id):$('#browse [data-view-apt="'+id+'"]');
    const over=event==='pointerover'||event==='focusin';
    link?.classList.toggle('paired',over);
    if(browse.hover){marks.removeLayer(browse.hover);browse.hover=null}
    if(over&&!link&&row.dataset.viewApt!=null&&!narrowScreen.matches){
      const a=all[id];
      browse.hover=L.marker([a[7],a[8]],{icon:L.divIcon({className:'focusDot',iconSize:[18,18]}),zIndexOffset:9000,interactive:false,keyboard:false}).addTo(marks)
    }
  })
}

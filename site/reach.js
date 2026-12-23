'use strict';
let atlas,linked={home:{rows:{}},bus:{rows:{}}},stopDB,placesIndex=[],placeHits=[],explorerReady=false;
const reach={type:0,active:false,pick:'',p:null,b:null,tab:'homes',rad:1000,band:-1,cap:0,min:0,basis:'mid',period:7,sort:'dist',category:-1,keyword:'',dedup:false,limit:32,shape:[],heat:false,epoch:0,store:new Map(),alerts:[],kind:'',order:'active',status:'전체',year:0};
const here=()=>[chosen[7],chosen[8]];
const gap=(p,q)=>L.CRS.Earth.distance(L.latLng(p[0],p[1]),L.latLng(q[0],q[1]));
const distanceLabel=m=>measure(Math.round(m));
const point=(pos,name)=>({pos:pos.slice(0,2),name,rows:null});
const button=(key,label,on=false)=>'<button type="button" '+({options:'aria-label="생활권 링크 공유"',save:'aria-label="기준점 저장"',reset:'aria-label="단지로 복귀"' }[key]||'')+' data-reach="'+key+'" class="'+(on?'rOn':'')+'">'+label+'</button>';
const reachKind=()=>reach.type?'전세':'매매';
function scopeBack(){return reach.p&&!reach.active?'<div class="rReturn">'+button('resume',icon('back',15)+' '+esc(reach.p.name)+' 생활권으로')+button('reset','닫기')+'</div>':''}
function syncExplorer(){
 if(!chosen)return;
 const directory=lookup||(atlas&&(!staged||contextDB)?atlas:null);
 if(!directory||staged&&placesIndex.length)return;
 for(const a of all){
   const road=clean(lookup?.roads[a.id]||atlas?.residential[a[2]]?.[2]||atlas?.detail[a[2]]?.[1]||'');
   if(road&&!indexName(a).includes(road))a.text+=' '+road
 }
 placesIndex=[];
 const add=(g,n,y,x,note='')=>{if(y&&x)placesIndex.push({g,n,pos:[y,x],note,key:clean(n),text:clean(n+' '+note)})};
 directory.stations.forEach(([n,y,x])=>add('철도역',n.endsWith('역')?n:n+'역',y,x));
 directory.schools.forEach(([n,k,y,x])=>add('학교',n,y,x));
 for(const [n,y,x,road] of Object.values(directory.primary))if(road)add('통학',n,y,x,road);
 for(const [kind,n,y,x,stage,addr] of lookup?.points||contextDB?.points||[])if(kind==='사업장'||kind==='택지')add(kind,n,y,x,addr);
 for(const r of directory.apply.rows)add('분양',r[1],r[3],r[4],r[2]);
 if(!$('#results').hidden)showResults();
 if(staged)return;
 if(reach.active&&reach.p?.rows&&!reach.p.regrouped){reach.p.regrouped=true;reach.p.radius=null;loadScope()}
 if(records)renderDetail();
 if(state.tab==='value')renderValue();
 if(reach.active)renderScope()
}
async function initAtlas(b){try{atlas=await unpack(b);syncExplorer();if(staged)refreshLab()}catch(e){console.error(e);atlasError()}}
function atlasError(){toast('생활권 자료를 열 수 없습니다. 새로고침해 주세요.')}
function supplyError(){
 reach.supplyFailed=true;
 if(reach.active&&reach.tab==='apply')renderScope()
}
async function initLinked(b){
 try{linked=await unpack(b)}catch{return supplyError()}
 if(!staged&&reach.active){renderScope();if(reach.tab==='apply'&&!reach.kw&&!reach.notice)fitNotices()}
}
let stopLoad;
function initStops(b){stopLoad=unpack(b).then(rows=>stopDB=rows)}
async function allBusStops(){
 if(!stopDB){
   await loadPack('stops');
   try{await stopLoad;if(!stopDB)throw Error('stops')}
   catch(e){packs.delete('stops');throw e}
   if(!$('#results').hidden)showResults()
 }
 return stopDB
}
function placeResults(val){
 if(!val)return '';
 const term=clean(val);
 if(!term)return '';
 const list=placesIndex.filter(a=>a.text.includes(term));
 if(reach.p?.rows)for(const r of reach.p.rows)if(clean(r.n+r.addr).includes(term))list.push({g:'핀 주변',n:r.n,note:r.addr,pos:r.pos,key:clean(r.n)});
 const searchable=stopDB||reach.localBus?.rows;
 if(searchable&&term.length>=2){let count=0;for(const [n,y,x] of searchable)if(clean(n).includes(term)){list.push({g:'정류장',n,note:'',pos:[y,x],key:clean(n)});if(++count>100)break}}
 const origin=reach.p?.pos||(browse.active?framePos():here()),score=a=>(a.key===term?5:a.key.startsWith(term)?2:0)+(a.g==='철도역'?.5:0);
 list.sort((a,b)=>score(b)-score(a)||gap(origin,a.pos)-gap(origin,b.pos));
 const seen=new Set();
 placeHits=list.filter(a=>{const k=a.n+':'+a.pos.map(v=>v.toFixed(3));if(seen.has(k))return false;seen.add(k);return true}).slice(0,8);
 return (placeHits.length?'<div class="listTitle">장소 주변 아파트 · 가까운 순</div>':'')+placeHits.map((a,i)=>'<button class="item rPlace" data-rplace="'+i+'"><em>'+a.g+'</em><span class="itemtext"><b>'+esc(a.n)+'</b><small>'+esc(a.note||distanceLabel(gap(origin,a.pos))+' 거리')+'</small></span>'+icon('next')+'</button>').join('')
}
function validPos(p){return Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&p[0]>=32&&p[0]<=39.5&&p[1]>=123&&p[1]<=132.5}
function initExplorer(q){
 explorerReady=true;restorePositions();syncExplorer();
 map.on('contextmenu',e=>{if(e.originalEvent)L.DomEvent.preventDefault(e.originalEvent);pinClick(e.latlng,true)});
 map.on('click',e=>{if(reach.pick)pinClick(e.latlng)});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&reach.pick)cancelPick()});
 const box=map.getContainer();
 let hold,origin;
 const clear=()=>{clearTimeout(hold);origin=null};
 box.addEventListener('pointerdown',e=>{
    clear();
    if(e.pointerType!=='touch'||!e.isPrimary||e.target.closest('.leaflet-interactive,.leaflet-control,.leaflet-marker-icon')||reach.pick)return;
    origin=[e.clientX,e.clientY];
    hold=setTimeout(()=>{if(origin){pinClick(map.mouseEventToLatLng(e),true);clear()}},650)
 });
 box.addEventListener('pointermove',e=>{if(origin&&Math.hypot(e.clientX-origin[0],e.clientY-origin[1])>9)clear()});
 for(const kind of ['pointerup','pointercancel'])box.addEventListener(kind,clear);
 const coords=q.get('pin')?.split(',').map(Number);
 if(validPos(coords)){
   try{restoreSettings(JSON.parse(q.get('opts')||'{}'))}catch{}
   let other=q.get('pinB')?.split(',').map(Number);
   if(validPos(other)){reach.b=point(other,'비교 위치');reach.tab='compare'}
   const target=q.get('to')?.split(',').map(Number);
   if(q.has('travel')){
     reach.tab='travel';
     if(validPos(target))trip.target={n:'공유 도착지',pos:target};
     if(/^([01]\d|2[0-3]):[0-5]\d$/.test(q.get('time')))trip.clock=q.get('time');
   }
   setPoint(coords,'공유 위치')
 }else if(q.has('apply'))doReach('apply');else if(q.has('travel'))doReach('travel')
}
function pinClick(ll,manual){
 const pos=[ll.lat,ll.lng];
 if(!validPos(pos))return toast('국내 위치를 선택해 주세요.');
 if(reach.pick==='dest'){cancelPick();trip.target={n:'지도에서 찍은 곳',pos};return runTrip()}
 if(reach.pick==='fix'){cancelPick();return setLocalPosition(pos)}
 if(reach.pick==='draw'){
    if(gap(reach.p.pos,pos)>reach.rad)return toast('선택 반경 안에서 꼭짓점을 찍어 주세요.');
    if(reach.shape.length<60)reach.shape.push(pos);
    paintScope();return
 }
 const second=reach.pick==='b';
 if(!reach.active&&!second)reach.tab='homes';
 cancelPick();setPoint(pos,second?'비교 위치':'지정 위치',second)
}
function beginPick(mode='a'){
 closePop();hideResults();revealMap();reach.pick=mode;
 if(mode==='draw'){reach.shape=[];paintScope()}
 $('#canvas').classList.add('picking');
 $('#pinbar').hidden=false;
 $('#pinbar').innerHTML='<span>'+(mode==='draw'?'반경 안에 꼭짓점 3개 이상':mode==='b'?'비교할 위치를 찍으세요':mode==='dest'?'도착할 위치를 찍으세요':mode==='fix'?'단지 위치를 눌러 저장':'지도를 눌러 기준점 선택')+'</span>'+(mode==='draw'?button('finish','완료',true):'')+button('cancel','취소')
}
function cancelPick(){
 if(reach.pick==='draw')reach.shape=[];
 reach.pick='';$('#canvas').classList.remove('picking');$('#pinbar').hidden=true;
 if(reach.active)renderScope()
}
function pauseScope(){
 if(!explorerReady)return;
 if(reach.active)reach.scroll=$('#scope').scrollTop;
 reach.active=false;reach.pick='';$('#pinbar').hidden=true;$('#canvas').classList.remove('picking','exploring');
 $('#scope').hidden=true;syncPanels();
 if(reach.group)reach.group.clearLayers()
}
function stopScope(){
 revealMap(true);
 if(browse.active)return showBrowse(browse.scopeView);
 pauseScope();trip.version++;Object.assign(trip,{back:null,at:null,target:null,pending:false,route:null,mode:'rail'});reach.tab='homes';reach.p=reach.b=null;reach.shape=[];reach.focus=null;reach.notice=null;map.closePopup();layerMode='';setTab('map');center()
}
function setPoint(pos,name,second=false){
 if(!second)revealMap(true);
 if(!validPos(pos))return;
 if(second&&reach.p){reach.b=point(pos,name);reach.tab='compare'}
 else {reach.p=point(pos,name);reach.shape=[];if(['plans','apply'].includes(reach.tab))reach.tab='homes'}
 reach.poiPath=null;reach.notice=null;reach.limit=32;reach.scroll=0;reach.focus=null;
 showScope(true)
}
function fitScope(){
 if(!reach.p)return;
 let pts=[reach.p];if(reach.tab==='compare'&&reach.b)pts.push(reach.b);
 let bounds=L.latLngBounds(pts.map(v=>v.pos)).extend(L.latLng(reach.p.pos).toBounds(2*reach.rad));
 if(pts[1])bounds.extend(L.latLng(reach.b.pos).toBounds(2*reach.rad));
 map.fitBounds(bounds,{padding:[12,12],maxZoom:17,animate:false});
}
function showScope(fit=false){
 if(!reach.active&&!reach.restored&&reach.tab!=='compare')reach.type=state.type;
 reach.restored=false;
 if(!reach.active&&browse.active)browse.scopeView={...mapFrame(),scroll:$('#browse').scrollTop,limit:browse.limit};
 if(!reach.active)revealMap(true);
 closePop();hideResults();$('#query').blur();$('#query').value='';$('#clear').hidden=true;
 if(!reach.p)reach.p=point(here(),chosen[9]===1||chosen.manual?chosen[3]:'행정구역 중심');
 if(!reach.group)reach.group=L.layerGroup().addTo(map);
 layerMode='';shops.active=false;map.closePopup();
 reach.active=true;$('#canvas').classList.add('exploring');$('#scope').hidden=false;syncPanels();
 if(state.tab!=='map')setTab('map');
 const needsShops=['homes','services','compare'].includes(reach.tab);
 prepareScope();
 if(shops.index&&needsShops)loadScope();
 if(reach.tab==='travel')transitLoad();
 if(reach.tab==='services'&&reach.showBus)loadLocalBus();
 drawMarkers();renderScope();if(fit)fitScope();
 $('#scope').scrollTop=reach.scroll||0;
 if(needsShops&&!shops.index)requestStoreIndex();
}
function loadScope(){
 if(!reach.active||!shops.index||!['homes','services','compare'].includes(reach.tab))return;
 const token=++reach.epoch;
 for(const p of [reach.p,reach.tab==='compare'&&reach.b].filter(Boolean)){
   if(p.radius===reach.rad&&p.rows)continue;
   p.rows=null;p.error=false;
   const [y,x]=p.pos,r=reach.rad,dy=r/110000,dx=r/85000,keys=[],scale=shops.index.scale||2.5;
   for(let a=Math.floor((y-dy)*scale);a<=Math.floor((y+dy)*scale);a++)
    for(let b=Math.floor((x-dx)*scale);b<=Math.floor((x+dx)*scale);b++)
      if(shops.index.tiles[a+'-'+b])keys.push(a+'-'+b);
   Promise.all(keys.map(tileRequest)).then(blocks=>{
     if(token!==reach.epoch)return;
     const cells=Object.assign({},...blocks),rows=[],groups=new Map();
     for(let a=Math.floor((y-dy)*50);a<=Math.floor((y+dy)*50);a++)
      for(let b=Math.floor((x-dx)*50);b<=Math.floor((x+dx)*50);b++){
       const cell=a+'/'+b;
       for(const [iy,ix,k,items] of cells['p'+cell]||atlas?.pairs[cell]||[])for(const [,name] of items)groups.set([iy,ix,k,name].join(':'),items);
       let j=0;
       for(const [sy,sx,k,n,sub,label,addr] of cells[cell]||[]){
        const pos=[a/50+sy/1e5,b/50+sx/1e5],d=gap(p.pos,pos),id=cell+'-'+j++;
        if(d>r)continue;
        const dup=groups.get([a*2000+sy,b*2000+sx,k,n].join(':'));
        rows.push({pos,id,d,m:Math.round(d),k,n,addr,sub,label,dup})
       }
      }
     p.radius=r;p.rows=rows.sort((a,b)=>a.d-b.d||a.id.localeCompare(b.id));
     if(reach.active)renderScope()
   }).catch(()=>{if(token===reach.epoch){p.error=true;renderScope()}})
 }
}
function inShape([y,x]){
 if(reach.shape.length<3||reach.pick==='draw')return true;
 let inside=false,[a,b]=reach.shape.at(-1);
 for(const [c,d] of reach.shape){if((a>y)!==(c>y)&&x<(b-d)*(y-c)/(a-c)+d)inside=!inside;[a,b]=[c,d]}
 return inside
}
function aroundRows(p){
 const keys=new Set();
 return (p.rows||[]).filter(o=>{
  if(p===reach.p&&reach.tab!=='compare'&&!inShape(o.pos))return false;
  if(!reach.dedup||!o.dup)return true;
  if(keys.has(o.dup))return false;keys.add(o.dup);return true
 })
}
function nearbyHomes(p,opts=reach){
 if(!byBand)return [];
 const found=[];
 for(const a of all){
   if((a[9]!==1&&!a.manual)||Math.abs(a[7]-p.pos[0])>.05||Math.abs(a[8]-p.pos[1])>.06)continue;
   const pos=[a[7],a[8]],d=gap(p.pos,pos);
   if(d>opts.rad||p===reach.p&&reach.tab!=='compare'&&!inShape(pos))continue;
   let pick;
   for(const row of byBand[a.id][opts.type||0].values()){
    const b=row[2],v=row[opts.period];
    if(!v||b<0||opts.band>=0&&b!==opts.band||v[0]<opts.min)continue;
    const recent=latestBand(a,opts.type||0,b),last=recent?.[3]??row[5],day=recent?.[1]??row[3];
    const price=opts.basis==='last'?last:opts.basis==='both'?Math.max(last,v[1]):v[1];
    if(opts.cap&&price>opts.cap||pick&&pick.count>=v[0])continue;
    const trip=travelTime(a);
    if(opts.maxTrip&&(!trip||trip>opts.maxTrip))continue;
    pick={a,b,d,pos,count:v[0],price,day,last,mid:v[1],trip}
   }
   if(pick)found.push(pick)
 }
 return found.sort((a,b)=>((opts.sort==='price'?a.price-b.price:opts.sort==='count'?b.count-a.count:opts.sort==='commute'?(a.trip||999)-(b.trip||999):opts.sort==='score'?(locationGrade(b.a)?.total||0)-(locationGrade(a.a)?.total||0):a.d-b.d)||a.d-b.d))
}
function kv(label,value){return '<div class="rKv"><span>'+label+'</span><strong>'+value+'</strong></div>'}
function selection(k,options,label){return '<label>'+label+'<select data-option="'+k+'" aria-label="'+label+'">'+options.map(([v,n])=>'<option value="'+v+'" '+(reach[k]===v?'selected':'')+'>'+n+'</option>').join('')+'</select></label>'}
function priceFilters(){
 return '<div class="scopeDeals">'+seg([[0,'매매'],[1,'전세']],reach.type,'reach-type')+'<button data-reach="filters" aria-expanded="'+!!reach.advanced+'">'+(reach.advanced?'조건 접기':'상세 조건')+icon(reach.advanced?'x':'down',15)+'</button></div>'+
 (reach.advanced?'<div class="rAdvanced"><div class="rFields">'+selection('basis',[['mid','중앙값'],['last','최신가'],['both','둘 다']],'가격 기준')+
 '<label>상한 (억)<input data-option="cap" type="number" min="0" max="999" step=".01" placeholder="전체" value="'+(reach.cap?reach.cap/10000:'')+'"></label>'+
 '<label>전용 ㎡대<input type="number" min="1" max="500" placeholder="전체" data-option="band" value="'+(reach.band>0?reach.band:'')+'"></label>'+
 selection('period',[[6,'3개월'],[7,'6개월'],[8,'12개월']],'완료 기간')+
 selection('min',[[0,'거래 무관'],...[1,3,5,10,20].map(v=>[v,v+'건 이상'])],'최소 거래')+
 selection('sort',[['dist','가까운 순'],['price','낮은 가격'],['count','거래 많은 순'],['score','입지 점수'],...(commute? [['commute','통근 시간']]:[])],'정렬')+'</div><div class="rFlex">'+button('example','84㎡ · 5억 이하')+button('clear','조건 초기화')+button('trend','가격 변화')+button('commute',commute?'통근 '+(reach.maxTrip||'전체')+(reach.maxTrip?'분':''):'통근 필터')+'</div></div>':'')
}
function listHomes(){
 const list=reach.homes;
 reach.extra=otherHomes(list);
 return priceFilters()+nearbyOffers('scope')+commuteCheck()+unlocated()+otherList()+'<div class="rHeading"><b>'+reachKind()+' '+list.length+'개 단지</b>'+button('heat',reach.heat?'가격 핀':'가격 격자')+button(reach.shape.length?'unshape':'shape',reach.shape.length?'영역 해제':'영역 그리기')+'</div>'+
 '<p class="rSmall">'+asOf()+'까지 '+[3,6,12][reach.period-6]+'개월 · '+(reach.band<0?'거래 최다 면적대':bandName(reach.band))+' · 최근가 최신 거래 포함</p>'+
 (!byBand?missingStats():!list.length&&!reach.extra.length?'<p class="rEmpty">해당 조건의 단지가 없습니다. 반경을 넓히거나 거래 조건을 조정하세요.</p>':'')+
 list.slice(0,reach.limit).map((h,i)=>'<div class="rListing"><button data-home="'+i+'"><span class="rNumber">'+(i+1)+'</span><span><b>'+esc(h.a[3])+'</b><small>'+distanceLabel(h.d)+' · '+h.b+'㎡대 · '+h.count+'건'+(h.a.manual?' · 직접 지정':'')+(h.trip?' · '+(isTimed(h.a)?'운행표 ':'철도 추정 ')+h.trip+'분':'')+'</small></span><strong>'+short(h.mid)+'<small>중앙값</small></strong></button><div><span>최근 '+short(h.last)+' · '+ymd(h.day).slice(2)+' '+(h.day>+meta.months.at(-1)*100+31?monthMark(h.day):'')+'</span>'+(commute?'<button class="tGo" data-home-trip="'+i+'">통근 경로</button>':'')+pinCompare(h.a,h.b)+'</div></div>').join('')+showMore(list.length)
}
const showMore=n=>n>reach.limit?button('more','더 보기 · '+(n-reach.limit)+'개 남음'):'';

function nearest(){
 if(!reach.p.rows)return reach.p.error?'<div class="rWarn">상권 자료가 누락됐습니다. '+button('retry','재시도')+'</div>':'<p class="rSmall">상권 자료 불러오는 중…</p>';
 const rows=reach.rows;
 return '<div class="rNearest">'+[3,7,1].map(k=>{const item=rows.find(o=>o.k===k);return '<button data-near="'+(item?rows.indexOf(item):-1)+'" '+(!item?'disabled':'')+'><span style="color:'+storefront[k][1]+'">'+storeIcon(k)+storefront[k][0]+'</span><strong>'+(item?distanceLabel(item.d):'없음')+'</strong><small>'+esc(item?.n||'반경 내 미수록')+'</small></button>'}).join('')+'</div>'
}
function servicesPanel(){
 const counts=Array(15).fill(0);
 for(const o of reach.rows)counts[o.k]++;
 const list=reach.filtered=reach.rows.filter(o=>(reach.category===-1||o.k===reach.category||reach.category===-2&&o.dup)&&clean(o.n+o.addr+shops.index.labels[o.label]).includes(clean(reach.keyword)));
 const stops=reach.localBus?.pos===reach.p.pos?reach.localBus.stops:null;
 return walkPanel()+'<div class="rFlex">'+[-1,...shopOrder,-2].map(i=>button('cat'+i,(i===-1?'전체 '+reach.rows.length:i===-2?'중복 후보 '+reach.rows.filter(r=>r.dup).length:storefront[i][0]+' '+counts[i]),reach.category===i)).join('')+'</div>'+
 '<form id="rShopSearch" class="rForm"><input aria-label="반경 내 검색" placeholder="스타벅스, 마트, 도로명, 업종" value="'+esc(reach.keyword)+'">'+button('search','검색',true)+'</form><div class="rFlex">'+button('dups',reach.dedup?'원본 행 보기':'중복 후보 묶기')+button('history','분기별 상권 변화')+busAction('near','버스 실시간 도착')+button('bus',reach.showBus?'정류장 목록 닫기':'주변 정류장',reach.showBus)+'</div>'+
 (reach.showBus?busList(stops):'')+
 '<p class="rSmall">'+ym(shops.index?.period||atlas?.period||window.bodaVersions?.dates?.shops||'')+' 상가 자료 · '+(reach.dedup?'후보를 묶은':'원본')+' '+list.length+'건 · 영업 여부 미확인<br>같은 건물·층·호·상호·상세업종·좌표를 중복 후보로 분류합니다.</p>'+
 list.slice(0,reach.limit).map((o,i)=>'<button class="rService" data-store="'+i+'"><i style="color:'+storefront[o.k][1]+'">'+storeIcon(o.k)+'</i><span><b>'+esc(o.n)+'</b><small>'+esc(shops.index.labels[o.label]+' · '+o.addr)+'</small>'+(o.dup?'<small class="rDup">중복 후보 '+o.dup.length+'건 · '+esc(o.dup.map(t=>t[1]).join(' / '))+'</small>':'')+'</span><strong>'+distanceLabel(o.d)+'</strong></button>').join('')+showMore(list.length)
}
function comparePanel(){
 const p=reach.p,b=reach.b;
 if(!b)return '<p class="rEmpty">두 번째 기준점을 찍어 같은 조건에서 비교해 보세요.</p>'+button('second','비교할 위치 지정',true);
 const ra=aroundRows(p),rb=aroundRows(b),ids=new Set(rb.map(o=>o.id));
 const row=(n,x,y)=>'<tr><th>'+n+'</th><td>'+x+'</td><td>'+y+'</td></tr>';
 const ha=reach.homes,hb=nearbyHomes(b);
 const avg=arr=>arr.length?short(median(arr.map(o=>o.mid))):'—';
 const stop=p=>atlas?distanceLabel(Math.min(...atlas.stations.map(v=>gap(p.pos,v.slice(1))))):'—';
 return priceFilters()+'<div class="rFlex">'+button('second','B 다시 지정')+button('swap','A·B 교체')+button('removeB','비교 종료')+'</div>'+
 '<p class="rSmall">동일 반경 · 다각형 제외 · 단지별 거래가 가장 많은 조건 충족 면적대 기준</p><table class="rTable"><thead>'+row('항목','A '+esc(p.name),'B '+esc(b.name))+'</thead><tbody>'+
 row('조건 충족',ha.length+'곳',hb.length+'곳')+row('단지 중앙값¹',avg(ha),avg(hb))+row(reachKind()+' 거래',...[ha,hb].map(h=>num(h.reduce((s,o)=>s+o.count,0))+'건'))+row('가까운 역',stop(p),stop(b))+
 (p.rows&&b.rows?row('상권 기록',ra.length,rb.length)+shopOrder.map(k=>row(storefront[k][0],ra.filter(o=>o.k===k).length,rb.filter(o=>o.k===k).length)).join(''):'')+
 '</tbody></table><p class="rSmall">¹ 각 단지의 거래 중앙값을 다시 모은 중앙값입니다. 같은 면적으로 비교하세요.</p>'+
 (p.rows&&b.rows?'<div class="rNote">두 지점 공통 상권 '+ra.filter(o=>ids.has(o.id)).length+'건 · 중심 간 '+distanceLabel(gap(p.pos,b.pos))+'</div>':b.error?button('retry','자료 다시 받기'):'상권 불러오는 중…')
}
function renderScope(){
 if(!reach.active)return;
 const panel=$('#scope'),p=reach.p;
 if(document.activeElement?.matches('#tDest,#noticeSearch input,#rShopSearch input')&&panel.contains(document.activeElement)&&panel.dataset.mode===reach.tab&&!trip.pending&&panel.dataset.anchor===String(p?.pos))return;
 panel.dataset.mode=reach.tab;panel.dataset.anchor=String(p?.pos);
 if(!p)return;
 const previous=panel.scrollTop,files=scopeFiles[reach.tab]||[],waiting=isWaiting(files);
 if(['homes','services','compare'].includes(reach.tab)){reach.rows=aroundRows(p);reach.homes=waiting||reach.tab==='services'?[]:nearbyHomes(p)}else{reach.rows=[];reach.homes=[]}
 const tabs=[['homes','단지'],['services','주변'],['travel','길찾기'],['compare','비교'],['apply','청약'],['plans','개발']];
 const title=reach.tab==='apply'?'청약 정보':reach.tab==='plans'?'개발·입주':p.name;
 const head='<div class="rHead"><div><small>'+(reach.tab==='apply'?'청약홈 분양정보':reach.tab==='travel'?'도보 · 대중교통 출발지':reach.tab==='plans'?'공개 사업 자료':'생활권'+(waiting||reach.tab==='services'?'':' · '+reachKind()+' '+reach.homes.length+'개 단지')+(p.rows?' · 상가 '+num(reach.rows.length)+'건':''))+'</small><h2>'+esc(title)+'</h2></div>'+button('save',icon('star',17))+button('options',icon('share',16))+button('reset',icon('x'))+'</div>';
 const radius='<div class="rFlex rRadius">'+[300,500,1000,2000].map(n=>button('rad'+n,n>=1000?n/1000+'km':n+'m',reach.rad===n)).join('')+button('custom',[300,500,1000,2000].includes(reach.rad)?'직접 입력':reach.rad+'m',![300,500,1000,2000].includes(reach.rad))+'</div>';
 const menu='<div class="rTabs">'+tabs.map(([k,l])=>button('tab'+k,l,reach.tab===k)).join('')+'</div>';
 const body=waiting?dataStatus(files):reach.tab==='travel'?travelPanel():reach.tab==='apply'?noticesPanel():reach.tab==='plans'?plansPanel():reach.tab==='compare'?comparePanel():reach.tab==='services'?servicesPanel():listHomes();
 panel.innerHTML=head+menu+'<div class="rContent">'+(!waiting&&['homes','services','compare'].includes(reach.tab)?radius+(reach.tab==='compare'?'':nearest()):'')+body+'<div class="rPrintInfo">보다픽 부동산 · '+esc(p.name)+' · '+distanceLabel(reach.rad)+' · '+asOf()+' 완료월 기준<br>국토교통부 실거래가 · 소상공인시장진흥공단 '+ym(shops.index?.period||atlas?.period||window.bodaVersions?.dates?.shops||'')+' · 청약홈 · 직선거리, 좌표 누락 및 추정 위치 포함 · 화면에 불러온 결과만 인쇄</div><div class="rFlex rBottom">'+button('saved','저장한 위치')+button('alert','조건 알림')+button('print','인쇄 · PDF')+'</div></div>';
 panel.scrollTop=previous;
 paintScope()
}
function paintScope(){
 if(!reach.active||!map||!reach.group||!reach.p)return;
 const group=reach.group;group.clearLayers();
 const color='#007f75',used=['apply','plans'].includes(reach.tab)?[]:[map.latLngToContainerPoint(reach.p.pos)];
 function label(pos,text,act,c=0,home=null){
  if(!pos||!map.getBounds().contains(pos))return;
  const pt=map.latLngToContainerPoint(pos);
  if(used.some(q=>Math.abs(q.x-pt.x)<70&&Math.abs(q.y-pt.y)<35)){
   const dot=L.circleMarker(pos,{radius:4,color:'white',weight:1,fillColor:'#6755c7',fillOpacity:.88}).addTo(group).on('click',act);
   if(home)bindAptTip(dot,home.a,scopeTip(home),5,5);
   return
  }
  used.push(pt);
  const pin=L.marker(pos,{icon:L.divIcon({className:'rMark c'+c,html:text,iconSize:[72,31],iconAnchor:[36,37]})}).addTo(group).on('click',act);
  if(home)bindAptTip(pin,home.a,scopeTip(home),37)
 }
 if(reach.tab==='apply'||reach.tab==='plans'){
   const bounds=map.getBounds();let displayed=0;
   (reach.markers||[]).forEach((r,i)=>{if(displayed<320&&r.pos&&bounds.contains(r.pos)&&!(reach.tab==='apply'&&reach.status==='전체'&&reach.order==='active'&&!reach.kw&&!reach.kind&&r.c===3&&map.getZoom()<13)){displayed++;label(r.pos,esc(r.tag),()=>openMarker(i),r.c)}});
 }else{
 for(const [i,p] of [reach.p,...(reach.tab==='compare'&&reach.b?[reach.b]:[])].entries()){
  if(reach.tab!=='travel')L.circle(p.pos,{radius:reach.rad,color:i?'#6954c7':color,weight:2,dashArray:'7 5',fillOpacity:.075,interactive:false}).addTo(group);
  L.marker(p.pos,{draggable:true,autoPan:true,zIndexOffset:7000,icon:L.divIcon({className:'rAnchor c'+i,html:'<span>'+(i?'B':'A')+'</span>',iconSize:[32,32],iconAnchor:[16,30]})}).addTo(group).on('dragend',e=>{const q=e.target.getLatLng();setPoint([q.lat,q.lng],i?'비교 위치':'지정 위치',!!i)}).bindTooltip(esc(p.name)+' · 끌어서 이동')
 }
 if(reach.tab==='travel')drawTravel(group);
 else if(reach.tab==='services'){
    drawRoads(group);
    for(const r of (reach.filtered||[]).slice(0,1600)){
      L.circleMarker(r.pos,{radius:5,color:'white',weight:1.3,fillColor:storefront[r.k][1],fillOpacity:.95}).addTo(group).bindPopup(shopPopup(r))
    }
    for(const r of (reach.filtered||[]).slice(0,4))label(r.pos,esc(r.n),()=>focusStore(r),1)
 }else if(reach.tab==='homes'){
    if(reach.heat)paintGrid(group);
    else {
      (reach.homes||[]).forEach((h,i)=>label(h.pos,'<small>'+(i+1)+'</small>'+short(reach.basis==='last'?h.last:h.mid),()=>openHome(i),2,h));
      (reach.extra||[]).forEach(h=>label(h.pos,'거래 없음',()=>selectApt(h.a),3,h))
    }
 }
 if(reach.poiPath&&['homes','services'].includes(reach.tab))walkLine(group,reach.poiPath);
 if(reach.shape.length&&!['travel','compare'].includes(reach.tab)){
  L.polygon(reach.shape,{weight:2,color:'#7149be',interactive:false}).addTo(group);
  reach.shape.forEach(p=>L.circleMarker(p,{radius:4,interactive:false}).addTo(group))
 }
 }
 $('#pinbar').hidden=false;
 if(!reach.pick)$('#pinbar').innerHTML='<button data-do="viewHomes">'+icon('back',15)+'지도 시세</button>'+button('pick',icon('pin',15)+' 위치 이동')+button('recenter','중심');
 $('#mapnote').innerHTML=reach.tab==='travel'?'보행 경로 · 정류장 연결선':reach.tab==='apply'?(map.getZoom()<13&&reach.status==='전체'&&!reach.kw&&!reach.kind&&reach.order==='active'?'접수·예정 중심 · 확대하면 과거 공고 표시':'청약홈 · 추정 위치'):reach.tab==='plans'?'개발 위치 추정':reach.heat&&reach.tab==='homes'?'격자별 단지 중앙값 · 보라색이 높음':reach.tab==='homes'?(reach.basis==='last'?'최근 '+reachKind()+'가':reachKind()+' 중앙값')+' · 단지 추정 좌표':'직선거리 · '+distanceLabel(reach.rad)
}
function paintGrid(group){
 const cells=new Map();
 for(const h of reach.homes){const y=Math.floor(h.pos[0]*400),x=Math.floor(h.pos[1]*320),key=y+'/'+x;if(!cells.has(key))cells.set(key,{y,x,arr:[]});cells.get(key).arr.push(h.mid)}
 const values=[...cells.values()].map(c=>median(c.arr)),low=Math.min(...values),high=Math.max(...values);
 for(const {x,y,arr} of cells.values()){
    const price=median(arr),k=(price-low)/Math.max(1,high-low);
    L.rectangle([[y/400,x/320],[(y+1)/400,(x+1)/320]],{color:'#fff',weight:1,fillColor:'hsl('+(176+85*k)+' 66% 46%)',fillOpacity:.63}).addTo(group).bindPopup('중앙값 '+short(price)+' · '+arr.length+'개 단지<br>선택 조건에 따른 단지별 중앙값 기준')
 }
}
function focusStore(o){return walkToShop(o)}
function openHome(i){const h=reach.homes[i];if(h){state.type=reach.type;selectApt(h.a,false,false,h.b)}}
function settings(){const {band,cap,min,basis,period,rad}=reach;return {type:reach.type,band,cap,min,basis,period,rad}}
function restoreSettings(o){
 reach.restored=true;reach.type=Number(o.type===1);
 for(const [key,min,max] of [['band',-1,500],['cap',0,9990000],['min',0,20],['rad',100,3000]])if(Number.isInteger(o[key])&&o[key]>=min&&o[key]<=max)reach[key]=o[key];
 if(['mid','last','both'].includes(o.basis))reach.basis=o.basis;
 if([6,7,8].includes(o.period))reach.period=o.period
}
function savedList(){try{return JSON.parse(localStorage.getItem('boda-pins-v2'))||[]}catch{return []}}
function savePin(alert=false){
 const pins=savedList(),snapshot={pos:reach.p.pos,name:reach.p.name,opts:settings(),alert,asof:meta.feed?.asof||meta.built,seen:reach.homes.map(h=>h.a[2]+'@'+h.day+'@'+h.last)};
 if(reach.shape.length)return toast('그린 영역을 해제하고 원 기준으로 저장하세요.');
 pins.unshift(snapshot);
 try{localStorage.setItem('boda-pins-v2',JSON.stringify(pins.slice(0,30)));toast(alert?'이 기기에서 다시 방문할 때 새 거래를 확인합니다.':'이 브라우저에 위치와 조건을 저장했습니다.')}catch{toast('브라우저 저장 공간을 확인하세요.')}
}
function savedPanel(){
 pop('저장한 생활권',savedList().map((p,i)=>'<div class="rFlex"><button data-pin-index="'+i+'">'+esc(p.name)+' · '+distanceLabel(p.opts.rad)+(p.alert?' · 재방문 알림':'')+'</button>'+button('delete'+i,'삭제')+'</div>').join('')||'<p class="blank">저장한 위치가 없습니다.</p>')
}
function checkPins(){
 if(!byBand||reach.checked)return;
 reach.checked=true;
 const pins=savedList(),alerts=pins.filter(p=>p.alert&&validPos(p.pos)&&nearbyHomes(p,p.opts).some(h=>!p.seen.includes(h.a[2]+'@'+h.day+'@'+h.last)));
 if(alerts.length){
    for(const p of alerts)p.seen=nearbyHomes(p,p.opts).map(h=>h.a[2]+'@'+h.day+'@'+h.last);
    try{localStorage.setItem('boda-pins-v2',JSON.stringify(pins))}catch{}
 }
 if(alerts.length)toast(esc(alerts[0].name)+' 등 저장 조건 '+alerts.length+'곳에 새 후보나 거래가 있습니다.')
}
function setOption(el){
 const k=el.dataset.option;
 if(!k)return;
 const n=Number(el.value);
 if(k==='cap')reach.cap=Number.isFinite(n)?Math.round(Math.max(0,Math.min(999,n))*10000):0;
 else if(k==='band')reach.band=Number.isInteger(n)&&n>0&&n<=500?n:-1;
 else if(k==='basis'||k==='sort'||k==='kind'||k==='order'||k==='status')reach[k]=el.value;
 else if(['period','min','year'].includes(k))reach[k]=n;
 reach.limit=32;
 if(el.tagName==='INPUT'&&document.activeElement!==el){setTimeout(()=>{if(el.isConnected)renderScope()},150);return}
 renderScope()
}
function switchScope(tab){
 if(tab==='apply'&&reach.tab!=='apply')Object.assign(reach,{kind:'',status:'전체',order:'active'});
 reach.tab=tab;reach.poiPath=null;reach.scroll=0;reach.notice=null;reach.limit=32;reach.plan=null;reach.kw='';
 if(tab==='travel'&&commute&&!trip.target){trip.target=commute.dest;trip.at=null}
 showScope(false);
 if(tab==='apply'){fitNotices()}
 else if(tab==='plans'){map.setView(reach.p.pos,11,{animate:false})}
 else fitScope()
}
function doReach(k){
 if(browse.active&&!reach.active&&k==='apply')return atMapCenter('apply');
 if(['travel','quick','open'].includes(k)&&chosen[9]!==1&&!chosen.manual){reach.adjust=chosen;toast('주소 중심 대신 실제 단지 위치를 먼저 찍어 주세요.');return beginPick('fix')}
 if(['travel','destPin','destB','cancelDest','again','reverseRoute'].includes(k))return travelAction(k);
 if(k==='fix'){if(!reach.active)setTab('map');reach.adjust=chosen;return beginPick('fix')}
 if(k==='undoFix')return undoPosition();
 if(k==='quick') {reach.p=point(here(),chosen[3]);reach.category=-1;reach.keyword='';return switchScope('services')}
 if(k==='openCompare') {reach.p=point(here(),chosen[3]);return switchScope('compare')}
 if(k==='open'){reach.tab='homes';reach.b=null;return setPoint(here(),chosen[9]===1||chosen.manual?chosen[3]:'행정구역 중심')}
 if(k==='pick'||k==='second')return beginPick(k==='pick'?'a':'b');
 if(k==='reset')return stopScope();
 if(k==='cancel')return cancelPick();
 if(k==='apply')return switchScope('apply');
 if(k==='resume')return showScope(true);
 if(k==='recenter'){if(['apply','plans'].includes(reach.tab))map.setView(reach.p.pos,11);else fitScope();return}
 if(k==='tabhomes'&&reach.tab==='travel'&&trip.back)return backToHomes();
 if(k.startsWith('tab'))return switchScope(k.slice(3));
 if(k.startsWith('cat')){reach.category=+k.slice(3);reach.keyword='';reach.limit=32}
 if(k==='dups')reach.dedup=!reach.dedup;
 if(k==='walk')return inspectRoads();
 if(k==='filters')reach.advanced=!reach.advanced;
 if(k==='trend')return priceHistory();
 if(k==='history')return showHistory();
 if(k==='bus'){reach.showBus=!reach.showBus;if(reach.showBus)loadLocalBus()}
 if(k==='retryBus')loadLocalBus();
 if(k==='nationalBus'){
   if(reach.busWaiting)return;
   reach.busWaiting=true;
   allBusStops().then(()=>{if(reach.active&&reach.tab==='services'){$('#query').focus();toast('검색창에 정류장 이름을 입력하세요.')}}).catch(()=>toast('전국 정류장 자료를 열지 못했습니다.')).finally(()=>{reach.busWaiting=false;renderScope()})
 }
 if(k==='routes')return routeSearch();
 if(k.startsWith('stage'))return;
 if(k==='retry'){reach.p.error=false;return showScope()}
 if(k==='search'){$('#rShopSearch input').blur();reach.keyword=$('#rShopSearch input').value.trim()}
 if(k==='more')reach.limit+=45;
 if(k==='heat')reach.heat=!reach.heat;
 if(k==='shape')return beginPick('draw');
 if(k==='finish'){if(reach.shape.length<3)return toast('꼭짓점을 세 개 이상 지정해 주세요.');reach.pick='';cancelPick()}
 if(k==='unshape')reach.shape=[];
 if(k==='save'||k==='alert')return savePin(k==='alert');
 if(k==='saved')return savedPanel();
 if(k.startsWith('delete')){const pins=savedList();pins.splice(+k.slice(6),1);localStorage.setItem('boda-pins-v2',JSON.stringify(pins));return savedPanel()}
 if(k==='print')return window.print();
 if(k==='options'){
   const url=new URL(location.href);const hash=new URLSearchParams({pin:reach.p.pos.join(','),opts:JSON.stringify(settings())});
   if(reach.tab==='travel'){
     hash.set('travel','1');hash.set('time',trip.clock);
     if(trip.target)hash.set('to',trip.target.pos.join(','))
   }else if(reach.b)hash.set('pinB',reach.b.pos.join(','));
   url.hash=hash;return pop('생활권 링크','<p>기준점과 비교·도착지 좌표, 적용한 반경·거래 조건이나 길찾기 시각이 포함됩니다. 집이나 직장이 노출되지 않도록 확인하세요. 그린 영역과 개인 설정은 공유되지 않습니다.</p><input id="linkPin" readonly value="'+esc(url.href)+'" style="width:100%">'+button('copy','링크 복사',true))
 }
 if(k==='copy'){const input=$('#linkPin');input.select();return navigator.clipboard.writeText(input.value).then(()=>{closePop();toast('링크를 복사했습니다.')}).catch(()=>toast('선택한 링크를 복사하세요.'))}
 if(k==='removeB'){reach.b=null;return switchScope('homes')}
 if(k==='swap'){[reach.p,reach.b]=[reach.b,reach.p];reach.shape=[];fitScope()}
 if(k==='batch')return batchJourney();
 if(k==='backHomes')return backToHomes();
 if(k==='commute')return withDialog(['atlas','context'],commutePanel);
 if(k==='custom')return pop('반경 직접 입력','<label>100~3,000m <input id="manualRad" type="number" min="100" max="3000" value="'+reach.rad+'"></label>'+button('radius','적용',true));
 if(k.startsWith('rad')){
  const n=k==='radius'?+$('#manualRad').value:+k.slice(3);if(!Number.isInteger(n)||n<100||n>3000)return;
  reach.rad=n;reach.shape=[];reach.scroll=0;return showScope(true)
 }
 if(k==='example')Object.assign(reach,{band:84,cap:50000,min:3,period:7,basis:'mid',maxTrip:0});
 if(k==='clear')Object.assign(reach,{band:-1,cap:0,min:0,period:7,basis:'mid',sort:'dist',maxTrip:0});
 if(k==='noticeBack')reach.notice=null;
 if(k==='planBack')reach.plan=null;
 if(k==='findApply'){$('#noticeSearch input').blur();reach.kw=$('#noticeSearch input').value;reach.limit=32;renderScope();const first=reach.markers.find(r=>r.pos);if(first&&reach.kw.trim())map.setView(first.pos,12,{animate:false});return}
 renderScope()
}
document.addEventListener('click',e=>{
 const el=e.target.closest('button');if(!el)return;
 const v=el.dataset;
 if(v.reach)return doReach(v.reach);
 if(v.reachType!=null){reach.type=+v.reachType;reach.limit=32;return renderScope()}
 if(v.rplace!=null){const a=placeHits[+v.rplace];if(a){if(!reach.pick&&!reach.active)return visitPlace(a);const second=reach.pick==='b';cancelPick();if(!second){reach.tab='homes';trip.back=null;reach.b=null}setPoint(a.pos,a.n,second)}}
 if(v.home!=null)openHome(+v.home);
 if(v.near!=null)focusStore(reach.rows[+v.near]);
 if(v.store!=null)focusStore(reach.filtered[+v.store]);
 if(v.marker!=null)openMarker(+v.marker);
 if(v.pinIndex!=null){const p=savedList()[+v.pinIndex];restoreSettings(p.opts);reach.tab='homes';setPoint(p.pos,p.name)}
});
document.addEventListener('change',e=>setOption(e.target));
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches('input[data-option]'))e.target.blur()});
document.addEventListener('submit',e=>{if(['rShopSearch','noticeSearch'].includes(e.target.id)){e.preventDefault();doReach(e.target.id==='rShopSearch'?'search':'findApply')}});

let shopHistory=null;
async function initHistory(b){
 try{shopHistory=await unpack(b);if(reach.active&&reach.waitHistory)showHistory()}
 catch{toast('상권 변화 자료를 불러오지 못했습니다.')}
 finally{reach.waitHistory=false}
}
function showHistory(){
 if(!reach.p.rows)return toast('상권 자료를 먼저 불러와 주세요.');
 if(!shopHistory){
   if(reach.waitHistory)return;
   reach.waitHistory=true;toast('분기별 상권 자료 불러오는 중…');
   const s=document.createElement('script');s.src=dataFile('history');s.onload=()=>s.remove();
   s.onerror=()=>{reach.waitHistory=false;toast('상권 변화 자료를 다시 요청해 주세요.')};document.body.append(s);return
 }
 const p=reach.p,[y,x]=p.pos,r=reach.rad,dy=r/110000,dx=r/85000;
 const tally=storefront.map(()=>[0,0,0]);
 for(const o of p.rows)if(inShape(o.pos))tally[o.k][0]++;
 for(let a=Math.floor((y-dy)*50);a<=Math.floor((y+dy)*50);a++)
 for(let b=Math.floor((x-dx)*50);b<=Math.floor((x+dx)*50);b++)
 for(const [iy,ix,k,d] of shopHistory.events[a+'/'+b]||[]){
    const pos=[a/50+iy/1e5,b/50+ix/1e5];
    if(gap(p.pos,pos)<=r&&inShape(pos))tally[k][d===1?1:2]++
 }
 const row=(name,[n,plus,minus])=>'<tr><th>'+name+'</th><td>'+(n-plus+minus)+'</td><td>'+n+'</td><td>+'+plus+' / −'+minus+'</td></tr>';
 pop('분기별 상권 변화','<div class="rDialog"><p>'+esc(p.name)+' · '+distanceLabel(r)+(reach.shape.length?' · 그린 영역':'')+' · 원본 기준</p><table class="rTable"><tr><th>업종</th><th>'+ym(shopHistory.before)+'</th><th>'+ym(shopHistory.after)+'</th><th>유입 / 이탈</th></tr>'+row('전체',tally.reduce((s,v)=>s.map((n,i)=>n+v[i]),[0,0,0]))+shopOrder.map(k=>row(storefront[k][0],tally[k])).join('')+'</table><p>소상공인시장진흥공단 분기별 상가정보의 업소번호·업종·좌표를 대조했습니다. 이전과 좌표 보정, 업종 변경은 이탈과 유입에 모두 잡힐 수 있습니다. 실제 개업·폐업은 확인되지 않습니다.</p></div>')
}

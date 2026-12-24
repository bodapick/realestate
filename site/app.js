'use strict';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const paths={
 down:'m6 9 6 6 6-6',next:'m9 6 6 6-6 6',back:'m15 6-6 6 6 6',
 star:'M12 2.5l3 6 6.6 1-4.8 4.7 1.2 6.7-6-3.2-6 3.2 1.2-6.7L2.4 9.5l6.6-1Z',
 info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v5M12 7.6v.3',x:'m6 6 12 12M6 18 18 6',
 search:'M17.5 10a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM16 16l5 5',
 pin:'M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
 focus:'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0ZM12 1v4M1 12h4M12 19v4M19 12h4M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
 tower:'M4 21V3h11v18M15 9h5v12M2 21h20M8 7h3M8 11h3M8 15h3',
 refresh:'M3 11a9 9 0 1 1 2 7M3 4v7h7',share:'M10 14l4-4M7 11l-2 2a4.2 4.2 0 0 0 6 6l2-2M11 7l2-2a4.2 4.2 0 0 1 6 6l-2 2',
 ext:'M11 5H5v14h14v-6M14 4h6v6M20 4 10 14',chart:'M4 20V9M12 20V4M20 20v-7',calendar:'M3 5h18v16H3ZM3 10h18M8 3v4M16 3v4',
 map:'m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3ZM9 3v15M15 6v15'
};
const icon=(name,n=18)=>'<svg aria-hidden="true" width="'+n+'" height="'+n+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.9"><path d="'+paths[name]+'"/></svg>';
$$('[data-i]').forEach(i=>i.outerHTML=icon(i.dataset.i,20));
const num=n=>n.toLocaleString('ko-KR'), money=n=>{n=Math.round(n);return (n>=10000?Math.floor(n/10000)+'억':'')+(n%10000?(n>=1e4?' ':'')+num(n%10000)+'만':'')};
const short=n=>n>=10000?+(n/1e4).toFixed(2)+'억':num(n)+'만';
const ymd=n=>String(n).replace(/(\d{4})(\d\d)(\d\d)/,'$1.$2.$3');
const ym=n=>String(n).replace(/(\d{4})(\d\d)/,'$1.$2');
const area=n=>Math.floor(n+0.00001);
const median=a=>{const t=a.slice().sort((a,b)=>a-b);return (t[Math.floor(t.length/2)]+t[Math.floor((t.length-1)/2)])/2};
const kind=()=>['매매','전세'][state.type];
const clean=s=>s.toLowerCase().replace(/서울특별시/g,'서울').replace(/특별자치도|광역시|특별자치시|통합특별시/g,'').replace(/경기도/g,'경기').replace(/충청북도/g,'충북').replace(/충청남도/g,'충남').replace(/경상북도/g,'경북').replace(/경상남도/g,'경남').replace(/전라북도/g,'전북').replace(/전라남도/g,'전남').replace(/[^가-힣a-z0-9]/g,'');
const state={type:0,tab:'map',period:12,size:null,limit:8,metric:'price',budget:0,area:0,age:0,week:4,province:'',ix:0,desc:true,rankRegion:'',rankSort:3};
let meta,all,byKey,byDistrict,chosen,records,map,marks,notifyTimer,version=0,searchIndex=-1;
let favorites=[];
try{favorites=JSON.parse(localStorage.getItem('boda-star-v1'))||[]}catch{}
function toast(t){clearTimeout(notifyTimer);$('#toast').textContent=t;$('#toast').hidden=false;notifyTimer=setTimeout(()=>$('#toast').hidden=true,2900)}
const pop=(title,html)=>{$('#pophead h2').textContent=title;$('#popbody').innerHTML=html;$('#popup').showModal();$('#popup').scrollTop=0};
const closePop=()=>$('#popup').close();
const unpack=async b64=>{
  const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(b64):Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).json();
};
const loads=new Map();
function dataFile(code){
  const v=window.bodaVersions?.[code];
  return 'data/'+code+'.js'+(v?'?v='+v:'')
}
async function loadArea(code,encoded,cards){
  const slot=loads.get(code);
  if(!slot)return;
  try{
    const [data,extra]=await Promise.all([unpack(encoded),cards?unpack(cards).catch(()=>null):null]);
    if(meta.annual&&meta.feed&&!extra?._fresh)throw Error('Missing provisional data');
    if(extra){
      slot.fresh=extra._fresh;
      delete extra._fresh;
      slot.market=extra._market;
      delete extra._market;
      for(const [id,card] of Object.entries(extra))all[id].card=card
    }
    slot.done=true;slot.ok(data);
    // Keep active selections and pending downloads. Revisit older districts via HTTP cache.
    for(const [k,v] of loads){
      if(loads.size<=6)break;
      if(k!==chosen?.[0]&&v.done){
        loads.delete(k);
        for(const a of byDistrict.get(k)||[])delete a.card
      }
    }
  }catch(e){loads.delete(code);slot.fail(e)}
}
function requestArea(code){
  if(loads.has(code)){
    const slot=loads.get(code);loads.delete(code);loads.set(code,slot);return slot.promise
  }
  let ok,fail; const promise=new Promise((resolve,reject)=>{ok=resolve;fail=reject});
  loads.set(code,{promise,ok,fail});
  const s=document.createElement('script');s.src=dataFile(code);
  s.onload=()=>s.remove();s.onerror=()=>{fail(Error('자료 파일을 찾지 못했습니다.'));s.remove();loads.delete(code)};
  document.body.append(s);
  return promise;
}
function summary(a){return a[10+state.type]}
function volume(a){return summary(a)?.[3]||0}
function region(a){const [s,r]=meta.places[a[0]];return s==='세종'?r:s+' '+r}
function addr(a){return region(a)+' '+a[4]+' '+a[5]}
function aptButton(a,sub,pre='',suffix=''){
  const row=summary(a);
  return '<button class="item" data-apt="'+a.id+'">'+pre+'<span class="itemtext"><b>'+esc(a[3])+'</b><small>'+esc(sub||addr(a))+'</small></span>'+(suffix|| (row?'<span class="tr"><b>'+money(row[2])+'</b><small>'+area(row[1])+'㎡대 · '+ymd(row[0]).slice(2)+'</small></span>':'<small>'+kind()+' 없음</small>'))+'</button>'
}
let firstView=null;
function createMap(){
  $('#loading').hidden=true;$('#estate').hidden=false;
  map=L.map('map',{zoomControl:false,attributionControl:true,minZoom:7,maxZoom:18,maxBounds:[[30,120],[41,135]],zoomSnap:1,preferCanvas:true,keyboard:true});
  map.attributionControl.setPrefix(false);
  addStreetLayer(map);marks=L.layerGroup().addTo(map);
  map.on('click',hideResults)
}
function paintFirstView({rows,...info}){
  if(location.hash||innerWidth>540||innerHeight>1060||favorites.length||Object.keys(readPins()).length)return;
  const initial=rows.map(([id,...row])=>Object.assign(row,{id}));
  const center=initial.find(a=>a[2]==='11710-6346');
  if(!center)return;
  firstView={};
  all=initial;meta=info;chosen=center;
  createMap();startBrowse(new URLSearchParams());
  $('#mapnote').textContent='주변 매매 최근가 · 전국 자료 준비 중';
  map.on('movestart',pendingMove)
}
function pendingMove(){
  if(!firstView)return;
  firstView.moved=true;marks.clearLayers();$('#browse').innerHTML='<p class="blank">이 지역의 거래를 불러오는 중…</p>'
}
function waitForCatalog(action){
  firstView.action=action;
  $('#mapnote').textContent='전국 자료를 받는 대로 바로 열게요'
}
// Keep the latest navigation intent. Don't run any national search against
// the smaller viewport or lose a tap when the final list replaces its nodes.
document.addEventListener('click',e=>{
  if(!firstView)return;
  const el=e.target.closest('button');
  if(!el)return;
  e.stopImmediatePropagation();e.preventDefault();
  const d=el.dataset;
  waitForCatalog(()=>{
    if(d.viewApt!=null)openFromMap(all[+d.viewApt]);
    else if(d.do)commands[d.do]?.();
    else if(d.sortMap){browse.order=d.sortMap;drawMarkers()}
    else if(el.isConnected)el.click()
  })
},true);
document.addEventListener('change',e=>{
  if(!firstView||!e.target.matches('[data-filter]'))return;
  e.stopImmediatePropagation();
  const el=e.target;
  waitForCatalog(()=>el.dispatchEvent(new Event('change',{bubbles:true})))
},true);
async function readCatalogStream(stream){
  if(!stream)return;
  // Split a length-prefixed stream independently of network chunk boundaries.
  const reader=stream.getReader();
  let block=new Uint8Array(8),offset=0,bodySize=0,stage=0;
  while(true){
    const {value,done}=await reader.read();
    if(done)break;
    for(let i=0;i<value.length;){
      const n=Math.min(block.length-offset,value.length-i);
      if(!n)throw Error('Trailing catalog bytes');
      block.set(value.subarray(i,i+n),offset);i+=n;offset+=n;
      if(offset<block.length)continue;
      if(stage===0){
        const v=new DataView(block.buffer),size=v.getUint32(0,true);
        bodySize=v.getUint32(4,true);
        if(size>250000||bodySize<4||bodySize>32000000)throw Error('Invalid catalog size');
        stage=size?1:2;block=new Uint8Array(size||bodySize);offset=0
      }else if(stage===1){
        paintFirstView(JSON.parse(new TextDecoder().decode(block)));stage=2;block=new Uint8Array(bodySize);offset=0
      }
    }
  }
  if(stage!==2||offset!==bodySize)throw Error('Incomplete catalog');
  return block.buffer
}
async function openCatalog(preview){
  if(preview&&window.catalogRequest&&!location.hash&&innerWidth<=540&&innerHeight<=1060){
    try{paintFirstView(await unpack(preview))}catch{/* The national snapshot is still available. */}
  }
  const [raw,locations]=await Promise.all([readCatalogStream(await window.catalogRequest).catch(()=>null),window.locationsRequest]);
  window.catalogRequest=window.locationsRequest=null;
  if(raw&&locations){
    try{
      const unpackHeader=buffer=>{
        const length=new DataView(buffer).getUint32(0,true);
        const header=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,4,length)));
        return [header,new Uint8Array(buffer,4+length)]
      };
      const [{runs,exceptions,labels,towns,otherLots},keys]=unpackHeader(locations);
      const [{geoVersion,tradeDays,sizes,...catalog},prices]=unpackHeader(raw);
      if(geoVersion!==window.bodaVersions.locations)throw Error('Mixed catalog versions');
      const len=labels.length;
      let src=keys,cursor=0;
      // Decode into compact integer arrays. Only expand prices/areas as the
      // corresponding apartment is created, with no second copy of each column.
      function column(){
        const out=new Uint32Array(len);
        for(let i=0;i<len;i++){
          let value=0,shift=0,c;
          do{
            if(cursor>=src.length||shift>28)throw Error('Invalid catalog');
            c=src[cursor++];value|=(c&127)<<shift;shift+=7
          }while(c>=128);
          out[i]=value
        }
        return out
      }
      const signed=n=>(n>>>1)^-(n&1);
      const size=n=>n<=sizes.length?sizes[n-1]:(n-1-sizes.length)/10000;
      const price=n=>n<=10000?(n-1)*100:n-10001;
      const [key,town,lot,year,dy,dx,quality]=Array.from({length:7},column);
      if(cursor!==keys.length)throw Error('Incomplete location data');
      src=prices;cursor=0;
      const [day,saleM,saleP,count,lease,rentM,rentP,total]=Array.from({length:8},column);
      if(cursor!==src.length||!len||!Array.isArray(otherLots))throw Error('Incomplete catalog');
      const names=catalog.names=new Array(len),lookup=new Map(),districts=new Map();
      let y=0,x=0,k=0,i=0,nextLot=0;
      for(const [code,start,length] of runs){
        let district=districts.get(code);
        if(!district)districts.set(code,district=[]);
        for(let j=0;j<length;j++,i++){
          y+=signed(dy[i]);x+=signed(dx[i]);k+=signed(key[i]);
          names[i]=[code,start+j,k<0?exceptions[-k-1]:code+'-'+k,labels[i],towns[town[i]],lot[i]?String(lot[i]):otherLots[nextLot++],year[i]?2000+signed(year[i]-1):null,y/1e6,x/1e6,quality[i],
            day[i]?[tradeDays[day[i]-1],size(saleM[i]),price(saleP[i]),count[i]-1]:null,
            lease[i]?[tradeDays[lease[i]-1],size(rentM[i]||saleM[i]),price(rentP[i]),total[i]-1]:null];
          const a=names[i];a.id=i;lookup.set(a[2],a);district.push(a)
        }
      }
      if(i!==len||nextLot!==otherLots.length)throw Error('Invalid districts');
      return initCatalog(null,catalog,lookup,districts)
    }catch{/* The original snapshot is also the offline fallback. */}
  }
  const script=document.createElement('script');
  script.src=dataFile('catalog');
  script.onerror=()=>{
    firstView=null;$('#estate').hidden=true;$('#loading').hidden=false;
    $('#loading').textContent='자료를 열지 못했습니다. 연결을 확인한 뒤 새로고침해 주세요.'
  };
  document.body.append(script)
}
async function initCatalog(encoded,preloaded,lookup,districts){
  try{
    meta=preloaded||await unpack(encoded);all=meta.names;byKey=lookup||new Map();byDistrict=districts||new Map();
    let district,code;
    if(!lookup)for(let id=0;id<all.length;id++){
      const a=all[id];a.id=id;byKey.set(a[2],a);
      if(code!==a[0]){
        code=a[0];district=byDistrict.get(code);
        if(!district)byDistrict.set(code,district=[])
      }
      district.push(a)
    }
    integrateFeed();
    favorites=favorites.filter(x=>byKey.has(x));$('#count').textContent=favorites.length||'';
    const pending=firstView;
    firstView=null;
    if(map)map.off('movestart',pendingMove);else createMap();
    const q=new URLSearchParams(location.hash.slice(1));
    state.type=Number(q.get('type')==='rent');
    state.size=q.has('apt')&&q.has('area')?Number(q.get('area')):q.has('band')?Number(q.get('band')):null;
    if(!Number.isInteger(state.size)||state.size<=0||state.size>500)state.size=null;
    state.horizon=['6','12','24'].includes(q.get('outlook'))?monthsF.indexOf(+q.get('outlook')):1;
    chosen=byKey.get(q.get('apt'))||byKey.get('11710-6346')||all[0];
    if(q.has('apt')||q.has('outlook')||q.has('research'))selectApt(chosen,true,false,null,q.has('outlook')?'estimate':q.has('research')?'research':'actual');
    else if(pending){
      if(preloaded&&!pending.moved&&browse.active&&map.getZoom()===13&&browse.pins.size){
        drawBrowse(map.getBounds(),map.getSize(),13,true)
      }else drawMarkers()
    }else startBrowse(q);
    map.on('moveend',drawMarkers);
    if(q.has('value')){
      if(viewTabs.some(([id])=>id===q.get('value')))lab.sort=q.get('value');
      setTab('value')
    }
    if(q.has('match'))setTab('match');
    if(q.has('market'))setTab('market');
    if(q.has('rank')||q.has('future'))setTab(q.has('future')?'future':'rank');
    statsReady();initExplorer(q);if(state.tab==='map')setTimeout(warmNames,250);
    if(browse.active)browseHash();
    if(savedList().some(p=>p.alert))needData(['stats']);
    if(pending){
      if(document.activeElement===$('#query')||$('#query').value){showResults();ensureSearch()}
      pending.action?.()
    }
  }catch(e){console.error(e);$('#loading').hidden=false;$('#loading').textContent='자료를 열 수 없습니다. 최신 Chrome, Edge, Safari로 다시 열어 주세요.'}
}
function setHash(){
  if(state.tab==='match'){try{history.replaceState(null,'','#match=1')}catch{}return}
  if(browse.active)return browseHash();
  const q=new URLSearchParams({apt:chosen[2],type:state.type?'rent':'sale'});
  if(state.size!=null)q.set('area',state.size);
  if(state.tab==='map'&&state.panel==='estimate')q.set('outlook',monthsF[state.horizon]);
  if(state.tab==='market')q.set('market','1');
  if(state.tab==='map'&&state.panel==='research')q.set('research','1');
  if(['rank','future','value'].includes(state.tab))q.set(state.tab,state.tab==='value'?lab.sort:'1');
  try{history.replaceState(null,'','#'+q)}catch{}
}
function setTab(tab){
  if(state.tab==='match'&&tab!=='match')homeSearch?.leave();
  state.tab=tab;hideResults();closePop();
  if(tab==='value')needData(labFiles);
  if(tab==='rank'||tab==='future')needData(tab==='rank'&&meta.feed&&league.live?['rolling']:['stats']);
  $('#service')?.blur();$('#svc').textContent=tab==='dates'?'생활 도구':'부동산';
  $('#dates').hidden=tab!=='dates';$('#estate').hidden=tab==='dates';$('#nav').hidden=tab==='dates';
  $('#workspace').hidden=tab!=='map';$('#dashboard').hidden=!['rank','market','future','value','match'].includes(tab);
  if(tab==='match')openHomes();
  $$('#nav button').forEach(b=>b.classList.toggle('active',b.dataset.do===tab));
  if(tab==='map'){map.invalidateSize();drawFilters();drawMarkers();if(records)renderDetail()}
  if(tab==='market')renderMarket();
  if(tab==='value')renderValue();
  if(tab==='rank'||tab==='future')renderRank();
  if(tab!=='map')$('#dashboard').scrollTop=0;
  if(tab==='dates')renderDates();
  setHash();
}
function center(){
  const zoom=chosen[9]===1||chosen.manual?(map.getSize().x<540?14:15):chosen[9]===2?14:12;
  map.invalidateSize();
  const pt=map.project([chosen[7],chosen[8]],zoom);
  pt.y+=map.getSize().y>420?65:map.getSize().y<270?-36:-19;
  map.setView(map.unproject(pt,zoom),zoom,{animate:false});drawMarkers();
}
async function selectApt(a,initial=false,keepFilters=false,band=null,panel='actual'){
  if(!a)return;
  exitBrowse(keepFilters);
  if(!initial){shops.active=false;pauseScope();revealMap(true)}
  const token=++version;chosen=a;records=null;
  $('#query').value='';$('#clear').hidden=true;hideResults();
  if(!initial){state.size=band;if(!keepFilters)state.budget=state.age=state.area=0}
  state.panel=panel;
  if(panel==='estimate'||panel==='research')state.type=0;
  if(state.type||!keepFilters&&state.metric==='forecast')state.metric='price';
  if(panel==='estimate')state.metric='forecast';
  if(panel!=='actual'&&narrowScreen.matches)layout('detail');
  state.limit=8;
  if(panel==='actual'&&!summary(a)&&a[11-state.type]&&!keepFilters){state.type=1-state.type;toast(kind()+' 거래가 있는 단지입니다.')}
  state.period=Math.min(state.period,state.type?12:36);
  $('#detail').innerHTML='<p class="blank">거래 내역을 불러오는 중입니다.</p>';
  if(panel==='estimate'||panel==='research')requestOutlook();
  else if(state.size!=null)requestBand(state.size);
  setTab('map');center();
  try{
    const data=await requestArea(a[0]);if(token!==version)return;
    records=data[a[1]].map((rows,t)=>[...(newRows(a,t)),...rows]);
    renderDetail();drawMarkers();$('#detail').scrollTop=0;
  }catch(e){if(token!==version)return;console.error(e);$('#detail').innerHTML='<p class="blank">거래 자료를 열지 못했습니다. 연결 상태를 확인해 주세요.</p><button data-apt="'+a.id+'">다시 시도</button>'}
}
function seg(opts,selected,action){
  return '<div class="seg">'+opts.map(([k,l])=>'<button data-'+action+'="'+k+'" aria-pressed="'+(k===selected)+'" class="'+(k===selected?'on':'')+'">'+l+'</button>').join('')+'</div>'
}
const tradeSwitch=()=>seg([[0,'매매'],[1,'전세']],state.type,'type');
function drawFilters(){
  const options=[['budget',['가격 전체','3억 이하','3억 초과 ~ 6억','6억 초과 ~ 10억','10억 초과 ~ 20억','20억 초과']],['area',['면적 전체','60㎡ 미만','60 ~ 85㎡ 미만','85 ~ 115㎡ 미만','115㎡ 이상']],['age',['준공 전체','5년 이내','10년 이내','20년 이내','20년 초과']]];
  const compact={budget:['가격','3억↓','3~6억','6~10억','10~20억','20억↑'],area:['면적','60 미만','60~85','85~115','115 이상'],age:['준공','5년↓','10년↓','20년↓','20년↑']};
  $('#filters').innerHTML=tradeSwitch()+options.map(([k,choices])=>'<label class="drop '+(state[k]?'filteron':'')+'" title="'+choices[state[k]]+'"><span data-short="'+compact[k][state[k]]+'">'+choices[state[k]]+'</span>'+icon('down',15)+'<select aria-label="'+choices[0]+'" data-filter="'+k+'">'+choices.map((v,i)=>'<option value="'+i+'" '+(state[k]===i?'selected':'')+'>'+v+'</option>').join('')+'</select></label>').join('')+'<button class="reset" title="지도 필터 초기화" aria-label="지도 필터 초기화" data-do="reset">'+icon('refresh')+'</button>';
  $('#workspace').dataset.deal=state.type?'rent':'sale';
  if(browse.active)browseFilters();
  $('#mode').innerHTML=seg([['price','실거래가'],['vol','거래량'],...(!state.type&&!browse.active?[['forecast',periodsF[state.horizon]+' 전망']]:[])],state.metric,'metric')+(state.metric==='forecast'?seg(periodsF.map((v,i)=>[i,v]),state.horizon,'map-h'):'');
}
function filtered(a,r=pinSummary(a)){
  if(!r)return false;
  const age=Number(meta.months.at(-1).slice(0,4))-a[6],price=r[2],size=r[1];
  if(state.budget&&state.budget!==1+[30000,60000,100000,200000].filter(n=>price>n).length)return false;
  if(state.area&&state.area!==1+[60,85,115].filter(n=>size>=n).length)return false;
  if(state.age&&(!a[6]||![true,age<=5,age<=10,age<=20,age>20][state.age]))return false;
  return true
}
function drawMarkers(){
  if(!map||!chosen||!map.getZoom()||state.tab!=='map')return;
  marks.clearLayers();drawContext();drawShops();if(reach.active){paintScope();return}
  const zoom=map.getZoom(),bounds=map.getBounds(),size=map.getSize(),used=[];
  if(browse.active&&zoom>11)return drawBrowse(bounds,size,zoom);
  const vol=state.metric==='vol',predict=state.metric==='forecast';
  const dot=(p,html,cls,tip,act,house=null)=>{
    const point=map.latLngToContainerPoint(p);
    const w=house?78:104,h=house?81:52;
    if(point.x<w/2||point.x>size.x-w/2||point.y<(cls.includes('selected')?65:size.y<260?82:118)||point.y>size.y-14)return false;
    if(house&&!cls.includes('selected')&&point.x<375&&point.y<(narrowScreen.matches?151:179))return false;
    if(!cls.includes('selected')&&((point.x>size.x-92&&point.y>size.y-210)||(point.x<277&&point.y>size.y-95)))return false;
    if(used.some(v=>Math.abs(point.x-v.x)<(v.w+w)/2+6&&Math.abs(point.y-v.y)<(v.h+h)/2+8))return false;
    point.w=w;point.h=h;
    used.push(point);
    const pin=L.divIcon({className:(house?'house ':'pin ')+cls,iconSize:[w,h],iconAnchor:[w/2,house?64:57],html});
    const marker=L.marker(p,{icon:pin,keyboard:true,riseOnHover:true,zIndexOffset:cls.includes('selected')?2000:0}).on('click',act).addTo(marks);
    if(house)bindAptTip(marker,house,tip,cls.includes('selected')?91:65,17);
    else{
      marker.getElement()?.setAttribute('aria-label',tip);
      marker.bindTooltip(esc(tip),{direction:'top',offset:[0,-68],opacity:1});
    }
    return true
  };
  if(zoom<=11&&!shops.active){
    const groups=new Map();
    for(const [code,rows] of byDistrict){
      const [s,n,y,x]=meta.places[code],key=zoom<=9?s:code;
      if(!groups.has(key))groups.set(key,{s,n:zoom<=9?s:n.split(' ').at(-1),y:0,x:0,len:0,count:0,codes:[]});
      const g=groups.get(key);g.x+=x;g.y+=y;g.len++;g.codes.push(code);
      for(const a of rows)if(filtered(a))g.count+=pinSummary(a)[3];
    }
    const visible=[];
    for(const g of [...groups.values()].sort((a,b)=>b.count-a.count)){
      const ll=[g.y/g.len,g.x/g.len];
      if(g.count&&bounds.contains(ll))visible.push({...g,ll});
      if(g.count&&bounds.contains(ll))dot(ll,'<small>'+esc(g.n)+'</small><b>'+num(g.count)+'건</b>','region',g.n+' 12개월 '+kind()+' 거래량',()=>map.setView(ll,zoom<=9?11:13));
    }
    if(browse.active)showRegions(visible,zoom);
  }else{
    const west=bounds.getWest(),east=bounds.getEast(),north=bounds.getNorth(),south=bounds.getSouth();
    const within=a=>(a[9]===1||a.manual)&&a[7]>=south&&a[7]<=north&&a[8]>=west&&a[8]<=east&&filtered(a);
    const candidates=(shops.active?[]:layerMode?[chosen]:all).filter(within).sort((a,b)=>volume(b)-volume(a));
    if(bounds.contains([chosen[7],chosen[8]])&&chosen[9]!==1&&!chosen.manual){
      const ll=[chosen[7],chosen[8]];
      L.circle(ll,{radius:chosen[9]===2?650:2400,weight:1.8,dashArray:'7 5',fillOpacity:.07,color:'#3564f5'}).addTo(marks);
      dot(ll,'<small>'+esc(chosen[9]===2?chosen[4]:meta.places[chosen[0]][1])+'</small><b>대략 위치</b>','rough','행정구역 중심',()=>searchFor(region(chosen)+(chosen[9]===2?' '+chosen[4]:'')));
    }
    if(within(chosen)&&!shops.active){candidates.splice(candidates.indexOf(chosen),1);candidates.unshift(chosen)}
    for(const a of candidates){
      const pin=housePin(a,vol,predict);
      const act=()=>selectApt(a,false,true,pin.band,predict?'estimate':'actual');
      const placed=dot([a[7],a[8]],pin.html,(chosen===a?'selected ':'')+pin.cls,pin.hint,act,a);
      if(!placed&&a!==chosen&&zoom>=14){
        const point=map.latLngToContainerPoint([a[7],a[8]]);
        if(used.some(v=>Math.abs(v.x-point.x)<42&&Math.abs(v.y-point.y)<41))continue;
        const mini=L.divIcon({className:'minihome',iconSize:[21,21],iconAnchor:[10,11],html:miniHouse});
        const dotMarker=L.marker([a[7],a[8]],{icon:mini,keyboard:false,zIndexOffset:-1500}).on('click',act).addTo(marks);
        bindAptTip(dotMarker,a,pin.hint,11,10);
      }
    }
    if(zoom<=14&&!predict&&!layerMode&&!shops.active){
      const districts=new Map();
      for(const a of all){
        if(a[9]===1||a.manual||!bounds.contains([a[7],a[8]])||!filtered(a))continue;
        const key=a[0]+(a[9]===2?' '+a[4]:'');
        if(!districts.has(key))districts.set(key,[]);
        districts.get(key).push(a)
      }
      for(const rows of [...districts.values()].sort((a,b)=>b.length-a.length)){
        const a=rows[0],zone=a[9]===2?a[4]:meta.places[a[0]][1];
        dot([a[7],a[8]],'<small>'+esc(zone)+'</small><b>단지 '+rows.length+'곳</b>','rough','단지 좌표 미확인 · '+zone+' 목록',()=>pop(zone+' · 위치 미확인 단지',rows.sort((a,b)=>volume(b)-volume(a)).map(a=>aptButton(a)).join('')));
      }
    }
  }
  const basis=state.size==null?(predict?'대표 면적':'전체 면적'):bandName(state.size);
  const busy=predict?!outlookData():state.size!=null&&!bandReady(state.size);
  const note=busy?(failedFiles.has(predict?'outlook':'stats')?'자료 오류 · 다시 시도해 주세요':'지도 가격을 불러오는 중…'):zoom<=11?basis+' 지역별 12개월 거래량':predict?basis+' · 6개월 중앙값 대비 전망':(vol?'':'최근 1건 · ')+basis+' 12개월 거래량';
  $('#mapnote').innerHTML=esc(note)+'<span> · '+(predict||!meta.feed?asOf()+'까지':ym(meta.feed.months.at(-1))+' 집계 중'+(meta.feed.skipped.length?' · 일부 지역 제외':''))+'</span>';
}
function hideResults(){$('#results').hidden=true;searchIndex=-1}
function indexName(a){
  if(a.text)return a.text;
  const w=clean(addr(a)),n=clean(a[3]);a.titleKey=n;
  return a.text=[n,w,w.replace(/[시구동읍면군]/g,''),clean(a[4]+a[3]),clean(a[4].replace(/[동리]$/,'')+a[3]),n.replaceAll('아파트',''),clean(region(a)+a[4]+a[3])].join(' ')
}
function warmNames(i=0){
  if(state.tab!=='map')return;
  const end=Math.min(i+650,all.length);
  for(;i<end;i++)indexName(all[i]);
  if(i<all.length)(window.requestIdleCallback||setTimeout)(()=>warmNames(i))
}
function showResults(){
  if(!all)return;
  if(firstView){
    firstView.action=null;
    $('#results').innerHTML='<p class="blank">전국 단지 검색 준비 중…</p>';
    $('#results').hidden=false;return
  }
  const val=$('#query').value.trim(),words=val.split(/\s+/).map(clean).filter(Boolean);
  $('#clear').hidden=!val;
  const q=clean(val),panel=$('#results');
  const match=all.filter(a=>words.every(w=>indexName(a).includes(w)));
  match.sort((a,b)=>(b.titleKey===q?1:0)-(a.titleKey===q?1:0)||volume(b)-volume(a));
  let html='<div class="listTitle">'+(q?'단지 '+num(match.length)+'곳 · '+kind()+' 거래량순':'최근 12개월 '+kind()+' 거래가 많은 단지')+'</div>';
  if(!q)html+='<div class="suggest">'+['병점역아이파크캐슬','잠실엘스','만세구','헬리오시티','해운대구'].map(x=>'<button data-q="'+x+'">'+x+'</button>').join('')+'</div>';
  panel.innerHTML=regionResult(q,match)+placeResults(val)+html+match.slice(0,80).map(a=>aptButton(a)).join('')+(!match.length?'<p class="blank">일치하는 단지가 없습니다.<br>동 이름이나 단지명 일부로 검색해 보세요.</p>':match.length>80?'<p class="blank">상위 80곳입니다. 지역을 함께 입력해 보세요.</p>':'');
  panel.hidden=false;panel.scrollTop=0;searchIndex=-1
}
$('#query').oninput=showResults;$('#query').onfocus=showResults;
$('#query').onkeydown=e=>{
  if(e.key==='Escape'){hideResults();$('#query').blur();return}
  const list=$$('#results [data-zone],#results [data-rplace],#results [data-apt]');
  if(e.key.startsWith('Arrow')&&['ArrowUp','ArrowDown'].includes(e.key)&&list.length){
    e.preventDefault();searchIndex=Math.max(0,Math.min(list.length-1,searchIndex+(e.key==='ArrowUp'?-1:1)));
    list.forEach((b,i)=>b.classList.toggle('highlight',i===searchIndex));list[searchIndex].scrollIntoView({block:'nearest'})
  }
};
$('#finder').onsubmit=async e=>{
  e.preventDefault();
  if(firstView){waitForCatalog(()=>$('#finder').requestSubmit());return}
  const value=$('#query').value;
  if(value&&searchIndex===-1&&!placesIndex.length)await ensureSearch();
  if($('#results').hidden||$('#query').value!==value)return;
  $('#query').blur();$$('#results [data-zone],#results [data-rplace],#results [data-apt]')[Math.max(0,searchIndex)]?.click()};
document.addEventListener('keydown',e=>{if(e.key==='/'&&state.tab==='map'&&!$('#popup').open&&e.target.tagName!=='INPUT'){e.preventDefault();$('#query').focus()}});
document.addEventListener('pointerdown',e=>{if(!e.target.closest('#searchbox'))hideResults()});

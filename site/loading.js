'use strict';
// Full and single-file offline copies still load their own data scripts.
const staged=!!window.bodaVersions?.lookup;
const labFiles=['stats','peers','context','atlas'];
const scopeFiles={homes:['stats','atlas','context'],compare:['stats','atlas','context'],plans:['atlas','context'],apply:['linked','noticePoints']};
const unpacking=new Map(),requestsInFlight=new Map(),received=new Set(),failedFiles=new Set();
let lookup;
async function initLookup(b){
  lookup=await unpack(b);
  syncExplorer()
}
if(staged){
  for(const name of [...labFiles,'rolling','lookup','linked','noticePoints','outlook','series']){
    const key='init'+name[0].toUpperCase()+name.slice(1),init=window[key];
    // Dynamic script onload only signals that decoding started.
    window[key]=encoded=>{
      const task=init(encoded);
      unpacking.set(name,task);
      task.catch(()=>{});
      return task
    }
  }
}
function fetchData(name){
  if(requestsInFlight.has(name))return requestsInFlight.get(name);
  failedFiles.delete(name);
  const task=loadPack(name).then(async()=>{
    if(!unpacking.has(name))throw Error('Missing snapshot '+name);
    await unpacking.get(name);
    const ok={lookup,stats:byBand,rolling,atlas,peers:peerDB,context:contextDB,linked:linked.home.date,noticePoints,outlook:outlookData(),series:weeklyShapes};
    if(!ok[name])throw Error('Invalid snapshot '+name);
    received.add(name)
  }).catch(e=>{
    failedFiles.add(name);packs.delete(name);requestsInFlight.delete(name);
    if(name==='rolling')rollingError();
    console.warn('자료를 불러오지 못했습니다.',name);
    throw e
  }).finally(()=>unpacking.delete(name));
  requestsInFlight.set(name,task);
  return task
}
function needData(names){
  if(!staged)return Promise.resolve(true);
  return Promise.all(names.map(fetchData)).then(()=>true,()=>{
    if(state.tab==='rank'||state.tab==='future')renderRank();
    if(state.tab==='value')renderValue();
    if(state.tab==='map'&&state.panel!=='actual'&&records)renderDetail();
    if(browse.active&&state.size!=null)drawMarkers();
    toast('자료를 열지 못했습니다. 연결을 확인한 뒤 다시 시도해 주세요.');
    return false
  })
}
const isWaiting=names=>staged&&names.some(k=>!received.has(k));
function dataStatus(names,retry='retryScope'){
  const error=names.some(k=>failedFiles.has(k));
  return '<div class="blank" role="status">'+(error?'자료를 열지 못했습니다.<br><button class="primary" data-do="'+retry+'">다시 시도</button>':'선택한 자료를 불러오는 중…')+'</div>'
}
function prepareScope(){
  const tab=reach.tab,files=scopeFiles[tab]||[];
  if(tab==='travel')ensureSearch();
  if(!isWaiting(files))return;
  reach.markers=[];
  needData(files).then(ok=>{
    if(!reach.active||reach.tab!==tab)return;
    renderScope();
    if(ok&&tab==='apply'&&!reach.kw&&!reach.notice)fitNotices()
  })
}
commands.retrySeries=()=>renderMarket();
commands.retryAnalysis=()=>{
  if(state.tab==='map'&&(state.panel==='estimate'||state.panel==='research'&&districtMarket(chosen))&&!outlookData()){
    needData(['outlook']);renderDetail();return
  }
  const files=state.tab==='value'||state.panel==='research'&&state.tab==='map'?labFiles:['stats'];
  statsFailed=labFailed=false;
  needData(files);
  if(state.tab==='map')renderDetail();else renderRank()
};
commands.retryScope=()=>{prepareScope();renderScope()};
async function withDialog(files,show){
  if(!isWaiting(files))return show();
  pop('자료 준비','<div class="blank" role="status" id="pendingDialog">자료를 불러오는 중…</div>');
  const el=$('#pendingDialog'),success=await needData(files);
  if(!el.isConnected||!$('#popup').open)return;
  if(success)show();
  else{
    el.innerHTML='자료를 열지 못했습니다.<br><button class="primary">다시 시도</button>';
    el.querySelector('button').onclick=()=>withDialog(files,show)
  }
}
for(const [key,files] of Object.entries({layers:['context']})){
  const show=commands[key];
  commands[key]=()=>withDialog(files,show)
}
commands.versus=()=>loadComparison();
commands.addCurrent=()=>{
  const row=chosen.card?.rank?.filter(r=>r[0]===state.type).sort((a,b)=>b[3][0]-a[3][0])[0];
  const b=state.size??activeRow(chosen)?.[2]??row?.[1]??-1;
  if(!compareSet.some(r=>r[0]===chosen.id&&r[1]===b)&&compareSet.length<4)compareToggle(chosen.id,b);
  loadComparison()
};
function ensureSearch(){
  if(firstView)return Promise.resolve(false);
  if(!staged||placesIndex.length)return Promise.resolve(true);
  return needData(['lookup'])
}
$('#query').addEventListener('focus',ensureSearch);

const narrowScreen=matchMedia('(max-width:760px)');
function layout(mode){
  const workspace=$('#workspace');
  workspace.dataset.view=mode;
  for(const button of $$('#display button'))button.setAttribute('aria-pressed',button.dataset.layout===mode);
  if(map&&state.tab==='map'&&mode!=='detail'){
    map.invalidateSize({animate:false});drawMarkers()
  }
}
function revealMap(andList=false){
  if(!narrowScreen.matches)return;
  const view=$('#workspace').dataset.view;
  if(matchMedia('(max-height:510px)').matches){
    layout(andList?'detail':'map');return
  }
  if(view==='detail'||view==='map'&&andList)layout('both')
}
$('#display').onclick=e=>{
  const key=e.target.closest('button')?.dataset.layout;
  if(key)layout(key)
};
narrowScreen.addEventListener('change',()=>layout('both'));


// Area selection and notice comparisons reuse the same, small price table.
const bandRows=new Map(),bandTasks=new Map();
function bandReady(b){
  return !!byBand||bandRows.has(b)||staged&&!window.bodaVersions['bands/'+b]
}
function initBand(b,encoded){
  const task=unpack(encoded).then(([rows,latest])=>{
    const dict=new Map();
    dict.latest=latest;
    for(const [id,t,day,size,price,year,six] of rows)dict.set(id*2+t,{day,size,price,year,six});
    return dict
  });
  bandTasks.set(b,task);
  task.catch(()=>{})
}
function requestBand(b){
  const file='bands/'+b;
  if(!staged||bandReady(b)||packs.has(file))return;
  loadPack(file).then(async()=>{
    const rows=await bandTasks.get(b);
    if(!rows)throw Error('Missing area data');
    bandRows.set(b,rows);
    for(const key of bandRows.keys()){
      if(bandRows.size<=6)break;
      if(key!==state.size&&key!==b){
        bandRows.delete(key);packs.delete('bands/'+key)
      }
    }
    if(state.size===b&&!byBand)drawMarkers();
    if(reach.active&&reach.tab==='apply'&&reach.notice)renderScope()
  }).catch(()=>{
    packs.delete(file);
    if(!byBand&&!failedFiles.has('stats'))needData(['stats'])
  }).finally(()=>bandTasks.delete(b))
}
function aroundNotice(o,b){
  if(byBand)return nearbyHomes(o,{rad:2000,period:7,min:3,band:b,sort:'dist'});
  const result=[];
  for(const [key,row] of bandRows.get(b)||[]){
    if(row.six?.[0]>=3){
      const a=all[key>>1];
      if((a[9]===1||a.manual)&&gap(o.pos,a.slice(7,9))<=2000)result.push({mid:row.six[1]})
    }
  }
  return result
}

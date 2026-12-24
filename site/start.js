// Included only by release.py. The code and CSS are immutable build artifacts.
// Require the build's integrity tag before the browser can execute any byte.
window.startBoda=(()=>{
  const v=window.bodaVersions;
  const supported=location.protocol.startsWith('http')&&window.isSecureContext&&
    typeof DecompressionStream==='function'&&'integrity' in Request.prototype;
  const shell=supported?new Promise(resolve=>{
    const el=document.createElement('script');
    el.async=true;el.fetchPriority='high';el.integrity='sha256-'+v.shellHash;
    el.src='assets/app.js?v='+v.shell;
    window.bodaApp=s=>{delete window.bodaApp;resolve(s)};
    el.onerror=el.onload=()=>{delete window.bodaApp;el.remove();resolve(null)};
    document.head.append(el)
  }):Promise.resolve(null);
  // Do not retain the encoded string through the global promise.
  window.bodaShellReady=shell.then(()=>undefined);
  const packed=shell.then(async content=>{
    if(!content)return null;
    const raw=atob(content),bytesIn=new Uint8Array(raw.length);
    for(let i=0;i<raw.length;i++)bytesIn[i]=raw.charCodeAt(i);
    const stream=new Blob([bytesIn]).stream();
    const bytes=await new Response(stream.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    const boundary=4+new DataView(bytes).getUint32(0,true);
    if(boundary<=4||boundary>=bytes.byteLength)throw Error('Incomplete application');
    return {css:new TextDecoder().decode(new Uint8Array(bytes,4,boundary-4)),
      js:new TextDecoder().decode(new Uint8Array(bytes,boundary))}
  }).catch(()=>null);
  function script(src){
    return new Promise((resolve,reject)=>{
      const el=document.createElement('script');
      el.src=src;el.onload=resolve;el.onerror=reject;document.body.append(el)
    })
  }
  function style(href){
    return new Promise((resolve,reject)=>{
      const el=document.createElement('link');
      el.rel='stylesheet';el.href=href;el.onload=resolve;el.onerror=reject;document.head.append(el)
    })
  }
  async function start(){
    const data=await packed;
    if(data){
      const el=document.createElement('style');
      el.textContent=data.css;document.head.append(el);
      const code=document.createElement('script');
      code.textContent=data.js;document.body.append(code);code.remove();
      if(typeof window.openCatalog==='function')return;
      el.remove()
    }
    // Local files, missing compression support, or a failed integrity check.
    await Promise.all([style('boda.bundle.css?v='+v.styles),script('boda.bundle.js?v='+v.code)])
  }
  return async preview=>{
    try{
      await start();
      document.getElementById('bootStyle').remove();
      await openCatalog(preview)
    }catch{
      document.getElementById('loading').textContent='자료를 열지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요.'
    }
  }
})();

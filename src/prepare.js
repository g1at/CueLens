const $=id=>document.getElementById(id);
async function unpack(id,mime) {
  const val=$('bin-'+id).textContent;
  const compressed=Uint8Array.fromBase64?Uint8Array.fromBase64(val):Uint8Array.from(atob(val),v=>v.charCodeAt(0));
  const ds=new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip'));
  const out=await new Response(ds).arrayBuffer();
  return mime?URL.createObjectURL(new Blob([out],{type:mime})):new Uint8Array(out);
}
let assets;
function prepare(){
  return assets??=Promise.all([unpack('sdk'),unpack('js'),unpack('wasm')])
    .then(([sdk,js,wasm])=>({wasm,worker:URL.createObjectURL(new Blob(['var exports={};(function(exports){\n',sdk,'\n})(exports);\n',js,'\n', $('engine').textContent],{type:'text/javascript'}))}));
}
async function loadWorker(kind,receive,fail){
  const [paths,buffer]=await Promise.all([prepare(),unpack(kind)]);
  return new Promise((resolve,reject)=>{
    const w=new Worker(paths.worker);
    let loaded=false;
    function error(msg){w.terminate();clearTimeout(timer);if(loaded)fail(msg);else reject(new Error(msg))}
    const timer=setTimeout(()=>error('加载模型超时'),30000);
    w.onerror=e=>error(e.message||'后台计算失败');
    w.onmessage=({data:d})=>{
      if(d.error){error(d.error);return}
      if(d.ready){clearTimeout(timer);loaded=true;resolve({worker:w,...d})}
      else receive(d);
    };
    w.postMessage({kind,...paths,buffer},[buffer.buffer]);
  });
}

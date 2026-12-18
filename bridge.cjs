'use strict';
// Optional loopback-only companion. No file server, no store, no media endpoint.
// The browser selects a configured service id, never a destination or API key.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const crypto=require('node:crypto'),assert=require('node:assert/strict');
const TYPES=['responses','chat','features','local'];
const MODEL=/^[A-Za-z0-9][A-Za-z0-9_./:-]{0,127}$/;
const official='https://api.openai.com/v1/responses';
const tags=['closer_true','closer_false','insufficient'];
const fields=['faceMove','gaze','bodyMove','arm','pitchHz','pitchDelta','toneSlope','volume','quiet'];
const rule='你是实验数据复核助手。数据来自一个以印尼语受控陈述为标签的小型分类实验。只按本窗口给出的模型读数和同档标签统计判断偏向，不推测人的诚实、意图、情绪或是否说谎。不能把比较当作独立证据。class 为 closer_true、closer_false 或 insufficient。若同档数量不足 30，模型输出在 0.35 至 0.65 之间，或者同档实际比例和模型方向不一致，则为 insufficient。note 用中文简述一项实际数值与局限，最多 70 字，不要写对人的结论。只返回包含 class 和 note 的 JSON 对象。';
const schema={type:'object',properties:{class:{type:'string',enum:tags},note:{type:'string'}},additionalProperties:false,required:['class','note']};
function problem(message,status=400){return Object.assign(new Error(message),{safe:message,codeHTTP:status})}
function config(list,env){
  const out=new Map();
  for(const p of list){
    assert.ok(/^[a-z][a-z0-9_-]{0,29}$/.test(p.id)&&!out.has(p.id)&&TYPES.includes(p.protocol));
    assert.ok(typeof p.name==='string'&&p.name.length<=60&&typeof p.model==='string'&&MODEL.test(p.model));
    const service={id:p.id,name:p.name,protocol:p.protocol,model:p.model,host:'本机独立复算',ready:true};
    let url,key;
    if(p.protocol!=='local'){
      url=new URL(p.url);
      assert.ok(!url.username&&!url.password&&!url.search&&!url.hash,'Do not put secrets in the URL');
      assert.ok(url.protocol==='https:'||url.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(url.hostname),'Use HTTPS or local loopback');
      service.host=url.host;
      if(p.keyEnv){
        assert.ok(p.keyEnv==='OPENAI_API_KEY'?url.href===official&&p.protocol==='responses':/^GUANWEI_[A-Z0-9_]+_KEY$/.test(p.keyEnv),'Use an endpoint-specific key');
        key=env[p.keyEnv]?.trim();
        service.ready=!!key;service.env=p.keyEnv;
      }
    }
    out.set(p.id,{service,url,key});
  }
  return out;
}
function bounded(x,lo,hi){
  if(!Number.isFinite(x)||x<lo||x>hi)throw problem('特征数值超出允许范围');
  return x;
}
function sanitize(input,models){
  const k=input.kind;
  if(typeof k!=='string'||!Object.hasOwn(models,k))throw problem('缺少对应的本机模型');
  const model=models[k],features={};
  for(const name of model.keys)features[name]=bounded(input.features?.[name],-100,100);
  const summary={};
  for(const key of fields){
    const v=input.signals?.[key];
    if(v!=null)summary[key]=bounded(v,-10000,10000);
  }
  const prob=bounded(input.local,0,1);
  const bin=model.metrics.bins.find(b=>b.bin===Math.min(9,Math.floor(prob*10)));
  return {schema:'guanwei/1',kind:k,seconds:bounded(input.seconds,0,8.01),features,signals:summary,
    reference:{experimentScore:prob,source:'ID',model:model.engine,binCount:bin?.n||0,observed:bin?.observed??null,
      newQuestionAccuracy:model.nested.newQuestions.accuracy}};
}
function reference(data,models){
  const m=models[data.kind];
  let z=m.bias;
  m.keys.forEach((key,i)=>{z+=Math.max(-3,Math.min(3,(data.features[key]-m.mean[i])/m.sd[i]))*m.weights[i]});
  return {probability:1/(1+Math.exp(-z)),note:'本机接口用旧版回归独立复算同一窗口，未连接云服务。'};
}
function requestBody(protocol,model,data){
  if(protocol==='features'){
    // An independent classifier gets features only, not the local score.
    const {reference:omit,...clean}=data;
    return {model,...clean};
  }
  const input=JSON.stringify(data);
  if(protocol==='responses')return {model,store:false,instructions:rule,input,max_output_tokens:450,
    text:{format:{type:'json_schema',name:'signal_review',strict:true,schema}}};
  return {model,messages:[{role:'system',content:rule},{role:'user',content:input}],
    response_format:{type:'json_object'},max_tokens:400};
}
function interpret(protocol,reply,data){
  const clean=s=>typeof s==='string'?s.replace(/[\u0000-\u001F\u007F]/g,' ').trim().slice(0,180):'';
  if(protocol==='features'){
    if(!Number.isFinite(reply?.probability)||reply.probability<0||reply.probability>1)throw problem('分类接口必须返回 0 至 1 的 probability',502);
    return {probability:reply.probability,note:clean(reply.note)||'独立分类器输出，未经本地数据验证。'};
  }
  let result;
  try{
    if(protocol==='responses'){
      if(reply.status!=='completed')throw Error();
      const content=reply.output.filter(x=>x.type==='message').flatMap(x=>x.content||[]);
      if(content.some(x=>x.type==='refusal'))throw Error();
      result=JSON.parse(content.filter(x=>x.type==='output_text').map(x=>x.text).join(''));
    }else{
      const one=reply.choices[0];
      if(one.finish_reason&&one.finish_reason!=='stop')throw Error();
      result=JSON.parse(one.message.content);
    }
    if(!tags.includes(result.class)||!clean(result.note))throw Error();
  }catch{throw problem('模型未返回完整复核结果或拒绝回答',502)}
  const r=data.reference;
  const supported=r.binCount>=30&&Number.isFinite(r.observed)&&(
    (result.class==='closer_false'&&r.experimentScore>.65&&r.observed>.5)||
    (result.class==='closer_true'&&r.experimentScore<.35&&r.observed<.5));
  if(result.class!=='insufficient'&&!supported)return {class:'insufficient',note:'样本支持或模型方向不足，已忽略方向性结论。'};
  return {class:result.class,note:clean(result.note)};
}
async function consume(stream,limit){
  let size=0;const parts=[];
  for await(const chunk of stream){
    if((size+=chunk.length)>limit)throw problem('消息过长');
    parts.push(chunk);
  }
  try{return JSON.parse(Buffer.concat(parts).toString('utf8'))}
  catch{throw problem('JSON 格式错误')}
}
async function invoke(entry,model,data,signal,models,fetchFn=fetch){
  const {key,service,url}=entry;
  if(!service.ready)throw problem('服务端尚未设置密钥');
  if(service.protocol==='local')return reference(data,models);
  const headers={'Content-Type':'application/json'};
  if(key)headers.Authorization='Bearer '+key;
  let res;
  try{
    res=await fetchFn(url,{method:'POST',signal,headers,redirect:'error',
      body:JSON.stringify(requestBody(service.protocol,model,data))});
  }catch{throw problem(signal.aborted?'接口超时或已取消':'连接模型服务失败，请检查地址及网络',502)}
  if(!res.ok){
    await res.body?.cancel().catch(()=>{});
    const note=({401:'密钥无效',403:'服务拒绝请求',404:'检查服务地址或模型名',429:'请求频率或额度受限',400:'模型不支持请求参数'})[res.status]||'服务暂不可用';
    throw problem('接口返回 '+res.status+' · '+note,502);
  }
  return interpret(service.protocol,await consume(res.body,131072),data);
}
async function start({file,providers,env=process.env,port=0,fetchFn=fetch}){
  const entries=config(providers,env);
  const source=fs.readFileSync(file,'utf8');
  const marker='const trained=',a=source.indexOf(marker),b=source.indexOf(';',a);
  assert.ok(a>0&&b>a&&source.includes('<!--BRIDGE-->'),'Use a version 4 release');
  const models=JSON.parse(source.slice(a+marker.length,b));
  const services=Array.from(entries.values(),v=>v.service);
  const token=crypto.randomBytes(24).toString('hex');
  const info=encodeURIComponent(JSON.stringify({token,services}));
  const page=Buffer.from(source.replace('<!--BRIDGE-->','<meta name="gw-bridge" content="'+info+'">')
    .replace('connect-src blob:;',"connect-src blob: 'self';"));
  let origin,busy=false,previous=-1e12;
  const server=http.createServer(async(req,res)=>{
    const send=(status,value)=>{
      if(res.destroyed)return;
      res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
      res.end(JSON.stringify(value));
    };
    res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('X-Frame-Options','DENY');res.setHeader('Referrer-Policy','no-referrer');
    if('http://'+req.headers.host!==origin)return send(403,{error:'仅限本机使用'});
    if(req.url==='/'&&req.method==='GET'){
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Content-Length':page.length});return res.end(page);
    }
    if(req.url==='/favicon.ico'){res.writeHead(204);return res.end()}
    if(req.url!=='/api/review'||req.method!=='POST')return send(404,{});
    if(req.headers.origin!==origin||req.headers['x-guanwei']!==token||req.headers['content-type']!=='application/json')
      return send(403,{error:'请从本机启动页打开'});
    let locked=false;
    try{
      const body=await consume(req,16384);
      if(body?.consent!==true)throw problem('请先同意发送数值特征');
      const e=entries.get(body.provider);
      if(!e||typeof body.model!=='string'||!MODEL.test(body.model))throw problem('模型配置无效');
      const data=sanitize(body.data,models);
      if(busy||Date.now()-previous<1200)throw problem('已有请求或操作过快',429);
      locked=busy=true;previous=Date.now();
      const controller=new AbortController();
      res.once('close',()=>controller.abort());
      const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(12000)]);
      const result=await invoke(e,body.model,data,signal,models,fetchFn);
      send(200,result);
    }catch(error){
      send(error.codeHTTP||502,{error:error.safe||'接口暂时不可用，本机分析继续'});
    }finally{if(locked)busy=false}
  });
  server.requestTimeout=16000;
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve)});
  origin='http://127.0.0.1:'+server.address().port;
  return {origin,server};
}
module.exports={start,config,requestBody,interpret,sanitize,invoke};
if(require.main===module)(async()=>{
  const name='CueLens.html';
  const file=[path.join(__dirname,name),path.join(__dirname,'..',name)].find(f=>fs.existsSync(f));
  if(!file)throw Error('找不到 '+name+'，请保持原文件名和目录结构。');
  const providers=JSON.parse(fs.readFileSync(path.join(__dirname,'providers.json'),'utf8').replace(/^\uFEFF/,''));
  const env={...process.env};
  if(process.argv.includes('--prompt')&&process.stdin.isTTY&&!env.OPENAI_API_KEY){
    const {Writable}=require('node:stream');
    const sink=new Writable({write(chunk,encoding,cb){cb()}});
    const rl=require('node:readline/promises').createInterface({input:process.stdin,output:sink,terminal:true,historySize:0});
    console.log('可选。仅使用本机模型或其他服务时直接按 Enter。');
    console.log('如需使用 OpenAI，请输入自己的 API 密钥，输入内容不回显，仅本次有效。');
    rl.on('SIGINT',()=>process.exit(0));
    try{env.OPENAI_API_KEY=(await rl.question('')).trim()}finally{rl.close()}
  }
  const {origin,server}=await start({file,providers,env});
  console.log('CueLens模型接口已就绪。浏览器打开 '+origin+' 。按 Ctrl+C 停止。');
  console.log('默认仅在本机处理。需在页面选择模型并明确启用后才会发出请求。');
  if(process.argv.includes('--open')&&process.platform==='win32'){
    const browserEnv={...process.env};
    for(const entry of providers)if(entry.keyEnv)delete browserEnv[entry.keyEnv];
    const p=require('node:child_process').spawn('rundll32.exe',['url.dll,FileProtocolHandler',origin],{windowsHide:true,stdio:'ignore',env:browserEnv});
    p.on('error',()=>console.log('请手动打开上方本机地址。'));p.unref();
  }
  process.once('SIGINT',()=>{server.closeAllConnections();server.close()});
})().catch(e=>{console.error('启动失败，请检查 Node.js 版本、文件和 providers.json 配置。',e.code||'');process.exitCode=1});

'use strict';
const fs = require('node:fs'), zlib = require('node:zlib'), path = require('node:path');
process.chdir(__dirname);
const read = p => fs.readFileSync(p,'utf8');
const root='node_modules/@mediapipe/tasks-vision/';
const items={sdk:root+'vision_bundle.cjs',js:root+'wasm/vision_wasm_internal.js',wasm:root+'wasm/vision_wasm_internal.wasm',face:'assets/face.task',pose:'assets/pose.task',demo:'assets/demo.mp4'};
const resources=Object.entries(items).map(([id,p])=>{
  const blob=zlib.gzipSync(fs.readFileSync(p),{level:8}).toString('base64');
  return '<script type="application/octet-stream" id="bin-'+id+'">'+blob+'</script>';
}).join('\n');
const result=read('src/template.html').replace('<!--STYLE-->',()=>'<style>\n'+read('src/theme.css')+'\n'+read('src/signals.css')+'\n'+read('src/forecast.css')+'\n</style>')
 .replace('<!--LICENSE-->',()=>(read('assets/LICENSE')+'\n\n'+read('LICENSE')+'\n\n'+read('THIRD_PARTY_NOTICES.md')).replaceAll('&','&amp;').replaceAll('<','&lt;'))
 .replace('<!--ASSETS-->',()=>resources+'\n<script id="engine" type="text/plain">'+read('src/engine.js')+'</script>')
 .replace('<!--APP-->',()=>'<script>\nconst trained='+read(process.argv[3]||'models.json')+';\n'+['prepare.js','tracking.js','acoustic.js','frontend.js','spectrum.js','audio.js','sensing.js','kinematics.js','inference.js','render.js','charts.js','dialogs.js','report.js','print.js','advisor.js','framing.js','main.js'].map(n=>read('src/'+n)).join('\n')+'\n</script>');
const dest=process.argv[2]||'CueLens.html';
fs.mkdirSync(path.dirname(dest),{recursive:true});
fs.writeFileSync(dest,result);
console.log(dest,fs.statSync(dest).size);

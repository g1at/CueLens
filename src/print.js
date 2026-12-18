'use strict';
function predictionReport(data){
  if(data.kind==='demo')return '';
  const predictions=data.samples.filter(x=>finite(x.experimentProbability));
  if(!predictions.length)return '<section><h2>内置实验模型</h2><p>本次没有满足条件的实验概率读数。</p></section>';
  const keys=[...new Set(predictions.map(r=>r.studyModel))];
  const intro=keys.map(k=>'<p>'+esc(modelSummary(k))+'</p>').join('');
  const rows=predictions.filter((r,i,all)=>i===0||r.studyAt!==all[i-1].studyAt);
  const places=rows.filter((r,i)=>i===rows.length-1||i%Math.max(1,Math.ceil(rows.length/45))===0);
  const details=places.map(r=>'<tr><td>'+precise(r.studyAt)+'</td><td>'+esc(MODEL_NAMES[r.studyModel])+'<br>'+esc(ENGINE_NAMES[r.studyEngine])+'</td><td>'+pct(r.experimentProbability)+'</td><td>'+pct(r.oldProbability)+'</td><td>'+pct(r.challengerProbability)+'<br>'+esc(ENGINE_NAMES[r.challengerEngine])+'</td><td>'+r.studySupport+'</td><td>'+pct(r.studyObserved)+'</td></tr>').join('');
  return '<section><h2>实验模型输出</h2>'+intro+'<p>样本来自 <a href="https://doi.org/10.5281/zenodo.17421590">Rahayu 等的印尼语实验</a>。按人留出验证，无法保证推广到本次视频。预测使用最近最多 8 秒的数据，相邻读数重叠，不能相乘或作为多个独立判断。</p>'+
    '<p>共 '+rows.length+' 次更新。表中展示 '+places.length+' 次，完整读数见 CSV 或 JSON。同档指实验中模型预测位于相同 10 个百分点区间的留出片段。对照列为本机同一窗口复算，不包含外部服务回复。</p><table><thead><tr><th>时间</th><th>输入与算法</th><th>虚假标签概率</th><th>旧版回归</th><th>候选模型</th><th>同档样本数</th><th>同档观察比例</th></tr></thead><tbody>'+details+'</tbody></table></section>';
}
function reportHTML(data){
  const s=stats(data.samples,data.events);
  const e=data.events.map(v=>'<tr><td class="mono">'+precise(v.t)+'</td><td>'+trackInfo[v.key][0]+'</td><td>'+esc(v.label)+'</td><td>'+esc(v.detail||'—')+'</td></tr>').join('');
  const boxes=[['人脸有效采样',s.valid+' / '+s.total],['四路同时有效',s.simultaneous+' 帧'],['识别到的眨眼',value(s.blink,' 次',0)],['基频中位数',value(s.pitch,' Hz',0)]];
  const styles=`*{box-sizing:border-box}body{margin:0;background:#f3f5f7;color:#243341;font:14px/1.65 'Segoe UI','Microsoft YaHei UI',sans-serif}main{margin:30px auto;padding:42px 48px;max-width:1050px;background:white;border:1px solid #dee6eb;border-radius:16px}header{border-top:5px solid #147967;padding-top:22px}h1{margin:8px 0;color:#142836;font-size:28px;font-weight:650}h2{font-size:18px;color:#163346;margin:24px 0 9px}strong{color:#147967}small,p,footer{font-size:13px;color:#596b79;margin:4px 0 14px;overflow-wrap:anywhere}.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-top:24px}.grid div{border:1px solid #d9e5e5;border-radius:10px;padding:15px;color:#556776;font-size:13px}.grid b{display:block;font-size:21px;line-height:1.5;color:#163f44;font-weight:600}.key{display:flex;gap:22px;color:#486274;font-size:13px;margin:12px 0;flex-wrap:wrap}.notice{border-left:3px solid #228e7c;background:#eff9f6;padding:13px 16px;margin:18px 0;color:#2b5654}table{width:100%;border-collapse:collapse;text-align:left;font-size:13px}th,td{padding:9px 10px;border-bottom:1px solid #e1e8ed;overflow-wrap:anywhere;max-width:300px}tr{break-inside:avoid}th{background:#edf3f5;font-size:12px;color:#485966}td small,.mono{font:12px Consolas,monospace}footer{padding-top:20px}.chart{break-inside:avoid}section{overflow:auto}h2,thead{break-after:avoid}a{color:#117565}@media(max-width:690px){main{padding:20px 14px;margin:0}.grid{grid-template-columns:repeat(2,1fr)}.key{gap:6px;justify-content:space-between;font-size:11px}table{min-width:540px}}@page{margin:14mm;size:A4}@media print{body{background:white}main{padding:0;border:none;margin:0;max-width:none}.grid{display:grid;grid-template-columns:repeat(4,1fr)}.grid div{padding:9px}.grid b{font-size:16px}table{font-size:11px;min-width:auto}th,td{padding:6px}section{overflow:visible}*{print-color-adjust:exact}}`;
  return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\';style-src \'unsafe-inline\';base-uri \'none\'"><title>CueLens · 多模态观察报告</title><style>'+styles+'</style></head><body><main>'+
    '<header><strong>CueLens　 /　 多模态分析仪</strong><h1>多模态观察报告</h1><p>来源　'+esc(data.source)+'　 ·　时长 '+precise(data.seconds)+'　 ·　导出于 '+esc(data.date)+'</p></header>'+
    (data.framing?'<p>视频取景　原图 '+data.framing.sourceWidth+' × '+data.framing.sourceHeight+'，左上角 ('+data.framing.x+', '+data.framing.y+')，取景宽高 '+data.framing.w+' × '+data.framing.h+' 像素。语音来自完整音轨。</p>':'')+
    (data.samples.some(r=>r.lowDetail)?'<p>部分时间段使用放大取景，原片细节有限。这些画面不记录短时面部动作事件。</p>':'')+
    '<div class="notice">'+caveat+' 音频可能来自画面外，工具不识别说话者。'+(data.kind==='demo'?'内置示例的合成测试音与人物动作相互独立。':'')+'</div>'+
    '<div class="grid">'+boxes.map(([k,v])=>'<div>'+k+'<b>'+v+'</b></div>').join('')+'</div>'+
    '<div class="chart"><h2>同步趋势</h2>'+printChart(data)+'<p>依次为综合变化分、面部变化分、虹膜相对眼宽偏移、肢体变化分和基频。综合分是可用通道变化分的均方根，少于两路时留空。金色竖线对应问题标记。长时间未采样或无法测量的部分留空。</p></div>'+
    predictionReport(data)+markRows(data)+
    '<section><h2>事件清单</h2>'+(e?'<table><thead><tr><th>时间码</th><th>类型</th><th>动作或备注</th><th>说明</th></tr></thead><tbody>'+e+'</tbody></table>':'<p>本次暂无事件。</p>')+'</section>'+
    '<footer>仅统计播放过的时段，每 0.1 秒最多保留一条采样。回放更新对应读数，邻近同类事件会合并。头部偏转为相对参考姿态的三轴最大绝对角度。眨眼按双眼短时闭合计数，横线表示读数不足。多个校准段采用不同参考姿态。<br>报告不含原始图像、音频或人脸关键点。'+
    (data.kind==='demo'?'示例来源为 <a href="https://github.com/intel-iot-devkit/sample-videos">Intel IoT DevKit</a>，按 <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> 截取、裁切、添加独立合成测试音及转码。':'')+'</footer></main></body></html>';
}

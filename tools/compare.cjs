'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
process.chdir(require('node:path').resolve(__dirname,'..'));
const root='research/';
const load=n=>JSON.parse(fs.readFileSync(root+n+'.json','utf8'));
const test=load('benchmark'),recheck=load('recheck'),parity=load('neural-parity');
const models=JSON.parse(fs.readFileSync('models.json','utf8'));
const ref=load('models'),list=Object.keys(models),out=[];
const add=(...v)=>out.push(...v,'');
const names={idFull:'面部、眼动、肩臂和语音',idFusion:'面部、眼动、头肩和语音',idFaceSpeech:'面部、眼动和语音',idMotion:'面部、眼动和肩臂',idVisual:'面部、眼动和头肩',idFace:'面部和眼动',idAudio:'仅语音'};
const alg={linear:'原逻辑回归',dense:'分支网络',temporal:'时序网络',deep:'双网络组合',mixed:'神经网络与回归组合'};
const pct=(n,d=1)=>(n*100).toFixed(d)+'%',bs=x=>x.toFixed(4),pp=n=>(n>=0?'+':'')+(n*100).toFixed(2);
const line=(...cells)=>'| '+cells.join(' | ')+' |';
function table(headers,body){add(line(...headers),line(...headers.map((_,i)=>i===0?'---':'---:')),...body.map(row=>line(...row)))}
assert.equal(recheck.stamp,test.stamp);
assert.equal(list.length,7);
for(const k of list){
 const m=models[k],v=test.modes[k];
 assert.equal(v.selected,m.engine);assert.equal(v.challenger,m.challenger);
 assert.equal(v.summary.people.linear.accuracy,ref[k].metrics.accuracy);
 assert.equal(v.summary.questions.linear.accuracy,(ref[k].nested?.newQuestions||ref[k].newQuestions).accuracy);
 assert.equal(v.summary.people[m.engine].accuracy,m.metrics.accuracy);
 assert.equal(v.summary.questions[m.engine].brier,m.nested.newQuestions.brier);
 assert.ok(parity[k].maxError<1e-7);
}
assert.deepEqual(list.filter(k=>models[k].engine!=='linear'),['idFull']);
const main=test.modes.idFull,chosen=main.selected,lin='linear',compare=main.summary,people=compare.people;
const both=['people','questions','fixed'],tests=['按人留出','换人且换题','换人换题，固定输入'];
// Fail if the four headline comparisons drift away from the published results.
const readme=fs.readFileSync('README.md','utf8');
for(const [i,scope] of ['people','questions'].entries()){
 for(const [method,label] of [['linear','L2 逻辑回归'],['dense','分支网络']]){
  const m=compare[scope][method];
  const row=line(tests[i],label,Math.round(m.n*m.accuracy),pct(m.accuracy,2),
    pct(m.falsePositive,2),m.auc.toFixed(3),bs(m.brier));
  assert.ok(readme.includes(row),'Check README.md metrics: '+row);
 }
}
const cand=['linear','dense','temporal','deep','mixed'];
function diff(s,k){const m=main.paired[s][k];return pp(m.accDelta)+' 〔'+m.acc95.map(pp).join(' 至 ')+'〕'}
add('# CueLens · 多模态深度神经网络对照记录','',
 '**本次仅替换四路信号齐全时的默认模型。** 在同样的 871 段陈述上，分支网络按人验证答对 560 段，原回归模型答对 544 段。换人换题时分别答对 476 段和 473 段。后者的概率均方误差仍大于固定比例基线。','',
 '测试标签来自受控实验。日常中文、真实摄像头和连续滚动窗口的准确率未知。页面的百分比无法衡量个人是否诚实。请征得同意并避免据此作出影响他人权益的决定。参见 [Vrij 等对非语言线索的综述](https://doi.org/10.1146/annurev-psych-010418-103135)。');
add('## 1　全信号模型的逐项比较');
table(['测试','原准确率','新准确率','变化及 95% 区间（百分点）','原 Brier','新 Brier','固定比例 Brier'],both.map((sc,i)=>{
 const a=compare[sc][lin],b=compare[sc][chosen];return [tests[i],pct(a.accuracy,2),pct(b.accuracy,2),diff(sc,chosen),bs(a.brier),bs(b.brier),bs(b.baseBrier)]}));
add('按人留出表示测试人员的全部陈述都没有参与这一折的训练。换人换题还排除了所有与测试片段同题的陈述，每轮在训练分区内选择声学特征。第三行固定采用原网页的 26 个声学输入，两版使用相同输入。该特征组合是在同一数据集上选出的，第三行有选择偏差。','',
 '按人进行 2,000 次配对重采样，保留同一个人的全部测试片段。主测试有 48 段从错变对，32 段从对变错。换人换题分别为 43 与 40 段。两个差值区间都包含零，不能确认增益可稳定推广。这些区间没有纳入选模型的额外不确定性。');
table(['测试和方法','准确率','误报率','误报数 / 真实','漏报率','漏报数 / 虚假','AUC'],both.slice(0,2).flatMap((sc,i)=>[lin,chosen].map(k=>{
 const r=compare[sc][k],neg=r.n-r.positive;
 return [tests[i]+' · '+alg[k],pct(r.accuracy),pct(r.falsePositive),Math.round(r.falsePositive*neg)+' / '+neg,pct(r.miss),Math.round(r.positive*r.miss)+' / '+r.positive,r.auc.toFixed(3)]})));
add('以 50% 为判断分界。误报指真实陈述被判为虚假。换人换题后，新模型少漏报 8 段，但多误报 5 段。AUC 表示排序能力，0.5 接近随机。Brier 是概率与标签的均方误差，越小越好。按训练组的加权虚假比例为每段给出固定值，就得到表中的恒定比例基线。');
table(['方法','按人准确率','换人换题准确率','按人 Brier','换人换题 Brier'],cand.map(k=>[alg[k],pct(people[k].accuracy,2),pct(compare.questions[k].accuracy,2),bs(people[k].brier),bs(compare.questions[k].brier)]));
add('时序网络在按人验证中得分最高，换人换题后低于旧版。只用声音时，旧语音模型在同一批 871 段上的准确率为 '+pct(models.idFull.matchedAudio.accuracy)+'，Brier 为 '+bs(models.idFull.matchedAudio.brier)+'。增加画面没有显示稳定的概率误差优势。');
add('## 2　按可用信号选取部署模型','',
 '初始规则要求按人准确率提高、换人换题准确率不降，且两次测试的 Brier 都不增。如多项通过，优先比较两种测试的平均准确率，再比较平均 Brier。用同一批内部验证结果选择部署方案可能带来乐观偏差。');
table(['输入','片段','旧版按人','候选按人','旧版换人换题','候选换人换题','对照候选','默认算法'],list.map(k=>{
 const v=test.modes[k],a=v.summary.people,t=v.summary.questions,c=v.challenger;
 return [names[k],v.examples,pct(a.linear.accuracy),pct(a[c].accuracy),pct(t.linear.accuracy),pct(t[c].accuracy),alg[c],alg[v.selected]]}));
add('部分条件下候选网络的按人准确率更高，但换题后的概率误差更大。例如面部、眼动和声音组合，候选网络换题后的 Brier 为 '+bs(test.modes.idFaceSpeech.summary.questions.dense.brier)+'，原版为 '+bs(test.modes.idFaceSpeech.summary.questions.linear.brier)+'。页面可查看同一窗口的候选读数，主读数始终采用最后一列。','',
 '**追加的稳定性检查**　最初通过的全信号分支网络与无声肩臂时序网络，换三套参与者分组重新训练，保持实际部署的特征集合不变。观察到无声肩臂网络三次按人准确率均低于旧版，决定撤回这一替换。该否决条件是看过复测后追加的。复测重复使用原数据，不能替代外部验证。');
table(['输入与分组种子','原按人','新按人','原换题，固定输入','新换题，固定输入'],Object.entries(recheck.results).flatMap(([seed,obj])=>Object.entries(obj).map(([k,v])=>{
 const a=test.modes[k].initial;return [names[k]+' · '+seed,pct(v.people.linear.accuracy,2),pct(v.people[a].accuracy,2),pct(v.fixed.linear.accuracy,2),pct(v.fixed[a].accuracy,2)]})));
add('## 3　训练与校准','',
 '- [Rahayu 等的公开数据](https://zenodo.org/records/17421590)与[参与者分组信息](https://zenodo.org/records/24387696)采用 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。使用印尼语实验的公开衍生特征，每人 4 段真实、4 段按要求虚假陈述。共 196 人、1,568 段、647,871 帧。原始关键点表 18,048,818,620 字节，MD5 为 33a6c4796880b95f179af3c524a962e9。未使用个人原视频或录音训练。','- 同一人只属于一个外层组，五组分别为 40、39、39、39、39 人。验证与校准需要该组合的输入齐全，含面部时有 153 人、871 段达到条件。训练中联合模型可利用所有 1,568 段的声音，缺失通道在标准化后填零。完整视觉样本的质量筛选可能引入偏差。','- 基线为上版 L2 正则化逻辑回归。按人及按人换题验证均逐项复算，核对准确率、误报率、漏报率、AUC 和 Brier 与既有记录相符。训练平衡两种陈述顺序，分类特征排除身份、人口属性、顺序、题号、时长及文本。','- 默认分支网络以 53 项视觉统计和 26 项声音频谱变化作为输入。视觉包含眼睑、虹膜、眉唇、头肩和肘腕变化。声学输入为 13 个 MFCC 一阶与二阶差分的标准差。网页中的直接音高、语调和动作事件另行显示。','- 两个输入分支各使用 16 和 24 个隐单元，拼接后经 16、8 个隐单元输出，采用 tanh 和线性残差。三组独立初始化，每组 2,392 个参数，平均原始分数后在训练组内部校准。时序候选额外将居中轨迹划分为 12 段，以宽度 3 的卷积提取 8 个通道，再汇总均值及二阶矩。该候选还采用声学白化和同人同题的配对损失，差异不能仅归因于卷积。','- NumPy 实现反向传播与 Adam，每个网络更新 96 步，批量 192。使用输入和隐层随机丢弃、标签平滑、L2 惩罚。分支网络训练种子为 '+test.seeds.join('、')+'。时序候选分别加 23。组合模型使用训练组内部留出预测拟合非负权重。校准和融合均未使用外层测试预测。','- 视觉统计采用片段中部至多 8 秒。时间来自帧序号与音频时长推算的 30 或 60 帧每秒，坐标宽高比假设 16∶9。声音来自原实验整段统计，网页只保留至多 8 秒，降噪有差异。时间窗大量重叠，不能重复累积为独立证据。');
add('## 4　偏差检查与实现一致性');
table(['全信号验证','样本数','旧版准确率','新版准确率','新版 AUC'],[['first','起始最多 8 秒'],['early','起始最多 4 秒'],['last','末尾最多 8 秒'],['permuted','打乱成对标签']].map(([key,title])=>{
 const v=compare[key];return [title,v[chosen].n,pct(v.linear.accuracy),pct(v[chosen].accuracy),v[chosen].auc.toFixed(3)]}));
add('起止窗口对照只改变画面取样，声音仍使用同一整段。标签打乱在每人每题内随机决定是否交换真假，仅作一次实现检查，不是统计显著性检验。');
table(['题号','样本数','旧版换人换题','新版换人换题'],Object.entries(main.byQuestion.questions[chosen]).map(([q,v])=>[q,v.n,pct(main.byQuestion.questions.linear[q].accuracy),pct(v.accuracy)]));
add('在网页推理代码中重算原模型、候选模型和实际选择模型。每项都与 Python 对未缩减精度参数的计算对照。最大差值为 '+Math.max(...Object.values(parity).map(m=>m.maxError)).toExponential(3)+'。这只验证公式和参数一致。实时界面会跳过明显超出训练范围的输入，表中准确率没有排除这些困难样本。');
table(['信号','测试行数','网页可用','最大概率差'],list.map(k=>[names[k],parity[k].n,parity[k].accepted,parity[k].maxError.toExponential(2)]));
add('## 5　概率分档','',
 '以下为全信号分支网络的按人留出预测。左端含、右端不含。无样本的区间省略。');
table(['预测区间','样本数','平均预测','实际虚假标签比例'],models.idFull.metrics.bins.map(b=>[b.bin*10+'% 至 '+(b.bin+1)*10+'%',b.n,pct(b.p),pct(b.observed)]));
add('实现、候选模型及全部汇总在仓库根目录的 research 文件夹中。benchmark.json 包括逐输入、逐题和逐组数据。recheck.json 记录额外分组。neural-parity.json 记录浏览器一致性测试。PLAN.md 保留训练前的比较方案。');
fs.writeFileSync('docs/EVALUATION.md',out.join('\n').trimEnd()+'\n');
console.log('PASS: rendered comparison and verified model-to-metric correspondence');

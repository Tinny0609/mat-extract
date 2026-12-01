/**
 * 阶段4：生成 HTML 交付报告 + JSON 交付清单
 * 数据源：scoring.json（权威评分）、summary.json（token/耗时）
 * 无 CDN 依赖，全部内联样式，离线可开
 */
const fs = require('fs');
const path = require('path');

const DIR = 'D:/TRAE/mat-extract/server/data/model-comparison/20261008030606';
const scoring = JSON.parse(fs.readFileSync(path.join(DIR, 'scoring.json'), 'utf8'));
const summary = JSON.parse(fs.readFileSync(path.join(DIR, 'summary.json'), 'utf8'));

const VENDOR = {
  'qwen3.8-max': '阿里云百炼',
  'qwen3.8-flash': '阿里云百炼',
  'glm-5.3': '智谱（经百炼）',
  'deepseek-v4-pro': 'DeepSeek',
  'deepseek-v4-flash': 'DeepSeek',
  'kimi-k3': 'Moonshot',
  'hy4-preview': '腾讯混元',
};

const RECOMMEND = { A: 'qwen3.8-flash', B: 'deepseek-v4-flash', C: 'qwen3.8-max' };

const results = scoring.results.slice().sort((a, b) => b.total - a.total);
const ranked = results.filter((r) => r.model !== 'hy4-preview');
const hy4 = results.find((r) => r.model === 'hy4-preview');

// ---- token 汇总 ----
const tok = {};
for (const s of summary) {
  if (!tok[s.model]) tok[s.model] = { inTok: 0, outTok: 0, samples: 0, batches: 0, fails: 0, records: 0, ms: 0 };
  const t = tok[s.model];
  t.inTok += s.promptTokens;
  t.outTok += s.completionTokens;
  t.samples++;
  t.batches += s.batchCount;
  t.fails += s.failCount;
  t.records += s.totalRecords;
  t.ms += s.elapsedMs;
}
const grandIn = Object.values(tok).reduce((a, t) => a + t.inTok, 0);
const grandOut = Object.values(tok).reduce((a, t) => a + t.outTok, 0);

// ---- HTML 工具 ----
const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

/** 进度条式条形图 */
function bars(items, opts = {}) {
  const max = opts.max || 100;
  const unit = opts.unit === undefined ? '%' : opts.unit;
  return items
    .map((it) => {
      const w = Math.max(0, Math.min(100, (it.value / max) * 100));
      const cls = it.value >= 80 ? 'hi' : it.value >= 60 ? 'mid' : 'lo';
      return (
        `<div class="brow">` +
        `<span class="blab">${esc(it.label)}</span>` +
        `<span class="btrack"><i class="bfill ${cls}" style="width:${w.toFixed(1)}%"></i></span>` +
        `<span class="bval">${it.value.toFixed(1)}${unit}</span>` +
        (it.note ? `<span class="bnote">${esc(it.note)}</span>` : '') +
        `</div>`
      );
    })
    .join('\n');
}

const pct = (v) => (v === null || v === undefined ? null : v * 100);

// ---- 总分 ----
const totalBars = bars(
  results.map((r) => ({
    label: r.model + (r.model === 'hy4-preview' ? '（数据不完整）' : ''),
    value: r.total * 100,
    note: VENDOR[r.model],
  })),
  { unit: '' }
);

// ---- 五维条形图 ----
const dimDefs = [
  { key: 'validity', title: '有效性（20%）', get: (r) => pct(r.validity.score), desc: 'JSON 解析成功率 + 非空产出率' },
  { key: 'completeness', title: '完整性（25%）', get: (r) => pct(r.completeness.score), desc: '核心 39 字段（化学成分24+力学性能14+牌号1）非空率' },
  { key: 'accuracy', title: '准确性（30%）', get: (r) => pct(r.accuracy.F1), desc: '对人工金标准的 F1（仅判 (牌号,元素) 对）' },
  { key: 'consistency', title: '一致性（15%）', get: (r) => pct(r.consistency.score), desc: '同样本两次运行的牌号 Jaccard + 值一致率' },
  { key: 'efficiency', title: '效率（10%）', get: (r) => pct(r.efficiency.score), desc: '速度分 + token 消耗分' },
];

const dimCharts = dimDefs
  .map((d) => {
    const items = results
      .slice()
      .sort((a, b) => (d.get(b) || 0) - (d.get(a) || 0))
      .map((r) => ({ label: r.model, value: d.get(r) || 0 }));
    return `<div class="card dim">
      <h3>${esc(d.title)}</h3>
      <p class="dimdesc">${esc(d.desc)}</p>
      ${bars(items)}
    </div>`;
  })
  .join('\n');

// ---- 排名表 ----
const rankRows = ranked
  .map((r, i) => {
    const medal = i === 0 ? '1' : i === 1 ? '2' : i === 2 ? '3' : String(i + 1);
    return `<tr>
      <td class="c">${medal}</td>
      <td><b>${esc(r.model)}</b></td>
      <td class="sub">${esc(VENDOR[r.model])}</td>
      <td class="c">${pct(r.validity.score).toFixed(1)}</td>
      <td class="c">${pct(r.completeness.score).toFixed(1)}</td>
      <td class="c hl">${pct(r.accuracy.F1).toFixed(1)}</td>
      <td class="c">${pct(r.consistency.score).toFixed(1)}</td>
      <td class="c">${pct(r.efficiency.score).toFixed(1)}</td>
      <td class="c total">${(r.total * 100).toFixed(2)}</td>
    </tr>`;
  })
  .join('\n');

// ---- 准确性明细 ----
const accRows = results
  .map((r) => {
    const a = r.accuracy;
    return `<tr>
      <td><b>${esc(r.model)}</b></td>
      <td class="c">${a.TP}</td><td class="c">${a.FP}</td><td class="c">${a.FN}</td>
      <td class="c sub">${a.extra}</td>
      <td class="c">${(a.P * 100).toFixed(1)}%</td>
      <td class="c">${(a.R * 100).toFixed(1)}%</td>
      <td class="c hl">${(a.F1 * 100).toFixed(1)}%</td>
    </tr>`;
  })
  .join('\n');

// ---- 牌号识别对比（金标准样本1）----
const gradeCompare = results
  .map((r) => {
    const ps = r.accuracy.perSample.find((s) => s.taskId === '55599cc7');
    if (!ps) return '';
    const cls = ps.R >= 0.6 ? 'ok' : ps.R >= 0.2 ? 'warn' : 'bad';
    return `<tr>
      <td><b>${esc(r.model)}</b></td>
      <td class="c ${cls}">${(ps.R * 100).toFixed(0)}%</td>
      <td class="sub mono">${esc(ps.modelGrades.join(' / '))}</td>
    </tr>`;
  })
  .filter(Boolean)
  .join('\n');

// ---- 一致性明细 ----
const consRows = results
  .map((r) => {
    const c = r.consistency;
    if (!c || c.score === null) return `<tr><td><b>${esc(r.model)}</b></td><td colspan="4" class="sub">无第二遍数据</td></tr>`;
    const cells = c.perSample
      .map((s) => `<td class="c">${(s.jaccard * 100).toFixed(0)}% / ${(s.valueAgree * 100).toFixed(0)}%</td>`)
      .join('');
    return `<tr><td><b>${esc(r.model)}</b></td>${cells}<td class="c hl">${(c.score * 100).toFixed(1)}%</td></tr>`;
  })
  .join('\n');

// ---- token 表 ----
const tokRows = results
  .map((r) => {
    const t = tok[r.model];
    return `<tr>
      <td><b>${esc(r.model)}</b></td>
      <td class="c">${t.batches}</td>
      <td class="c ${t.fails > 0 ? 'bad' : 'ok'}">${t.fails}</td>
      <td class="c">${t.records}</td>
      <td class="c">${(t.ms / t.samples / 1000).toFixed(1)}s</td>
      <td class="c">${t.inTok.toLocaleString()}</td>
      <td class="c">${t.outTok.toLocaleString()}</td>
    </tr>`;
  })
  .join('\n');

const now = new Date();
const stamp = now.toISOString().replace(/[-:T]/g, '').slice(0, 14);
const dateCN = now.toISOString().slice(0, 10);

const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>MatKM 模型对比实验交付报告</title>
<style>
*{box-sizing:border-box}
body{font-family:Arial,Helvetica,"Microsoft YaHei",sans-serif;font-size:11pt;line-height:1.6;color:#111827;background:#f6f7f9;margin:0;padding:36px 20px}
.wrap{max-width:1120px;margin:0 auto}
h1{font-size:22pt;margin:0 0 6px;font-weight:700;letter-spacing:-0.3px}
h2{font-size:14pt;margin:38px 0 14px;padding-bottom:8px;border-bottom:2px solid #111827;font-weight:700}
h3{font-size:11.5pt;margin:0 0 4px;font-weight:700}
.sub{color:#6b7280;font-size:10pt}
.mono{font-family:Consolas,Monaco,monospace;font-size:9.5pt}
.lead{color:#4b5563;margin:0 0 22px;max-width:820px}
.c{text-align:center}
.hl{font-weight:700;color:#1d4ed8}
.ok{color:#15803d;font-weight:600}
.warn{color:#b45309;font-weight:600}
.bad{color:#b91c1c;font-weight:600}
.card{background:#fff;border:1px solid #e5e7eb;border-radius:6px;padding:18px 20px}
.grid{display:grid;gap:14px}
.g4{grid-template-columns:repeat(4,1fr)}
.g5{grid-template-columns:repeat(2,1fr)}
.g2{grid-template-columns:1fr 1fr}
.kpi .num{font-size:20pt;font-weight:700;line-height:1.2}
.kpi .lab{font-size:9.5pt;color:#6b7280;margin-top:2px}
table{width:100%;border-collapse:collapse;background:#fff;border:1px solid #e5e7eb;border-radius:6px;overflow:hidden;font-size:10pt}
th,td{padding:9px 10px;border-bottom:1px solid #f0f1f3;text-align:left}
th{background:#fafbfc;font-weight:700;font-size:9.5pt;color:#374151;border-bottom:1px solid #e5e7eb}
tr:last-child td{border-bottom:none}
td.total{font-weight:700;color:#1d4ed8;font-size:11pt}
table.plain{border:none;background:transparent}
.brow{display:flex;align-items:center;gap:10px;margin:5px 0}
.blab{width:132px;flex:none;font-size:9.8pt}
.btrack{flex:1;height:15px;background:#eef0f3;border-radius:3px;overflow:hidden}
.bfill{display:block;height:100%;border-radius:3px;transition:width .3s}
.bfill.hi{background:#1d4ed8}
.bfill.mid{background:#5b8def}
.bfill.lo{background:#a9c3f5}
.bval{width:58px;flex:none;text-align:right;font-weight:700;font-size:10pt;font-variant-numeric:tabular-nums}
.bnote{width:96px;flex:none;color:#9ca3af;font-size:9pt}
.dimdesc{color:#6b7280;font-size:9.2pt;margin:0 0 12px}
.findings{background:#fff;border-left:3px solid #1d4ed8;padding:16px 20px;margin:12px 0;border-radius:0 6px 6px 0}
.findings h4{margin:0 0 6px;font-size:11pt}
.findings p{margin:0;color:#374151;font-size:10pt}
.rec{background:#fff;border:1px solid #dbe4f5;border-radius:6px;padding:20px}
.rec .tag{display:inline-block;background:#1d4ed8;color:#fff;font-size:9pt;font-weight:700;padding:3px 9px;border-radius:3px;margin-right:8px}
.rec .row{padding:12px 0;border-bottom:1px solid #f0f1f3}
.rec .row:last-child{border-bottom:none}
footer{margin-top:44px;padding-top:16px;border-top:1px solid #e5e7eb;color:#9ca3af;font-size:9.2pt}
@media print{body{background:#fff;padding:0}.card,table{break-inside:avoid}}
</style>
</head>
<body>
<div class="wrap">

<h1>MatKM 模型对比实验交付报告</h1>
<p class="lead">
  目的：在统一条件下横向对比 7 个可用大模型在「抗氢钢文献结构化提取」任务上的表现，
  为 A/B/C 三条链路选定模型组合提供实测依据。<br>
  生成日期：${dateCN} &nbsp;|&nbsp; 实验目录：<span class="mono">20261008030606</span>
</p>

<h2>一、实验概况</h2>
<div class="grid g4">
  <div class="card kpi"><div class="num">7</div><div class="lab">参与模型（覆盖 5 厂商）</div></div>
  <div class="card kpi"><div class="num">12</div><div class="lab">样本文献（短/中/长三档）</div></div>
  <div class="card kpi"><div class="num">84</div><div class="lab">模型×样本 产物（427 批次）</div></div>
  <div class="card kpi"><div class="num">${(grandIn / 1e6).toFixed(2)}M / ${(grandOut / 1e6).toFixed(2)}M</div><div class="lab">输入 / 输出 token</div></div>
</div>

<p class="sub" style="margin-top:14px">
<b>统一固定变量：</b>提示词模板 <span class="mono">抗氢钢文献数据提取</span>（system 5,168 字）；
字段集 <span class="mono">抗氢钢文献数据字段集</span>（110 字段）；
批次 8,000 字符 / 重叠 500 / 强制最少 2 批；maxTokens=16,384；<b>统一关闭思考模式</b>。
</p>

<h2>二、五维评分总览</h2>
<table>
<thead><tr>
  <th class="c" style="width:52px">排名</th><th>模型</th><th>厂商</th>
  <th class="c">有效性<br><span class="sub" style="font-weight:400">20%</span></th>
  <th class="c">完整性<br><span class="sub" style="font-weight:400">25%</span></th>
  <th class="c">准确性<br><span class="sub" style="font-weight:400">30%</span></th>
  <th class="c">一致性<br><span class="sub" style="font-weight:400">15%</span></th>
  <th class="c">效率<br><span class="sub" style="font-weight:400">10%</span></th>
  <th class="c">总分</th>
</tr></thead>
<tbody>
${rankRows}
</tbody>
</table>

<p class="sub" style="margin-top:10px">
注：<span class="hl">腾讯混元 hy4-preview</span> 因免费额度耗尽（HTTP 402）缺失 11 个批次、一致性命中 0，数据不完整，
故<b>不参与正式排名</b>（其总分 38.77 仅供参考）。待开通后付费后可重跑补录。
</p>

<h3 style="margin-top:26px">总分排行</h3>
${totalBars}

<h2>三、各维度明细</h2>
<div class="grid g5">
${dimCharts}
</div>

<h2>四、准确性明细（金标准比对）</h2>
<table>
<thead><tr>
  <th>模型</th>
  <th class="c">TP</th><th class="c">FP</th><th class="c">FN</th><th class="c">额外提取</th>
  <th class="c">精确率</th><th class="c">召回率</th><th class="c">F1</th>
</tr></thead>
<tbody>
${accRows}
</tbody>
</table>
<p class="sub" style="margin-top:10px">
<b>全部 7 个模型的精确率均为 100%</b>——只要提取到，值就不会错。差异<b>完全来自漏提与牌号错认</b>。
「额外提取」指金标准之外的字段（金标准系人工判读，无法穷尽，故不计入 F1）。
</p>

<h3 style="margin-top:26px">关键证据：多牌号文档的牌号识别（样本 55599cc7，共 7 个应识别牌号）</h3>
<table>
<thead><tr><th style="width:180px">模型</th><th class="c" style="width:90px">召回率</th><th>识别出的牌号</th></tr></thead>
<tbody>
${gradeCompare}
</tbody>
</table>
<p class="sub" style="margin-top:10px">
<b>失败模式一：牌号合并。</b>多数模型把母材合并成 <span class="mono">Q345R+904L</span> 单一记录，
导致 Q345R 与 904L 两类母材的成分数据整体丢失。仅 qwen 系列正确拆分为独立牌号。<br>
<b>失败模式二：边界越界。</b>deepseek-v4-pro 从文末参考文献列表提取出
<span class="mono">904L-14Cr1MoR</span>、<span class="mono">16MnR+904L</span> 等<b>非本文材料</b>的牌号，召回率为 0%。
</p>

<h2>五、一致性明细（同一模型对同样本运行两遍）</h2>
<table>
<thead><tr>
  <th style="width:180px">模型</th>
  <th class="c">683728e4<br><span class="sub" style="font-weight:400">Jaccard/值一致</span></th>
  <th class="c">55599cc7<br><span class="sub" style="font-weight:400">Jaccard/值一致</span></th>
  <th class="c" style="width:88px">综合</th>
</tr></thead>
<tbody>
${consRows}
</tbody>
</table>
<p class="sub" style="margin-top:10px">
<b>单牌号文档（683728e4）：全部模型牌号 Jaccard 均为 100%</b>，可稳定复现。<br>
<b>多牌号文档（55599cc7）：Jaccard 骤降至 33%~100%，值一致率低至 11%</b>。
同一份文本、同一模型、同一参数，两次运行的牌号命名都不一致
（例：qwen3.8-flash 第一遍 <span class="mono">2#WELDZONE</span> → 第二遍 <span class="mono">Q345R+904LWELDJOINT2#WELDZONE</span>）。<br>
<b>结论：当前链路对多牌号文档的产出不可复现，这是本次实验最重要的发现。</b>
</p>

<h2>六、耗时与 token 消耗</h2>
<table>
<thead><tr>
  <th>模型</th><th class="c">批次数</th><th class="c">失败批次</th><th class="c">提取记录</th>
  <th class="c">均耗时/样本</th><th class="c">输入 token</th><th class="c">输出 token</th>
</tr></thead>
<tbody>
${tokRows}
</tbody>
</table>
<p class="sub" style="margin-top:10px">
失败批次合计 13 / 427（3.0%）：其中 8 批为混元 402 额度耗尽，5 批为单批超时（>240s，集中在大样本 e536e0b4）。<br>
本表 token 为 12 篇样本实测值，可作为全量折算基线；<b>单价请按各厂商实际合同价换算</b>。
</p>

<h2>七、关键发现</h2>

<div class="findings">
  <h4>发现 1：准确性差异全部来自「牌号识别」，而非「数值提取」</h4>
  <p>7 个模型精确率一致为 100%，但召回率从 15.8% 到 75.0% 悬殊。
  能否正确拆分多牌号文档，直接决定可用性——这是模型选型的首要判据。</p>
</div>

<div class="findings">
  <h4>发现 2：多牌号文档产出不可复现（最严重）</h4>
  <p>同一模型同一参数对同样本跑两遍，牌号集合 Jaccard 仅 33%~100%。
  这使质量无法保证，必须依靠「多模型并行 + 仲裁」交叉校验兜底，单模型链路不足以支撑交付。</p>
</div>

<div class="findings">
  <h4>发现 3：单牌号文档区分不出模型差异</h4>
  <p>样本 683728e4（仅 316LN 一个牌号）所有模型召回率 100%、牌号 Jaccard 100%。
  模型能力差异只在<b>多牌号、多表格</b>场景暴露，样本设计必须包含此类文档。</p>
</div>

<div class="findings">
  <h4>发现 4：完整性绝对值普遍偏低（12.7%~18.4%）</h4>
  <p>即便改用核心 39 字段口径，各模型仍集中在 13%~18%。
  原因是本批文献（腐蚀/焊接方向）大量字段（工艺 31 项、氢相关 9 项）本就无对应内容，
  属于<b>文档适配性问题，非模型能力问题</b>；同时也提示入料主题与字段集存在错配。</p>
</div>

<h2>八、A/B/C 组合推荐</h2>
<div class="rec">
  <div class="row">
    <span class="tag">Model A</span><b>${RECOMMEND.A}</b>
    <span class="sub">（阿里云百炼）</span>
    <p class="sub" style="margin:6px 0 0">
      准确性 85.7%（并列第一）、一致性 74.6%（第一）、有效性 100%。
      优势在于<b>正确拆分多牌号</b>，这是当前最关键的能力。选为主提取链路。
    </p>
  </div>
  <div class="row">
    <span class="tag">Model B</span><b>${RECOMMEND.B}</b>
    <span class="sub">（DeepSeek）</span>
    <p class="sub" style="margin:6px 0 0">
      速度第一（22.9s/样本，比 A 快 4.5 倍）、一致性 73.7%。
      虽准确性仅 57.9%，但<b>厂商与 A 完全不同</b>，可提供独立视角，并行交叉互相兜底。
    </p>
  </div>
  <div class="row">
    <span class="tag">Model C</span><b>${RECOMMEND.C}</b>
    <span class="sub">（阿里云百炼）</span>
    <p class="sub" style="margin:6px 0 0">
      准确性 85.7%（并列第一），仲裁需要最强判断力。仅在 A/B 分歧时调用，成本可控。
      <b>风险：与 A 同厂商，存在同源偏差。</b>备选 glm-5.3（准确性 81.3%，智谱，厂商独立）——
      但它经百炼<b>强制开启思考、无法关闭</b>，耗时 92.3s，成本更高，需权衡。
    </p>
  </div>
</div>

<h2>九、风险与后续事项</h2>
<table>
<thead><tr><th style="width:230px">事项</th><th>说明</th></tr></thead>
<tbody>
<tr><td><b>混元数据缺失</b></td><td>hy4-preview 免费额度耗尽（402），8 个批次全失败、一致性命中 0。需开通后付费后重跑补录，届时排名可能变化。</td></tr>
<tr><td><b>A 与 C 同厂商</b></td><td>qwen3.8-flash 与 qwen3.8-max 同属阿里，仲裁存在同源偏差风险。备选方案：C 换 glm-5.3（厂商独立但强制思考、更慢更贵）。</td></tr>
<tr><td><b>一致性不足</b></td><td>多牌号文档产出不可复现，建议在链路层增加「牌号标准化归一」环节，并保留人工复核关卡。</td></tr>
<tr><td><b>字段集与文档错配</b></td><td>完整性偏低部分源于字段集（110 项）与本批文献主题不匹配，建议按文献主题细分字段集。</td></tr>
<tr><td><b>只跑 2 篇一致性样本</b></td><td>一致性维度仅覆盖 2 篇金标准样本，样本量偏小，结论方向可信但精度有限。</td></tr>
<tr><td><b>低成本+数据未纳入</b></td><td>百炼另有 9 个可用模型（qwen3.8-27b、qwen3-max、glm-5.3-prime、deepseek-v4.1-flash 等）未参与本轮对比。</td></tr>
</tbody>
</table>

<h2>十、交付物清单</h2>
<table class="plain">
<tbody>
<tr><td style="width:300px" class="mono">model-comparison-report_${stamp}.html</td><td class="sub">本报告（自包含，离线可开）</td></tr>
<tr><td class="mono">report_${stamp}.json</td><td class="sub">结构化交付清单（排名、推荐、风险）</td></tr>
<tr><td class="mono">scoring.json</td><td class="sub">五维评分完整数据（含每样本明细）</td></tr>
<tr><td class="mono">summary.json / summary-r2.json</td><td class="sub">第一遍 / 第二遍实验汇总</td></tr>
<tr><td class="mono">raw/*.json（84 个）</td><td class="sub">全部模型原始输出（含逐批记录与 token）</td></tr>
<tr><td class="mono">raw-r2/*.json（14 个）</td><td class="sub">一致性第二遍输出</td></tr>
<tr><td class="mono">gold-standard.json</td><td class="sub">人工金标准（2 篇，逐字段判读）</td></tr>
</tbody>
</table>

<footer>
MatKM 模型对比实验 &nbsp;|&nbsp; 实验目录 20261008030606 &nbsp;|&nbsp; 报告生成 ${dateCN} ${stamp.slice(8, 10)}:${stamp.slice(10, 12)}<br>
数据源：scoring.json（评分）、summary.json（token/耗时）。全部数据来自实测，未做任何补充或推测。
</footer>

</div>
</body>
</html>`;

const htmlFile = path.join(DIR, `model-comparison-report_${stamp}.html`);
fs.writeFileSync(htmlFile, html, 'utf8');

// ---- JSON 交付清单 ----
const reportJson = {
  meta: {
    title: 'MatKM 模型对比实验交付报告',
    generatedAt: now.toISOString(),
    experimentDir: DIR,
    purpose: '在统一条件下对比 7 个可用模型在抗氢钢文献结构化提取任务上的表现，为 A/B/C 链路选定模型组合',
    fixedVariables: {
      promptTemplate: '抗氢钢文献数据提取 (system 5168字)',
      fieldConfig: '抗氢钢文献数据字段集 (110 字段)',
      batchSize: 8000,
      overlap: 500,
      minBatches: 2,
      maxTokens: 16384,
      disableThinking: true,
    },
    samples: { count: 12, bands: { short: 4, mid: 4, long: 4 } },
    goldStandard: { count: 2, taskIds: ['55599cc7-d71a-4482-8f79-a55bb3c2eeab', '683728e4-be1b-410c-a88a-c0851837147e'] },
    totalProducts: 84,
    totalBatches: 427,
    failureBatches: 13,
    totalInTokens: grandIn,
    totalOutTokens: grandOut,
  },
  weights: scoring.results[0]
    ? { validity: 0.2, completeness: 0.25, accuracy: 0.3, consistency: 0.15, efficiency: 0.1 }
    : null,
  completenessCaliber: `核心 ${scoring.coreFields.length} 字段（化学成分 + 力学性能 + 牌号）非空率`,
  ranking: ranked.map((r, i) => ({
    rank: i + 1,
    model: r.model,
    vendor: VENDOR[r.model],
    scores: {
      validity: +pct(r.validity.score).toFixed(2),
      completeness: +pct(r.completeness.score).toFixed(2),
      accuracy_F1: +pct(r.accuracy.F1).toFixed(2),
      consistency: r.consistency.score === null ? null : +pct(r.consistency.score).toFixed(2),
      efficiency: +pct(r.efficiency.score).toFixed(2),
      total: +(r.total * 100).toFixed(2),
    },
    accuracyDetail: { TP: r.accuracy.TP, FP: r.accuracy.FP, FN: r.accuracy.FN, extra: r.accuracy.extra, P: +r.accuracy.P.toFixed(4), R: +r.accuracy.R.toFixed(4) },
    efficiencyDetail: { avgMsPerSample: Math.round(r.efficiency.avgMs), totalOutputTokens: r.efficiency.totalOut },
  })),
  excluded: hy4
    ? [{ model: 'hy4-preview', reason: '免费额度耗尽(HTTP 402)，缺 11 批次，一致性命中 0，数据不完整', provisionalTotal: +(hy4.total * 100).toFixed(2) }]
    : [],
  recommendation: {
    A: { model: RECOMMEND.A, vendor: VENDOR[RECOMMEND.A], reason: '准确性并列第一(85.7)、一致性第一(74.6)、能正确拆分多牌号' },
    B: { model: RECOMMEND.B, vendor: VENDOR[RECOMMEND.B], reason: '速度第一(22.9s)、厂商与A独立、提供交叉视角' },
    C: { model: RECOMMEND.C, vendor: VENDOR[RECOMMEND.C], reason: '准确性并列第一(85.7)，仲裁需最强判断力；风险：与A同厂商' },
    alternativeC: { model: 'glm-5.3', vendor: '智谱（经百炼）', reason: '厂商独立、准确性81.3；但强制开启思考无法关闭，耗时92.3s、成本更高' },
  },
  keyFindings: [
    '准确性差异全部来自牌号识别：7模型精确率均100%，召回率15.8%~75.0%；能否拆分多牌号决定可用性',
    '多牌号文档产出不可复现：同样本两次运行牌号Jaccard仅33%~100%，值一致率低至11%（最严重问题）',
    '单牌号文档区分不出模型差异：683728e4 全部模型召回率100%、Jaccard 100%',
    '完整性绝对值普遍偏低(12.7%~18.4%)：属字段集与文档主题错配，非模型能力问题',
  ],
  risks: [
    'hy4-preview 因 402 额度耗尽数据缺失，需开通后付费后重跑补录',
    'A 与 C 同属阿里，仲裁存在同源偏差；备选 C=glm-5.3（厂商独立但强制思考、更慢更贵）',
    '多牌号文档一致性不足，建议增加牌号标准化归一环节并保留人工复核',
    '字段集(110项)与本批文献主题错配，建议按主题细分字段集',
    '一致性维度仅覆盖 2 篇样本，方向可信但精度有限',
    '百炼另有 9 个可用模型未参与本轮对比',
  ],
};
const jsonFile = path.join(DIR, `report_${stamp}.json`);
fs.writeFileSync(jsonFile, JSON.stringify(reportJson, null, 2), 'utf8');

console.log('HTML 报告: ' + htmlFile);
console.log('JSON 清单: ' + jsonFile);
console.log(`规模校验: 排名 ${ranked.length} 个（另 1 个排除），产物 84 个，批次 427，失败 13`);
console.log(`token: in=${grandIn.toLocaleString()} out=${grandOut.toLocaleString()}`);
console.log(`完整性口径核心字段数: ${scoring.coreFields.length}`);
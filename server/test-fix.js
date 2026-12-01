const http = require('http');

// 创建测试任务，使用一个有具体内容的输入
function apiPost(urlPath, body) {
  return new Promise((resolve, reject) => {
    const bodyStr = JSON.stringify(body);
    const req = http.request({
      hostname: 'localhost', port: 3001, path: urlPath, method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': bodyStr.length }
    }, (res) => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => {
        console.log(`[${res.statusCode}] POST ${urlPath}`);
        try { resolve(JSON.parse(data)); } catch { resolve(data); }
      });
    });
    req.on('error', reject);
    req.write(bodyStr);
    req.end();
  });
}

async function main() {
  // 获取模型和配置
  const models = await new Promise((resolve) => {
    http.get('http://localhost:3001/api/models', (res) => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => resolve(JSON.parse(data)));
    });
  });

  const prompts = await new Promise((resolve) => {
    http.get('http://localhost:3001/api/prompts', (res) => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => resolve(JSON.parse(data)));
    });
  });

  const fields = await new Promise((resolve) => {
    http.get('http://localhost:3001/api/fields', (res) => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => resolve(JSON.parse(data)));
    });
  });

  console.log('配置加载完成');
  console.log('模型数量:', models.models?.length);
  console.log('提示模板:', prompts.prompts?.map(p => p.name));
  console.log('字段配置:', fields.configs?.map(f => f.name));

  if (!models.models || !prompts.prompts || !fields.configs) {
    console.log('配置加载失败');
    return;
  }

  // 使用一个有具体内容的测试输入
  const testInput = `GB/T 699-2015 优质碳素结构钢

牌号 化学成分（质量分数）%                                        
        C      Si     Mn     P      S      Cr      Ni      Cu      
08F    ≤0.11  ≤0.03  0.25~0.50  ≤0.035  ≤0.035  ≤0.10  ≤0.30  ≤0.25
10F    ≤0.14  ≤0.07  0.25~0.50  ≤0.035  ≤0.035  ≤0.15  ≤0.30  ≤0.25
15F    0.12~0.19  ≤0.07  0.25~0.50  ≤0.035  ≤0.035  ≤0.25  ≤0.30  ≤0.25
08    ≤0.12  0.17~0.37  0.35~0.65  ≤0.035  ≤0.035  ≤0.10  ≤0.30  ≤0.25
10    0.07~0.14  0.17~0.37  0.35~0.65  ≤0.035  ≤0.035  ≤0.15  ≤0.30  ≤0.25
15    0.12~0.19  0.17~0.37  0.35~0.65  ≤0.035  ≤0.035  ≤0.25  ≤0.30  ≤0.25
20    0.17~0.24  0.17~0.37  0.35~0.65  ≤0.035  ≤0.035  ≤0.25  ≤0.30  ≤0.25
25    0.22~0.30  0.17~0.37  0.45~0.70  ≤0.035  ≤0.035  ≤0.25  ≤0.30  ≤0.25
35    0.32~0.40  0.17~0.37  0.50~0.80  ≤0.035  ≤0.035  ≤0.25  ≤0.30  ≤0.25
45    0.42~0.50  0.17~0.37  0.50~0.80  ≤0.035  ≤0.035  ≤0.25  ≤0.30  ≤0.25
55    0.52~0.60  0.17~0.37  0.50~0.80  ≤0.035  ≤0.035  ≤0.25  ≤0.30  ≤0.25
60    0.57~0.65  0.17~0.37  0.50~0.80  ≤0.035  ≤0.035  ≤0.25  ≤0.30  ≤0.25`;

  console.log('\n创建测试任务...');
  console.log('输入长度:', testInput.length, '字符');

  const result = await apiPost('/api/tasks', {
    title: '修复测试 - GB/T 699-2015',
    input_text: testInput,
    model_a_id: models.models[0].id,
    model_b_id: models.models[1].id,
    model_c_id: models.models[2].id,
    prompt_template_id: prompts.prompts[0].id,
    field_config_id: fields.configs[0].id
  });

  console.log('任务创建结果:', JSON.stringify(result));
  console.log('\n请等待提取完成，然后检查日志...');
}

main().catch(e => console.error('Error:', e.message));

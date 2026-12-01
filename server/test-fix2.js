const http = require('http');

// 获取配置
function apiGet(urlPath) {
  return new Promise((resolve) => {
    http.get(`http://localhost:3001${urlPath}`, (res) => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => resolve(JSON.parse(data)));
    });
  });
}

function apiPost(urlPath, body) {
  return new Promise((resolve) => {
    const bodyStr = JSON.stringify(body);
    const req = http.request({
      hostname: 'localhost', port: 3001, path: urlPath, method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': bodyStr.length }
    }, (res) => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => resolve({ status: res.statusCode, body: data }));
    });
    req.on('error', e => resolve({ error: e.message }));
    req.write(bodyStr);
    req.end();
  });
}

async function main() {
  const models = await apiGet('/api/models');
  const prompts = await apiGet('/api/prompts');
  const fields = await apiGet('/api/fields');

  console.log('Models:', models.models?.map(m => `${m.name} (${m.id.substring(0,8)})`));
  console.log('Prompts:', prompts.prompts?.map(p => `${p.name} (${p.id.substring(0,8)})`));
  console.log('Fields:', fields.configs?.map(f => `${f.name} (${f.id.substring(0,8)})`));

  if (!models.models?.[0] || !prompts.prompts?.[0] || !fields.configs?.[0]) {
    console.log('\n配置不完整，无法创建任务');
    return;
  }

  // 使用正确的字段名
  const body = {
    title: '修复测试',
    input_text: 'GB/T 699-2015 优质碳素结构钢\n\n08F ≤0.11 ≤0.03 0.25~0.50 ≤0.035 ≤0.035\n10F ≤0.14 ≤0.07 0.25~0.50 ≤0.035 ≤0.035\n15F 0.12~0.19 ≤0.07 0.25~0.50 ≤0.035 ≤0.035\n08 ≤0.12 0.17~0.37 0.35~0.65 ≤0.035 ≤0.035\n10 0.07~0.14 0.17~0.37 0.35~0.65 ≤0.035 ≤0.035\n15 0.12~0.19 0.17~0.37 0.35~0.65 ≤0.035 ≤0.035\n20 0.17~0.24 0.17~0.37 0.35~0.65 ≤0.035 ≤0.035',
    model_a_id: models.models[0].id,
    model_b_id: models.models[1].id,
    model_c_id: models.models[2].id,
    prompt_template_id: prompts.prompts[0].id,
    field_config_id: fields.configs[0].id
  };

  console.log('\n请求体:', JSON.stringify(body, null, 2));

  const result = await apiPost('/api/tasks', body);
  console.log('\n结果:', result);
}

main().catch(e => console.error('Error:', e.message));

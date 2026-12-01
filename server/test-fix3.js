const http = require('http');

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
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(bodyStr) }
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

  if (!models.models?.[0] || !prompts.prompts?.[0] || !fields.configs?.[0]) {
    console.log('配置加载失败');
    return;
  }

  // 使用纯 ASCII 文本
  const body = {
    title: 'Fix Test',
    input_text: 'GB/T 699-2015 Quality Carbon Structural Steel\n\nGrade C Si Mn P S Cr Ni Cu\n08F 0.08 0.20 0.35 0.030 0.030 0.10 0.30 0.20\n10F 0.10 0.20 0.35 0.030 0.030 0.10 0.30 0.20\n15F 0.15 0.20 0.35 0.030 0.030 0.10 0.30 0.20\n08 0.08 0.25 0.50 0.030 0.030 0.10 0.30 0.20\n10 0.10 0.25 0.50 0.030 0.030 0.10 0.30 0.20\n15 0.15 0.25 0.50 0.030 0.030 0.10 0.30 0.20',
    model_a_id: models.models[0].id,
    model_b_id: models.models[1].id,
    model_c_id: models.models[2].id,
    prompt_template_id: prompts.prompts[0].id,
    field_config_id: fields.configs[0].id
  };

  console.log('Input text length:', body.input_text.length);
  console.log('Request body length:', JSON.stringify(body).length);

  const result = await apiPost('/api/tasks', body);
  console.log('Result:', result);
}

main().catch(e => console.error('Error:', e.message));

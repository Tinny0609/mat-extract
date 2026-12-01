const http = require('http');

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
  // Use exact IDs from database
  const result = await apiPost('/api/tasks', {
    title: 'Test Text Task',
    input_text: 'GB/T 699-2015 优质碳素结构钢',
    model_a_id: '7ee3f7b1-98b2-41b8-b2ed-560ae79c815b',
    model_b_id: '7072e7ac-abdc-48a4-b774-6e8d968666d2',
    model_c_id: '65f50d58-6fe6-441d-bb5f-4735dab936c6',
    prompt_template_id: 'e4c29fcb-95fd-430e-b12f-4f34f62a1af0',
    field_config_id: '2f7a1b8b-7c02-4ed5-8c2a-eb1bad1ae720',
    batch_size: 2000
  });
  console.log(JSON.stringify(result, null, 2));
}

main().catch(e => console.error('Error:', e.message));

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
        console.log('Response:', data);
        resolve(data);
      });
    });
    req.on('error', reject);
    req.write(bodyStr);
    req.end();
  });
}

async function main() {
  // Try without batch_size
  console.log('\n--- Test 1: Without batch_size ---');
  await apiPost('/api/tasks', {
    title: 'Test',
    input_text: 'test input',
    model_a_id: '7ee3f7b1-98b2-41b8-b2ed-560ae79c815b',
    model_b_id: '7072e7ac-abdc-48a4-b774-6e8d968666d2',
    model_c_id: '65f50d58-6fe6-441d-bb5f-4735dab936c6',
    prompt_template_id: 'e4c29fcb-95fd-430e-b12f-4f34f62a1af0',
    field_config_id: '2f7a1b8b-7c02-4ed5-8c2a-eb1bad1ae720'
  });

  // Test batch task too
  console.log('\n--- Test 2: Batch task ---');
  await apiPost('/api/tasks/batch', {
    name: 'Test Batch Task',
    fileIds: ['b56ff208-0c5b-443b-b17b-6ee40309b920'],
    modelAId: '7ee3f7b1-98b2-41b8-b2ed-560ae79c815b',
    modelBId: '7072e7ac-abdc-48a4-b774-6e8d968666d2',
    modelCId: '65f50d58-6fe6-441d-bb5f-4735dab936c6',
    promptTemplateId: 'e4c29fcb-95fd-430e-b12f-4f34f62a1af0',
    fieldConfigId: '2f7a1b8b-7c02-4ed5-8c2a-eb1bad1ae720'
  });
}

main().catch(e => console.error('Error:', e.message));

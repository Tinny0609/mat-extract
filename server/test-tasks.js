const http = require('http');

function apiGet(urlPath) {
  return new Promise((resolve, reject) => {
    http.get(`http://localhost:3001${urlPath}`, (res) => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => {
        console.log(`[${res.statusCode}] GET ${urlPath}`);
        resolve(JSON.parse(data));
      });
    }).on('error', reject);
  });
}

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
        resolve(JSON.parse(data));
      });
    });
    req.on('error', reject);
    req.write(bodyStr);
    req.end();
  });
}

async function main() {
  const tasks = await apiGet('/api/tasks');
  console.log('Tasks count:', tasks.tasks?.length || 0);
  if (tasks.tasks?.length > 0) {
    const task = tasks.tasks[0];
    console.log('Latest:', task.id, '|', task.status, '|', task.title);
  }

  const models = await apiGet('/api/models');
  const prompts = await apiGet('/api/prompts');
  const fields = await apiGet('/api/fields');

  if (models.models?.length > 2) {
    console.log('\nCreating text task...');
    await apiPost('/api/tasks', {
      title: 'Test Text Task',
      input_text: 'GB/T 699-2015 优质碳素结构钢',
      model_a_id: models.models[0].id,
      model_b_id: models.models[1].id,
      model_c_id: models.models[2].id,
      prompt_template_id: prompts.prompts[0].id,
      field_config_id: fields.configs[0].id,
      batch_size: 2000
    });
  }
}

main().catch(e => console.error('Error:', e.message));

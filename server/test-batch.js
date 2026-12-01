const http = require('http');

// First, get existing model IDs, prompt template ID, field config ID
function getApi(path) {
  return new Promise((resolve, reject) => {
    const req = http.get({ hostname: 'localhost', port: 3001, path }, (res) => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => resolve(JSON.parse(data)));
    });
    req.on('error', reject);
  });
}

function postApi(path, body) {
  return new Promise((resolve, reject) => {
    const bodyStr = JSON.stringify(body);
    const req = http.request({
      hostname: 'localhost',
      port: 3001,
      path,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': bodyStr.length
      }
    }, (res) => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => {
        console.log(`[${res.statusCode}] ${path}`);
        console.log(data);
        resolve(JSON.parse(data));
      });
    });
    req.on('error', reject);
    req.write(bodyStr);
    req.end();
  });
}

async function main() {
  const models = await getApi('/api/models');
  const prompts = await getApi('/api/prompts');
  const fields = await getApi('/api/fields');
  const files = await getApi('/api/files');

  console.log('Models:', models.models?.length || 'none');
  console.log('Prompts:', prompts.prompts?.length || 'none');
  console.log('Fields:', fields.configs?.length || 'none');
  console.log('Files:', files.files?.length || 'none');

  if (models.models?.length < 3 || prompts.prompts?.length < 1 || fields.configs?.length < 1 || files.files?.length < 1) {
    console.log('\nMissing required data, cannot test batch');
    console.log('  models:', models);
    console.log('  prompts:', prompts);
    console.log('  fields:', fields);
    console.log('  files:', files);
    return;
  }

  // Create a batch task
  const deepseek = models.models.find(m => m.provider === 'deepseek');
  const dashscope = models.models.find(m => m.provider === 'dashscope');
  const doubao = models.models.find(m => m.provider === 'doubao');
  const firstPrompt = prompts.prompts[0];
  const firstField = fields.configs[0];
  const lastFile = files.files[files.files.length - 1];

  console.log('\nCreating batch task...');
  await postApi('/api/tasks/batch', {
    name: 'Test Batch Task',
    fileIds: [lastFile.id],
    modelAId: (deepseek || models.models[0]).id,
    modelBId: (dashscope || models.models[1]).id,
    modelCId: (doubao || models.models[2]).id,
    promptTemplateId: firstPrompt.id,
    fieldConfigId: firstField.id
  });
}

main().catch(e => console.error('Error:', e.message));

const http = require('http');
const fs = require('fs');
const path = require('path');

const API_BASE = 'localhost';
const API_PORT = 3001;
const TASK_ID = '286c6487-52fd-46ec-8b86-a77394da1a31';

function httpGet(path) {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: API_BASE,
      port: API_PORT,
      path: path,
      method: 'GET',
      headers: { 'Accept': 'application/json' }
    };
    const req = http.request(options, (res) => {
      let data = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => data += chunk);
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          resolve({ raw: data, error: e.message });
        }
      });
    });
    req.on('error', reject);
    req.end();
  });
}

async function main() {
  const result = await httpGet('/api/tasks/' + TASK_ID);
  const task = result.data.task;
  
  fs.writeFileSync(path.join(__dirname, 'task-full-result.json'), JSON.stringify(result, null, 2));
  console.log('Full result saved to task-full-result.json');
  
  console.log('');
  console.log('Task status:', task.status);
  console.log('');
  
  if (task.extractionAResult) {
    console.log('=== Extraction A (first 3000 chars) ===');
    console.log(task.extractionAResult.substring(0, 3000));
    console.log('...');
  }
  console.log('');
  
  if (task.extractionBResult) {
    console.log('=== Extraction B (first 3000 chars) ===');
    console.log(task.extractionBResult.substring(0, 3000));
    console.log('...');
  }
}

main().catch(console.error);

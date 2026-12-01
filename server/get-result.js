const http = require('http');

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
  console.log('=== Get Task Result ===');
  const result = await httpGet('/api/tasks/' + TASK_ID);
  const task = result.data.task;
  const merged = result.data.merged;
  
  console.log('Task status:', task.status);
  console.log('');
  
  if (merged) {
    console.log('=== Merged Result ===');
    const records = Array.isArray(merged) ? merged : [merged];
    console.log('Record count:', records.length);
    console.log('');
    
    records.forEach((rec, idx) => {
      console.log(`--- Record ${idx + 1} ---`);
      const filledFields = Object.entries(rec).filter(([k, v]) => v !== null && v !== undefined && v !== '');
      console.log('Filled fields:', filledFields.length);
      console.log('');
      filledFields.forEach(([key, val]) => {
        const valStr = typeof val === 'object' ? JSON.stringify(val).substring(0, 100) : String(val).substring(0, 100);
        console.log(`  ${key}: ${valStr}`);
      });
      console.log('');
    });
  } else {
    console.log('No merged result');
    if (task.mergedResult) {
      console.log('mergedResult exists:', typeof task.mergedResult);
      console.log(task.mergedResult.substring(0, 2000));
    }
  }
  
  if (task.errorMessage) {
    console.log('');
    console.log('Error:', task.errorMessage);
  }
}

main().catch(console.error);

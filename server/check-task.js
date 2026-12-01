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
  const result = await httpGet('/api/tasks/' + TASK_ID);
  console.log('Top-level keys:', Object.keys(result));
  console.log('');
  if (result.data) {
    console.log('data keys:', Object.keys(result.data));
    console.log('');
    console.log('status:', result.data.status);
    console.log('progressStage:', result.data.progressStage);
    console.log('progressCurrent:', result.data.progressCurrent);
    console.log('progressTotal:', result.data.progressTotal);
    console.log('ocrStatus:', result.data.ocrStatus);
    console.log('extractionAStatus:', result.data.extractionAStatus);
    console.log('extractionBStatus:', result.data.extractionBStatus);
    console.log('comparisonStatus:', result.data.comparisonStatus);
  }
}

main().catch(console.error);

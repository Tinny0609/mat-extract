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

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function main() {
  console.log('=== Poll Task Status ===');
  console.log('Task ID:', TASK_ID);
  console.log('');
  
  let count = 0;
  const maxCount = 180;
  
  while (count < maxCount) {
    count++;
    try {
      const result = await httpGet('/api/tasks/' + TASK_ID);
      
      // Try to find the task data in various nested structures
      let task = null;
      if (result.data) {
        task = result.data;
      } else if (result.task) {
        task = result.task;
      } else if (result.success && result.data) {
        task = result.data;
      } else {
        task = result;
      }
      
      if (task && (task.status || task.progressStage)) {
        console.log(
          '[' + count + ']',
          'status:', task.status || '?',
          '| stage:', task.progressStage || '?',
          '| progress:', (task.progressCurrent || '?') + '/' + (task.progressTotal || '?'),
          '| ocr:', task.ocrStatus || '?',
          '| a:', task.extractionAStatus || '?',
          '| b:', task.extractionBStatus || '?',
          '| c:', task.comparisonStatus || '?'
        );
        
        if (task.status === 'completed' || task.status === 'failed') {
          console.log('');
          console.log('=== Task Finished ===');
          console.log('Final status:', task.status);
          
          if (task.mergedResult) {
            console.log('');
            console.log('=== Merged Result ===');
            try {
              const merged = typeof task.mergedResult === 'string' 
                ? JSON.parse(task.mergedResult) 
                : task.mergedResult;
              const isArray = Array.isArray(merged);
              const count = isArray ? merged.length : 1;
              console.log('Record count:', count);
              console.log('');
              console.log('First 2 records preview:');
              const preview = isArray ? merged.slice(0, 2) : [merged];
              const previewStr = JSON.stringify(preview, null, 2);
              console.log(previewStr.substring(0, 10000));
              if (previewStr.length > 10000) {
                console.log('... (truncated)');
              }
            } catch (e) {
              console.log('Parse error:', e.message);
              console.log(typeof task.mergedResult === 'string' 
                ? task.mergedResult.substring(0, 5000) 
                : JSON.stringify(task.mergedResult).substring(0, 5000));
            }
          } else if (task.extractionAResult) {
            console.log('');
            console.log('=== Extraction A Result (no merged) ===');
            try {
              const r = typeof task.extractionAResult === 'string'
                ? JSON.parse(task.extractionAResult)
                : task.extractionAResult;
              console.log('Record count:', Array.isArray(r) ? r.length : 1);
              console.log(JSON.stringify(r, null, 2).substring(0, 5000));
            } catch (e) {
              console.log(String(task.extractionAResult).substring(0, 5000));
            }
          }
          
          if (task.errorMessage) {
            console.log('');
            console.log('Error:', task.errorMessage);
          }
          
          break;
        }
      } else {
        console.log('[' + count + '] Could not parse task data, raw keys:', Object.keys(result).join(', '));
      }
    } catch (err) {
      console.log('[' + count + '] Request error:', err.message);
    }
    
    await sleep(15000);
  }
  
  if (count >= maxCount) {
    console.log('Timeout: task did not finish within max attempts');
  }
}

main().catch(console.error);

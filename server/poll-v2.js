const http = require('http');
const fs = require('fs');
const path = require('path');

const API_BASE = 'localhost';
const API_PORT = 3001;
const TASK_ID = '359ba5c0-8cc2-487c-890d-6f896a2693fa';
const OUTPUT_FILE = 'task-v2-result.json';

function httpGet(urlPath) {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: API_BASE,
      port: API_PORT,
      path: urlPath,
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
  console.log('=== Poll Task (v2 optimized) ===');
  console.log('Task ID:', TASK_ID);
  console.log('');
  
  let count = 0;
  const maxCount = 180;
  
  while (count < maxCount) {
    count++;
    try {
      const result = await httpGet('/api/tasks/' + TASK_ID);
      const task = result.data && result.data.task ? result.data.task : null;
      
      if (task) {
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
        
        if (task.status === 'done' || task.status === 'completed' || task.status === 'failed') {
          console.log('');
          console.log('=== Task Finished ===');
          console.log('Final status:', task.status);
          
          fs.writeFileSync(path.join(__dirname, OUTPUT_FILE), JSON.stringify(result, null, 2));
          console.log('Full result saved to', OUTPUT_FILE);
          
          const modelAResults = result.data.results && result.data.results.model_a ? result.data.results.model_a : [];
          if (modelAResults.length > 0) {
            const allRecords = [];
            modelAResults.forEach(batch => {
              if (batch.result && Array.isArray(batch.result)) {
                allRecords.push(...batch.result);
              }
            });
            
            console.log('');
            console.log('=== Extracted Records (Model A) ===');
            console.log('Total records:', allRecords.length);
            console.log('');
            
            allRecords.forEach((rec, idx) => {
              const filled = Object.entries(rec).filter(([k, v]) => v !== null && v !== undefined && v !== '');
              console.log(
                `  ${idx + 1}. grade=${rec.gradeName || '?'} | ` +
                `group=${rec.testGroupId || '?'} | ` +
                `type=${rec.testConditionType || '?'} | ` +
                `${filled.length} fields`
              );
            });
            
            console.log('');
            console.log('=== Key Fields Summary ===');
            const keyFields = ['reductionArea', 'hydrogenEmbrittlementIndex', 'ctod', 'effectiveHydrogenDiffusivity', 'apparentHydrogenSolubility', 'tensileStrength', 'yieldStrength', 'elongation'];
            keyFields.forEach(field => {
              const hasData = allRecords.filter(r => r[field] !== null && r[field] !== undefined && r[field] !== '').length;
              console.log(`  ${field}: ${hasData}/${allRecords.length} records have data`);
            });
            
            console.log('');
            console.log('=== Records with Reduction Area (断面收缩率) ===');
            const raRecords = allRecords.filter(r => r.reductionArea !== null && r.reductionArea !== undefined && r.reductionArea !== '');
            console.log('Count:', raRecords.length);
            raRecords.forEach((r, i) => {
              console.log(`  ${i + 1}. ${r.gradeName} / ${r.testGroupId}: Z=${r.reductionArea}, HEI=${r.hydrogenEmbrittlementIndex || '?'}`);
            });
            
            console.log('');
            console.log('=== Records with CTOD ===');
            const ctodRecords = allRecords.filter(r => r.ctod !== null && r.ctod !== undefined && r.ctod !== '');
            console.log('Count:', ctodRecords.length);
            ctodRecords.forEach((r, i) => {
              console.log(`  ${i + 1}. ${r.gradeName} / ${r.testGroupId}: CTOD=${r.ctod}`);
            });
            
            console.log('');
            console.log('=== Hydrogen Diffusion Records ===');
            const diffRecords = allRecords.filter(r => 
              (r.effectiveHydrogenDiffusivity !== null && r.effectiveHydrogenDiffusivity !== undefined && r.effectiveHydrogenDiffusivity !== '') ||
              (r.apparentHydrogenSolubility !== null && r.apparentHydrogenSolubility !== undefined && r.apparentHydrogenSolubility !== '')
            );
            console.log('Count:', diffRecords.length);
            diffRecords.forEach((r, i) => {
              console.log(`  ${i + 1}. ${r.gradeName} / ${r.testGroupId}: Deff=${r.effectiveHydrogenDiffusivity || '?'}, C0=${r.apparentHydrogenSolubility || '?'}`);
            });
          }
          
          if (task.errorMessage) {
            console.log('');
            console.log('Error:', task.errorMessage);
          }
          
          break;
        }
      } else {
        console.log('[' + count + '] No task data');
      }
    } catch (err) {
      console.log('[' + count + '] Error:', err.message);
    }
    
    await sleep(15000);
  }
  
  if (count >= maxCount) {
    console.log('Timeout');
  }
}

main().catch(console.error);

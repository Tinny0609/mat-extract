const http = require('http');

const API_BASE = 'localhost';
const API_PORT = 3001;
const TASK_ID = '286c6487-52fd-46ec-8b86-a77394da1a31';

function httpGet(path) {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: API_BASE,
      port: API_PORT,
      path,
      method: 'GET',
    };
    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => data += chunk);
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          resolve(data);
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
  console.log('=== 轮询任务状态 ===\n');
  
  let count = 0;
  const maxCount = 180; // 最多等30分钟（10秒*180次）
  
  while (count < maxCount) {
    count++;
    const result = await httpGet(`/api/tasks/${TASK_ID}`);
    
    if (result && result.success && result.data) {
      const task = result.data;
      console.log(`[${count}] 状态: ${task.status} | 阶段: ${task.progressStage} | 进度: ${task.progressCurrent}/${task.progressTotal} | OCR: ${task.ocrStatus} | A: ${task.extractionAStatus} | B: ${task.extractionBStatus} | C: ${task.comparisonStatus}`);
      
      if (task.status === 'completed' || task.status === 'failed') {
        console.log('\n=== 任务结束 ===');
        console.log('最终状态:', task.status);
        
        if (task.mergedResult) {
          console.log('\n=== 提取结果（合并后）===');
          try {
            const merged = JSON.parse(task.mergedResult);
            console.log('记录条数:', Array.isArray(merged) ? merged.length : '非数组');
            console.log('\n前2条记录预览:');
            const preview = Array.isArray(merged) ? merged.slice(0, 2) : [merged];
            console.log(JSON.stringify(preview, null, 2).substring(0, 8000));
          } catch (e) {
            console.log(task.mergedResult.substring(0, 8000));
          }
        } else if (task.extractionAResult) {
          console.log('\n=== 提取结果 A（无合并结果）===');
          try {
            const resultA = JSON.parse(task.extractionAResult);
            console.log('记录条数:', Array.isArray(resultA) ? resultA.length : '非数组');
            console.log(JSON.stringify(resultA, null, 2).substring(0, 5000));
          } catch (e) {
            console.log(task.extractionAResult.substring(0, 5000));
          }
        }
        
        if (task.errorMessage) {
          console.log('\n错误信息:', task.errorMessage);
        }
        
        break;
      }
    } else {
      console.log(`[${count}] 获取任务状态失败`);
    }
    
    await sleep(10000);
  }
  
  if (count >= maxCount) {
    console.log('超时，任务未完成');
  }
}

main().catch(console.error);

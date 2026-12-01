const fs = require('fs');
const FormData = require('form-data');
const http = require('http');

const pdfPath = 'W:\\Trae\\抗氢钢\\2026527 文献数据挖掘示例-天然气掺氢对X52M管材和焊缝力学性能指标影响研究\\天然气掺氢对X52M管材和焊缝力学性能指标影响研究.pdf';

const API_BASE = 'localhost';
const API_PORT = 3001;

function httpRequest(options, body = null) {
  return new Promise((resolve, reject) => {
    const req = http.request(options, (res) => {
      let data = '';
      res.setEncoding('utf8');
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
    if (body) req.write(body);
    req.end();
  });
}

function uploadFile(filePath) {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    form.append('files', fs.createReadStream(filePath));

    const options = {
      hostname: API_BASE,
      port: API_PORT,
      path: '/api/files/upload',
      method: 'POST',
      headers: form.getHeaders(),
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
    form.pipe(req);
  });
}

async function createBatchTask(payload) {
  const body = JSON.stringify(payload);
  const options = {
    hostname: API_BASE,
    port: API_PORT,
    path: '/api/tasks/batch',
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(body),
    },
  };
  return httpRequest(options, body);
}

async function main() {
  console.log('=== Upload PDF ===');
  const uploadResult = await uploadFile(pdfPath);
  console.log('Upload success:', uploadResult.success);
  const fileId = uploadResult.files[0].id;
  console.log('File ID:', fileId);
  
  console.log('');
  console.log('=== Create Task (v2 optimized prompt) ===');
  const taskPayload = {
    name: '测试-抗氢钢v2-优化后测试',
    fileIds: [fileId],
    modelAId: '7ee3f7b1-98b2-41b8-b2ed-560ae79c815b',
    modelBId: '7072e7ac-abdc-48a4-b774-6e8d968666d2',
    modelCId: '65f50d58-6fe6-441d-bb5f-4735dab936c6',
    promptTemplateId: 'abbbebe6-a8cb-4706-a015-944ce7460bf4',
    fieldConfigId: '7d731723-77ef-46f4-b107-196f680c3b79',
    stdType: 'literature',
  };
  
  const taskResult = await createBatchTask(taskPayload);
  console.log('Task created:', taskResult.taskIds);
  
  console.log('');
  console.log('Task ID:', taskResult.taskIds[0]);
  console.log('Wait for task completion, then check results');
}

main().catch(console.error);

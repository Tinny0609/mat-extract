const fs = require('fs');
const path = require('path');
const FormData = require('form-data');
const http = require('http');

const pdfPath = 'W:\\Trae\\抗氢钢\\2026527 文献数据挖掘示例-天然气掺氢对X52M管材和焊缝力学性能指标影响研究\\天然气掺氢对X52M管材和焊缝力学性能指标影响研究.pdf';

const API_BASE = 'localhost';
const API_PORT = 3001;

function httpRequest(options, body = null) {
  return new Promise((resolve, reject) => {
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
    if (body) req.write(body);
    req.end();
  });
}

async function uploadFile(filePath) {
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
  console.log('=== 上传PDF文件 ===');
  const uploadResult = await uploadFile(pdfPath);
  console.log('上传结果:', JSON.stringify(uploadResult, null, 2));

  if (!uploadResult.success || !uploadResult.files || uploadResult.files.length === 0) {
    console.error('文件上传失败');
    process.exit(1);
  }

  const fileId = uploadResult.files[0].id;
  console.log('\n文件ID:', fileId);

  console.log('\n=== 创建抗氢钢提取任务 ===');
  
  const taskPayload = {
    name: '测试-抗氢钢文献数据提取测试',
    fileIds: [fileId],
    modelAId: '7ee3f7b1-98b2-41b8-b2ed-560ae79c815b',
    modelBId: '7072e7ac-abdc-48a4-b774-6e8d968666d2',
    modelCId: '65f50d58-6fe6-441d-bb5f-4735dab936c6',
    promptTemplateId: 'abbbebe6-a8cb-4706-a015-944ce7460bf4',
    fieldConfigId: '7d731723-77ef-46f4-b107-196f680c3b79',
    stdType: 'literature',
  };

  const taskResult = await createBatchTask(taskPayload);
  console.log('任务创建结果:', JSON.stringify(taskResult, null, 2));

  if (taskResult.taskIds && taskResult.taskIds.length > 0) {
    console.log('\n✅ 任务创建成功！');
    console.log('任务ID列表:', taskResult.taskIds);
    console.log('请在前端页面查看任务进度: http://localhost:5175/#/tasks');
  } else {
    console.error('\n❌ 任务创建失败');
  }
}

main().catch(console.error);

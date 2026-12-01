const fs = require('fs');
const path = require('path');
const FormData = require('form-data');
const http = require('http');

const pdfPath = 'W:\\Trae\\抗氢钢\\2026527 文献数据挖掘示例-天然气掺氢对X52M管材和焊缝力学性能指标影响研究\\天然气掺氢对X52M管材和焊缝力学性能指标影响研究.pdf';

const form = new FormData();
form.append('files', fs.createReadStream(pdfPath));

const options = {
  hostname: 'localhost',
  port: 5174,
  path: '/api/files/upload',
  method: 'POST',
  headers: form.getHeaders(),
};

const req = http.request(options, (res) => {
  console.log('Status:', res.statusCode);
  console.log('Headers:', res.headers);
  let data = '';
  res.setEncoding('utf8');
  res.on('data', (chunk) => data += chunk);
  res.on('end', () => {
    console.log('Response body:');
    console.log(data.substring(0, 1000));
    try {
      const json = JSON.parse(data);
      console.log('');
      console.log('Parsed:');
      console.log('  success:', json.success);
      console.log('  files count:', json.files ? json.files.length : 'undefined');
    } catch (e) {
      console.log('Not JSON');
    }
  });
});

req.on('error', (e) => {
  console.log('Error:', e.message);
});

form.pipe(req);

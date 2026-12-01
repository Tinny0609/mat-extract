const http = require('http');

const options = {
  hostname: 'localhost',
  port: 5174,
  path: '/api/prompts',
  method: 'GET',
  headers: {
    'Accept': 'application/json',
    'Origin': 'http://localhost:5174',
  }
};

const req = http.request(options, (res) => {
  console.log('Status:', res.statusCode);
  console.log('Headers:', res.headers);
  let data = '';
  res.on('data', (chunk) => data += chunk);
  res.on('end', () => {
    console.log('Data length:', data.length);
    console.log('Data preview:', data.substring(0, 300));
  });
});

req.on('error', (e) => {
  console.log('Error:', e.message);
});

req.end();

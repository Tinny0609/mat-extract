const https = require('http');
const urls = ['/api/prompts', '/api/fields', '/api/models', '/api/tasks'];
urls.forEach(u => {
  const req = https.get({ hostname: 'localhost', port: 3001, path: u }, (res) => {
    let data = '';
    res.on('data', c => data += c);
    res.on('end', () => {
      const preview = data.length > 200 ? data.substring(0, 200) + '...' : data;
      console.log(`[${res.statusCode}] ${u}: ${preview}`);
    });
  });
  req.on('error', e => console.log(`[ERROR] ${u}: ${e.message}`));
});

const http = require('http');
const data = JSON.stringify({ reportId: 'vehicle-analytics' });
const options = {
  hostname: '127.0.0.1',
  port: 5000,
  path: '/api/reports/generate',
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(data),
    'x-client-id': '43',
    'x-role': 'admin'
  }
};
const req = http.request(options, res => {
  console.log('STATUS', res.statusCode);
  console.log('HEADERS', JSON.stringify(res.headers));
  let body = '';
  res.on('data', chunk => body += chunk);
  res.on('end', () => {
    console.log('BODY_PREVIEW', body.slice(0, 500));
    console.log('BODY_LENGTH', body.length);
  });
});
req.on('error', e => console.error('ERROR', e.message));
req.write(data);
req.end();

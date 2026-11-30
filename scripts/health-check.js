const http = require('http');

const targets = [
  { name: 'Backend API (/api/v1/health)', url: 'http://127.0.0.1:5000/api/v1/health' },
  { name: 'Backend Readiness (/api/v1/ready)', url: 'http://127.0.0.1:5000/api/v1/ready' },
  { name: 'Python AI Engine (/health)', url: 'http://127.0.0.1:8000/health' },
  { name: 'Frontend Vite Server', url: 'http://127.0.0.1:5173' },
];

function check(url) {
  return new Promise((resolve) => {
    const req = http.get(url, { timeout: 3000 }, (res) => {
      res.resume();
      resolve({ ok: res.statusCode >= 200 && res.statusCode < 400, status: res.statusCode });
    });
    req.on('error', (err) => resolve({ ok: false, error: err.code || err.message }));
    req.on('timeout', () => {
      req.destroy();
      resolve({ ok: false, error: 'TIMEOUT' });
    });
  });
}

(async () => {
  let allOk = true;
  for (const t of targets) {
    const res = await check(t.url);
    console.log(`${res.ok ? '[OK]' : '[DOWN]'} ${t.name} -> ${res.status || res.error}`);
    if (!res.ok) allOk = false;
  }
  process.exit(allOk ? 0 : 1);
})();

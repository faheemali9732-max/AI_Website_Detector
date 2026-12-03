const http = require('http');

const targets = [
  { name: 'Backend API (/api/v1/health)', url: 'http://127.0.0.1:5000/api/v1/health' },
  { name: 'Backend Readiness (/api/v1/ready)', url: 'http://127.0.0.1:5000/api/v1/ready' },
  { name: 'Python AI Engine (/health)', url: 'http://127.0.0.1:8000/health' },
  { name: 'Frontend Vite Server (/)', url: 'http://127.0.0.1:5173/' },
];

function check(url) {
  return new Promise((resolve) => {
    const start = Date.now();
    const req = http.get(url, { timeout: 3500 }, (res) => {
      res.resume();
      resolve({ ok: res.statusCode === 200, status: res.statusCode, ms: Date.now() - start });
    });
    req.on('error', (err) => resolve({ ok: false, error: err.code || err.message, ms: Date.now() - start }));
    req.on('timeout', () => {
      req.destroy();
      resolve({ ok: false, error: 'TIMEOUT', ms: Date.now() - start });
    });
  });
}

(async () => {
  let allOk = true;
  for (const t of targets) {
    const res = await check(t.url);
    console.log(`${res.ok ? '[OK 200]' : '[DOWN]  '} ${t.name} -> ${res.status || res.error} (${res.ms}ms)`);
    if (!res.ok) allOk = false;
  }
  process.exit(allOk ? 0 : 1);
})();

const net = require('net');
const { spawn } = require('child_process');
const path = require('path');

const root = path.resolve(__dirname, '..');

function isPortOpen(port, host = '127.0.0.1') {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    socket.setTimeout(800);
    socket.on('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.on('timeout', () => {
      socket.destroy();
      resolve(false);
    });
    socket.on('error', () => {
      resolve(false);
    });
    socket.connect(port, host);
  });
}

(async () => {
  const ports = [
    { port: Number(process.env.BACKEND_PORT || 5000), name: 'Backend API' },
    { port: Number(process.env.AI_ENGINE_PORT || 8000), name: 'Python AI Engine' },
    { port: Number(process.env.FRONTEND_PORT || 5173), name: 'React Frontend (Vite)' },
  ];

  const occupied = [];
  for (const item of ports) {
    if (await isPortOpen(item.port, '127.0.0.1')) {
      occupied.push(item);
    }
  }

  if (occupied.length > 0) {
    console.error('\n[AI Website Detector] Port conflict detected — duplicate processes prevented:');
    occupied.forEach((o) => console.error(`  - Port ${o.port} (${o.name}) is already in use.`));
    console.error('Stop existing dev servers or run "npm run health" to inspect running services.\n');
    process.exit(1);
  }

  console.log('\n==============================================================');
  console.log('  AI Website Detector — Detect. Verify. Protect.');
  console.log('==============================================================');
  console.log('  Open Frontend in Browser : http://localhost:5173/');
  console.log('  Backend REST API         : http://localhost:5000/api/v1');
  console.log('  API Docs (Swagger)       : http://localhost:5000/api/docs');
  console.log('  Python AI Microservice   : http://127.0.0.1:8000/health');
  console.log('==============================================================\n');

  const bin = path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'concurrently.cmd' : 'concurrently');
  const commandBin = process.platform === 'win32' ? `"${bin}"` : bin;
  const child = spawn(
    commandBin,
    [
      '-n',
      'BACKEND,AI_ENGINE,FRONTEND',
      '-c',
      'cyan,magenta,green',
      'npm --prefix backend run dev',
      'py ai_engine/app.py',
      'npm --prefix frontend run dev',
    ],
    { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' }
  );

  child.on('exit', (code) => process.exit(code ?? 0));
})();

const fs = require('fs');
const http = require('http');
const net = require('net');
const dns = require('dns');
const path = require('path');
const { spawn, execSync } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '..');
const LOGS_DIR = path.join(ROOT_DIR, 'logs');
const LOCK_FILE = path.join(LOGS_DIR, 'supervisor.lock.json');
const PIDS_FILE = path.join(LOGS_DIR, 'supervisor.pids.json');
const STOP_FLAG = path.join(LOGS_DIR, 'supervisor.stop.flag');
const STATUS_FILE = path.join(LOGS_DIR, 'supervisor-status.json');
const MAIN_LOG_FILE = path.join(LOGS_DIR, 'supervisor.log');

const PORTS = {
  aiEngine: Number(process.env.AI_ENGINE_PORT || 8000),
  backend: Number(process.env.BACKEND_PORT || 5000),
  frontend: Number(process.env.FRONTEND_PORT || 5173),
};

const ENDPOINTS = [
  { key: 'aiEngineHealth', service: 'aiEngine', name: 'Python AI Engine (/health)', url: `http://127.0.0.1:${PORTS.aiEngine}/health` },
  { key: 'backendHealth', service: 'backend', name: 'Backend API (/api/v1/health)', url: `http://127.0.0.1:${PORTS.backend}/api/v1/health` },
  { key: 'backendReady', service: 'backend', name: 'Backend Readiness (/api/v1/ready)', url: `http://127.0.0.1:${PORTS.backend}/api/v1/ready` },
  { key: 'frontendRoot', service: 'frontend', name: 'Frontend Vite Server (/)', url: `http://127.0.0.1:${PORTS.frontend}/` },
];

const MAX_LOG_BYTES = 2 * 1024 * 1024;
const CHECK_INTERVAL_MS = 10000;
const BASE_BACKOFF_MS = 10000;
const MAX_BACKOFF_MS = 80000;
const MAX_RESTARTS_PER_WINDOW = 5;
const RESTART_WINDOW_MS = 10 * 60 * 1000;
const HEALTHY_RESET_MS = 120 * 1000;

function ensureLogsDir() {
  if (!fs.existsSync(LOGS_DIR)) {
    fs.mkdirSync(LOGS_DIR, { recursive: true });
  }
}

function rotateLogIfNeeded(filePath) {
  try {
    if (fs.existsSync(filePath) && fs.statSync(filePath).size > MAX_LOG_BYTES) {
      const backup = `${filePath}.prev`;
      if (fs.existsSync(backup)) fs.unlinkSync(backup);
      fs.renameSync(filePath, backup);
    }
  } catch {
    // ignore log rotation error
  }
}

function logEvent(level, message, extra = null) {
  ensureLogsDir();
  rotateLogIfNeeded(MAIN_LOG_FILE);
  const ts = new Date().toISOString();
  const suffix = extra ? ` ${JSON.stringify(extra)}` : '';
  const line = `[${ts}] [${level}] ${message}${suffix}`;
  try {
    fs.appendFileSync(MAIN_LOG_FILE, `${line}\n`, 'utf8');
  } catch {
    // ignore disk log errors
  }
  if (process.argv[2] !== 'daemon') {
    console.log(line);
  }
}

function readJsonSafe(filePath, fallback = null) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJsonSafe(filePath, data) {
  ensureLogsDir();
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
}

function isPidAlive(pid) {
  if (!pid || Number.isNaN(Number(pid))) return false;
  try {
    process.kill(Number(pid), 0);
    return true;
  } catch (err) {
    return err?.code === 'EPERM';
  }
}

function terminateProcessTree(pid, label = 'process') {
  if (!pid || !isPidAlive(pid)) return false;
  try {
    if (process.platform === 'win32') {
      execSync(`taskkill /PID ${Number(pid)} /T /F`, { stdio: 'ignore' });
    } else {
      process.kill(-Number(pid), 'SIGKILL');
    }
    logEvent('INFO', `Stopped managed ${label} (PID ${pid}).`);
    return true;
  } catch (err) {
    try {
      process.kill(Number(pid), 'SIGTERM');
      return true;
    } catch {
      logEvent('WARN', `Could not stop ${label} (PID ${pid}): ${err.message}`);
      return false;
    }
  }
}

function isPortListening(port, host = '127.0.0.1') {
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
    socket.on('error', () => resolve(false));
    socket.connect(port, host);
  });
}

function checkHttp200(url, timeoutMs = 4000) {
  return new Promise((resolve) => {
    const start = Date.now();
    const req = http.get(url, { timeout: timeoutMs }, (res) => {
      let body = '';
      res.on('data', (chunk) => {
        if (body.length < 2048) body += chunk.toString();
      });
      res.on('end', () => {
        let parsed = null;
        try {
          parsed = JSON.parse(body);
        } catch {
          // HTML or non-JSON (e.g. Vite root)
        }
        resolve({
          ok: res.statusCode === 200,
          statusCode: res.statusCode,
          latencyMs: Date.now() - start,
          json: parsed,
        });
      });
    });
    req.on('error', (err) => {
      resolve({ ok: false, statusCode: 0, error: err.code || err.message, latencyMs: Date.now() - start });
    });
    req.on('timeout', () => {
      req.destroy();
      resolve({ ok: false, statusCode: 0, error: 'TIMEOUT', latencyMs: Date.now() - start });
    });
  });
}

function checkInternetAvailable() {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), 2500);
    dns.lookup('dns.google', (err) => {
      clearTimeout(timer);
      if (!err) return resolve(true);
      dns.lookup('github.com', (err2) => resolve(!err2));
    });
  });
}

function resolvePythonExecutable() {
  if (process.platform === 'win32') {
    for (const candidate of ['py', 'python']) {
      try {
        const resolved = execSync(`${candidate} -c "import flask, sys; print(sys.executable)"`, {
          cwd: ROOT_DIR,
          stdio: ['ignore', 'pipe', 'ignore'],
        })
          .toString()
          .trim()
          .split(/\r?\n/)[0];
        if (resolved && fs.existsSync(resolved)) return resolved;
      } catch {
        // try next
      }
    }
  }
  return process.platform === 'win32' ? 'py' : 'python3';
}

function spawnManagedService(serviceKey, pythonCmd) {
  ensureLogsDir();
  const outPath = path.join(LOGS_DIR, `${serviceKey}.stdout.log`);
  const errPath = path.join(LOGS_DIR, `${serviceKey}.stderr.log`);
  rotateLogIfNeeded(outPath);
  rotateLogIfNeeded(errPath);
  const outFd = fs.openSync(outPath, 'a');
  const errFd = fs.openSync(errPath, 'a');

  let cmd = process.execPath;
  let args = [];
  let cwd = ROOT_DIR;

  if (serviceKey === 'aiEngine') {
    cmd = pythonCmd;
    args = [path.join(ROOT_DIR, 'ai_engine', 'app.py')];
  } else if (serviceKey === 'backend') {
    cmd = process.execPath;
    args = [path.join(ROOT_DIR, 'backend', 'src', 'server.js')];
  } else if (serviceKey === 'frontend') {
    cmd = process.execPath;
    args = [
      path.join(ROOT_DIR, 'frontend', 'node_modules', 'vite', 'bin', 'vite.js'),
      '--host',
      '--port',
      String(PORTS.frontend),
    ];
    cwd = path.join(ROOT_DIR, 'frontend');
  } else {
    throw new Error(`Unknown service key: ${serviceKey}`);
  }

  const child = spawn(cmd, args, {
    cwd,
    env: { ...process.env },
    detached: false,
    windowsHide: true,
    stdio: ['ignore', outFd, errFd],
  });

  fs.closeSync(outFd);
  fs.closeSync(errFd);

  logEvent('INFO', `Started ${serviceKey} (PID ${child.pid})`, { cmd: path.basename(cmd), args });
  return child;
}

async function waitForEndpointHttp200(url, timeoutMs = 25000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const res = await checkHttp200(url, 2500);
    if (res.ok) return res;
    await new Promise((r) => setTimeout(r, 750));
  }
  return checkHttp200(url, 2500);
}

async function waitForAllHealthy(timeoutMs = 60000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const results = await Promise.all(ENDPOINTS.map(async (ep) => ({ ...ep, ...(await checkHttp200(ep.url, 3000)) })));
    if (results.every((r) => r.ok)) {
      return { allOk: true, results };
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  const finalResults = await Promise.all(ENDPOINTS.map(async (ep) => ({ ...ep, ...(await checkHttp200(ep.url, 3000)) })));
  return { allOk: finalResults.every((r) => r.ok), results: finalResults };
}

function openBrowserUrl(targetUrl = `http://localhost:${PORTS.frontend}/`) {
  try {
    if (process.platform === 'win32') {
      const chromePaths = [
        path.join(process.env.PROGRAMFILES || 'C:\\Program Files', 'Google\\Chrome\\Application\\chrome.exe'),
        path.join(process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'Google\\Chrome\\Application\\chrome.exe'),
        path.join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe'),
      ].filter((p) => p && fs.existsSync(p));

      if (chromePaths.length > 0) {
        const child = spawn(chromePaths[0], [targetUrl], { detached: true, stdio: 'ignore' });
        child.unref();
        return 'chrome';
      }
      const child = spawn('cmd', ['/c', 'start', '', targetUrl], { detached: true, windowsHide: true, stdio: 'ignore' });
      child.unref();
      return 'default-browser';
    }
    return 'unsupported-os';
  } catch (err) {
    logEvent('WARN', `Failed to launch browser: ${err.message}`);
    return 'error';
  }
}

async function runDaemon() {
  ensureLogsDir();
  if (fs.existsSync(STOP_FLAG)) {
    logEvent('INFO', 'Intentional stop flag is present; daemon will not start until explicitly cleared.');
    process.exit(0);
  }

  const existingLock = readJsonSafe(LOCK_FILE);
  if (existingLock?.pid && existingLock.pid !== process.pid && isPidAlive(existingLock.pid)) {
    logEvent('INFO', `Supervisor daemon already running (PID ${existingLock.pid}); duplicate prevented.`);
    process.exit(0);
  }

  writeJsonSafe(LOCK_FILE, { pid: process.pid, startedAt: new Date().toISOString() });
  const pythonCmd = resolvePythonExecutable();

  const managed = {
    aiEngine: { child: null, pid: null, failCount: 0, readyFailCount: 0, restarts: [], nextAllowedAt: 0, healthySince: 0 },
    backend: { child: null, pid: null, failCount: 0, readyFailCount: 0, restarts: [], nextAllowedAt: 0, healthySince: 0 },
    frontend: { child: null, pid: null, failCount: 0, readyFailCount: 0, restarts: [], nextAllowedAt: 0, healthySince: 0 },
  };

  function persistPids() {
    writeJsonSafe(PIDS_FILE, {
      supervisorPid: process.pid,
      aiEngine: managed.aiEngine.pid,
      backend: managed.backend.pid,
      frontend: managed.frontend.pid,
      updatedAt: new Date().toISOString(),
    });
  }

  function shutdownAll(reason = 'signal') {
    logEvent('INFO', `Supervisor shutting down (${reason})...`);
    terminateProcessTree(managed.frontend.pid, 'frontend');
    terminateProcessTree(managed.backend.pid, 'backend');
    terminateProcessTree(managed.aiEngine.pid, 'aiEngine');
    try {
      if (fs.existsSync(LOCK_FILE)) fs.unlinkSync(LOCK_FILE);
      if (fs.existsSync(PIDS_FILE)) fs.unlinkSync(PIDS_FILE);
    } catch {
      // ignore cleanup error
    }
    process.exit(0);
  }

  process.on('SIGINT', () => shutdownAll('SIGINT'));
  process.on('SIGTERM', () => shutdownAll('SIGTERM'));

  async function ensureServiceRunning(serviceKey, checkUrl, waitMs) {
    const current = await checkHttp200(checkUrl, 2500);
    if (current.ok) {
      logEvent('INFO', `${serviceKey} already healthy (HTTP 200) — reusing existing instance without duplicate spawn.`);
      managed[serviceKey].healthySince = Date.now();
      return true;
    }
    if (await isPortListening(PORTS[serviceKey])) {
      logEvent('WARN', `Port ${PORTS[serviceKey]} already open for ${serviceKey}, waiting for HTTP 200 readiness...`);
      const res = await waitForEndpointHttp200(checkUrl, 10000);
      if (res.ok) return true;
    }

    const child = spawnManagedService(serviceKey, pythonCmd);
    managed[serviceKey].child = child;
    managed[serviceKey].pid = child.pid;
    managed[serviceKey].restarts.push(Date.now());
    persistPids();

    child.on('exit', (code, signal) => {
      logEvent('WARN', `${serviceKey} exited unexpectedly (code=${code}, signal=${signal}).`);
      managed[serviceKey].child = null;
      managed[serviceKey].pid = null;
      persistPids();
    });

    const ready = await waitForEndpointHttp200(checkUrl, waitMs);
    if (ready.ok) {
      managed[serviceKey].healthySince = Date.now();
      logEvent('INFO', `${serviceKey} passed startup check (${ready.statusCode} in ${ready.latencyMs}ms).`);
      return true;
    }
    logEvent('WARN', `${serviceKey} started but did not yet report HTTP 200`, ready);
    return false;
  }

  function scheduleBoundedRestart(serviceKey, reason) {
    const state = managed[serviceKey];
    const now = Date.now();
    state.restarts = state.restarts.filter((ts) => now - ts < RESTART_WINDOW_MS);

    if (now < state.nextAllowedAt) {
      return;
    }

    if (state.restarts.length >= MAX_RESTARTS_PER_WINDOW) {
      state.nextAllowedAt = now + 5 * 60 * 1000;
      logEvent('ERROR', `${serviceKey} reached bounded restart limit (${MAX_RESTARTS_PER_WINDOW} in 10m); pausing recovery for 5m (${reason}).`);
      return;
    }

    const attemptIdx = state.restarts.length;
    const backoff = Math.min(BASE_BACKOFF_MS * 2 ** Math.max(0, attemptIdx - 1), MAX_BACKOFF_MS);
    terminateProcessTree(state.pid, serviceKey);
    state.pid = null;
    state.child = null;
    state.failCount = 0;
    state.readyFailCount = 0;
    state.nextAllowedAt = now + backoff;

    logEvent('WARN', `Auto-recovering ${serviceKey} (${reason}); backoff ceiling=${backoff}ms...`);
    const child = spawnManagedService(serviceKey, pythonCmd);
    state.child = child;
    state.pid = child.pid;
    state.restarts.push(now);
    persistPids();

    child.on('exit', (code, signal) => {
      logEvent('WARN', `${serviceKey} exited (code=${code}, signal=${signal}).`);
      state.child = null;
      state.pid = null;
      persistPids();
    });
  }

  logEvent('INFO', 'Starting AI Website Detector supervision sequence...');
  const onlineAtStart = await checkInternetAvailable();
  logEvent(onlineAtStart ? 'INFO' : 'WARN', onlineAtStart ? 'Internet connectivity check passed.' : 'Internet unavailable at startup — Atlas/external lookups may degrade until reconnected.');

  // Controlled sequencing: AI Engine -> Backend -> Frontend
  await ensureServiceRunning('aiEngine', ENDPOINTS[0].url, 25000);
  await ensureServiceRunning('backend', ENDPOINTS[1].url, 30000);
  await ensureServiceRunning('frontend', ENDPOINTS[3].url, 25000);
  persistPids();

  let runningCycle = false;
  setInterval(async () => {
    if (runningCycle) return;
    runningCycle = true;
    try {
      if (fs.existsSync(STOP_FLAG)) {
        shutdownAll('intentional stop flag detected');
        return;
      }

      const [aiRes, beHealth, beReady, feRes, internetOk] = await Promise.all([
        checkHttp200(ENDPOINTS[0].url, 3500),
        checkHttp200(ENDPOINTS[1].url, 3500),
        checkHttp200(ENDPOINTS[2].url, 3500),
        checkHttp200(ENDPOINTS[3].url, 3500),
        checkInternetAvailable(),
      ]);

      const now = Date.now();
      const checks = [
        { key: 'aiEngine', res: aiRes, label: 'Python AI Engine' },
        { key: 'backend', res: beHealth, readyRes: beReady, label: 'Backend API' },
        { key: 'frontend', res: feRes, label: 'React Frontend' },
      ];

      for (const item of checks) {
        const st = managed[item.key];
        if (item.res.ok) {
          if (st.failCount > 0) {
            logEvent('INFO', `${item.label} recovered to HTTP 200.`);
          }
          st.failCount = 0;
          if (!st.healthySince) st.healthySince = now;
          if (now - st.healthySince >= HEALTHY_RESET_MS && st.restarts.length > 0) {
            st.restarts = [];
            st.nextAllowedAt = 0;
          }
        } else {
          st.healthySince = 0;
          st.failCount += 1;
          if (st.failCount >= 2 || (st.pid && !isPidAlive(st.pid))) {
            scheduleBoundedRestart(item.key, `health=${item.res.statusCode || item.res.error}`);
          }
        }

        // Handle backend DB readiness degradation cleanly across temporary internet drops
        if (item.key === 'backend' && item.res.ok && item.readyRes && !item.readyRes.ok) {
          st.readyFailCount += 1;
          if (!internetOk) {
            if (st.readyFailCount === 1 || st.readyFailCount % 6 === 0) {
              logEvent('WARN', 'Internet offline: backend liveness is 200 OK while /ready awaits MongoDB Atlas reconnection.');
            }
          } else if (st.readyFailCount >= 4) {
            scheduleBoundedRestart('backend', 'internet online but /ready remained 503 after 40s');
          }
        } else if (item.key === 'backend' && item.readyRes?.ok) {
          st.readyFailCount = 0;
        }
      }

      writeJsonSafe(STATUS_FILE, {
        checkedAt: new Date().toISOString(),
        supervisorPid: process.pid,
        internetAvailable: internetOk,
        allEndpointsHttp200: aiRes.ok && beHealth.ok && beReady.ok && feRes.ok,
        endpoints: {
          aiEngineHealth: aiRes,
          backendHealth: beHealth,
          backendReady: beReady,
          frontendRoot: feRes,
        },
        managedPids: {
          aiEngine: managed.aiEngine.pid,
          backend: managed.backend.pid,
          frontend: managed.frontend.pid,
        },
      });
    } finally {
      runningCycle = false;
    }
  }, CHECK_INTERVAL_MS);
}

async function cmdStart(options = {}) {
  ensureLogsDir();
  if (fs.existsSync(STOP_FLAG)) {
    fs.unlinkSync(STOP_FLAG);
  }

  const lock = readJsonSafe(LOCK_FILE);
  if (lock?.pid && isPidAlive(lock.pid)) {
    logEvent('INFO', `Supervisor already active (PID ${lock.pid}). Verifying all 4 endpoints...`);
  } else {
    const child = spawn(process.execPath, [__filename, 'daemon'], {
      cwd: ROOT_DIR,
      detached: true,
      windowsHide: true,
      stdio: 'ignore',
    });
    child.unref();
    logEvent('INFO', `Launched AI Website Detector background supervisor (PID ${child.pid}).`);
  }

  const { allOk, results } = await waitForAllHealthy(65000);
  results.forEach((r) => {
    console.log(`${r.ok ? '[HTTP 200 OK]' : '[NOT READY]'} ${r.name} -> ${r.statusCode || r.error}`);
  });

  if (options.openBrowser) {
    const launched = openBrowserUrl(`http://localhost:${PORTS.frontend}/`);
    console.log(`[Launcher] Opened http://localhost:${PORTS.frontend}/ via ${launched}.`);
  }

  process.exit(allOk ? 0 : 1);
}

function cmdStop() {
  ensureLogsDir();
  fs.writeFileSync(STOP_FLAG, `Stopped intentionally at ${new Date().toISOString()}\n`, 'utf8');

  const pids = readJsonSafe(PIDS_FILE, {});
  const lock = readJsonSafe(LOCK_FILE, {});

  terminateProcessTree(pids.frontend, 'frontend');
  terminateProcessTree(pids.backend, 'backend');
  terminateProcessTree(pids.aiEngine, 'aiEngine');
  terminateProcessTree(pids.supervisorPid || lock?.pid, 'supervisor');

  [LOCK_FILE, PIDS_FILE].forEach((f) => {
    try {
      if (fs.existsSync(f)) fs.unlinkSync(f);
    } catch {
      // ignore
    }
  });

  console.log('[AI Website Detector] All managed application services stopped cleanly. Auto-recovery is paused until next start.');
}

async function cmdStatus() {
  const lock = readJsonSafe(LOCK_FILE);
  const pids = readJsonSafe(PIDS_FILE, {});
  const stoppedIntentionally = fs.existsSync(STOP_FLAG);
  const supervisorAlive = Boolean(lock?.pid && isPidAlive(lock.pid));

  console.log('=== AI Website Detector — Runtime Status ===');
  console.log(`Supervisor Daemon : ${supervisorAlive ? `RUNNING (PID ${lock.pid})` : 'STOPPED'}`);
  console.log(`Intentional Stop  : ${stoppedIntentionally ? 'YES (recovery paused)' : 'NO'}`);
  if (pids?.updatedAt) {
    console.log(`Managed PIDs      : AI=${pids.aiEngine || 'external/none'}, Backend=${pids.backend || 'external/none'}, Frontend=${pids.frontend || 'external/none'}`);
  }

  let allOk = true;
  for (const ep of ENDPOINTS) {
    const res = await checkHttp200(ep.url, 3000);
    if (!res.ok) allOk = false;
    console.log(`${res.ok ? '[HTTP 200]' : '[DOWN]    '} ${ep.name.padEnd(36)} -> ${res.statusCode || res.error} (${res.latencyMs}ms)`);
  }
  console.log(`Diagnostic Log    : ${MAIN_LOG_FILE}`);
  process.exit(allOk ? 0 : 1);
}

(async () => {
  const command = (process.argv[2] || 'status').toLowerCase();
  const openBrowser = process.argv.includes('--open-browser') || process.argv.includes('--open');

  if (command === 'daemon') {
    await runDaemon();
    return;
  }
  if (command === 'start') {
    await cmdStart({ openBrowser });
    return;
  }
  if (command === 'stop') {
    cmdStop();
    return;
  }
  if (command === 'restart') {
    cmdStop();
    await new Promise((r) => setTimeout(r, 1500));
    await cmdStart({ openBrowser });
    return;
  }
  if (command === 'wait') {
    const { allOk, results } = await waitForAllHealthy(65000);
    results.forEach((r) => console.log(`${r.ok ? '[HTTP 200]' : '[DOWN]'} ${r.name} -> ${r.statusCode || r.error}`));
    if (openBrowser && allOk) openBrowserUrl(`http://localhost:${PORTS.frontend}/`);
    process.exit(allOk ? 0 : 1);
  }
  await cmdStatus();
})();

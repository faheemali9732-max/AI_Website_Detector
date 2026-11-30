const { execSync } = require('child_process');
const path = require('path');

const root = path.resolve(__dirname, '..');
const run = (cmd) => {
  console.log(`\n=== Running: ${cmd} ===`);
  execSync(cmd, { cwd: root, stdio: 'inherit' });
};

run('npm --prefix backend test');
run('npm --prefix frontend test');
run('py -m pytest ai_engine/tests -v');
console.log('\nAll automated test suites passed.');

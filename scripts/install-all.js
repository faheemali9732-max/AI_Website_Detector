const { execSync } = require('child_process');
const path = require('path');

const root = path.resolve(__dirname, '..');
const run = (cmd, cwd = root) => {
  console.log(`\n> ${cmd}`);
  execSync(cmd, { cwd, stdio: 'inherit' });
};

run('npm install');
run('npm --prefix backend install');
run('npm --prefix frontend install');
run('py -m pip install -r ai_engine/requirements.txt');
console.log('\nAll AI Website Detector dependencies installed.');

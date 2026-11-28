'use strict';

const path = require('path');
const { spawn } = require('child_process');
const electron = require('electron');

const child = spawn(electron, ['.'], {
  cwd: path.join(__dirname, '..'),
  env: { ...process.env, SNOWSCREEN_DEMO: '1' },
  stdio: 'inherit',
});

child.on('exit', (code) => process.exit(code == null ? 0 : code));

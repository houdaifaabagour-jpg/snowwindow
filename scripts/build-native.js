'use strict';

/**
 * Builds the native macOS windowinfo helper when installing or packaging on macOS.
 * Uses Universal Binary (arm64 + x86_64) via lipo when Xcode SDK targets exist,
 * falling back cleanly to native host swiftc or exiting 0 when swiftc is absent.
 */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

if (process.platform !== 'darwin') {
  process.exit(0);
}

const root = path.join(__dirname, '..');
const src = path.join(root, 'native', 'windowinfo.swift');
const buildDir = path.join(root, 'build');
const out = path.join(buildDir, 'windowinfo');
const universal = process.argv.includes('--universal');

if (!fs.existsSync(src)) {
  process.exit(0);
}

fs.mkdirSync(buildDir, { recursive: true });

function hasCmd(cmd, args) {
  try {
    execFileSync(cmd, args, { stdio: 'ignore' });
    return true;
  } catch (_) {
    return false;
  }
}

if (!hasCmd('swiftc', ['--version'])) {
  if (fs.existsSync(out)) {
    try {
      fs.chmodSync(out, 0o755);
    } catch (_) {}
  }
  console.log('[snowscreen] swiftc not installed — keeping existing helper or JXA fallback');
  process.exit(0);
}

const armOut = `${out}.arm64`;
const x64Out = `${out}.x86_64`;

let builtUniversal = false;
if (universal) {
  try {
    execFileSync('swiftc', ['-O', '-target', 'arm64-apple-macos11.0', '-o', armOut, src], { stdio: 'inherit' });
    execFileSync('swiftc', ['-O', '-target', 'x86_64-apple-macos11.0', '-o', x64Out, src], { stdio: 'inherit' });
    execFileSync('lipo', ['-create', '-output', out, armOut, x64Out], { stdio: 'inherit' });
    builtUniversal = true;
    console.log('[snowscreen] built universal (arm64 + x86_64) build/windowinfo');
  } catch (err) {
    console.warn('[snowscreen] universal build unavailable, falling back to host arch:', err.message);
  } finally {
    for (const f of [armOut, x64Out]) {
      try {
        if (fs.existsSync(f)) fs.unlinkSync(f);
      } catch (_) {}
    }
  }
}

if (!builtUniversal) {
  execFileSync('swiftc', ['-O', '-o', out, src], { stdio: 'inherit' });
  console.log(`[snowscreen] built native (${process.arch}) build/windowinfo`);
}

try {
  fs.chmodSync(out, 0o755);
} catch (_) {}

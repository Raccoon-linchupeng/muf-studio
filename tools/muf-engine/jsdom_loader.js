/* ============================================================================
 * jsdom_loader.js —— 统一的 jsdom 载入器
 * ----------------------------------------------------------------------------
 * 为什么要有这个文件（2026-10-19）：
 *   10 个 probe_*.js 各自写死了一台机器上的绝对路径（C:/Users/.../jsdom），
 *   换机 / CI / 协作者必然失败。这里把"怎么找 jsdom"收敛成一处，
 *   所有探针改成 `require('./jsdom_loader')`。
 *
 * 查找顺序（先命中先用）：
 *   1. NODE_PATH 里的各目录
 *   2. 本地 node_modules（npm ci 后）
 *   3. MUF_NODE_WS/node_modules
 *   4. ~/.workbuddy/binaries/node/workspace/node_modules（WorkBuddy 托管工作区回退）
 *
 * 用法：const J = require('./jsdom_loader');
 * 失败时抛出带修复命令的 Error（不静默回退，避免"测试假绿"）。
 * ========================================================================== */
'use strict';
const path = require('path');
const os = require('os');

function load() {
  const tries = [];
  (process.env.NODE_PATH || '').split(path.delimiter).filter(Boolean)
    .forEach(p => tries.push(path.join(p, 'jsdom')));
  tries.push('jsdom');
  if (process.env.MUF_NODE_WS) tries.push(path.join(process.env.MUF_NODE_WS, 'node_modules', 'jsdom'));
  tries.push(path.join(os.homedir(), '.workbuddy', 'binaries', 'node', 'workspace', 'node_modules', 'jsdom'));

  const errors = [];
  for (const t of tries) {
    try { return require(t); } catch (e) { errors.push(t + ' → ' + e.code); }
  }
  throw new Error(
    '找不到 jsdom。请先在本目录运行 `npm ci`（或 `npm install`），或设置 NODE_PATH / MUF_NODE_WS。\n' +
    '已尝试：\n  ' + errors.join('\n  ')
  );
}

module.exports = load();

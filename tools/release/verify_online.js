#!/usr/bin/env node
/**
 * 线上一致性校验：本地 dist 与 muf-demo.pages.dev **到底是不是同一份**。
 *
 * 为什么要有它：2026-11-23 实测线上 `build:29d91ab (2026-11-20)`，本地 dist 已是 `1649dc2`，
 * 中间隔着 3 个提交 + 一整批未提交改动（C1 / 征途修复 / 战报面板）——而**没有任何一格闸门会发现**。
 * 本项目历史上还有一次「以为上线了，其实 dist 是两小时前的构建」，玩家看不到新功能。
 *
 * 用法：
 *   node tools/release/verify_online.js                      # 默认 https://muf-demo.pages.dev
 *   node tools/release/verify_online.js https://xxx.yyy      # 指定地址
 * 退出码：0 一致 · 1 不一致（要重新上传） · 2 网络/解析失败
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const DIST = path.join(ROOT, 'dist', 'index.html');
const URL_ = process.argv[2] || 'https://muf-demo.pages.dev';

const stampOf = (html) => {
  const m = /window\.MUF_VERSION=(\{[^}]*\})/.exec(html);
  if (!m) return null;
  try { return JSON.parse(m[1]); } catch (e) { return null; }
};

(async () => {
  if (!fs.existsSync(DIST)) {
    console.log('❌ 本地没有 dist/index.html —— 先 python tools/release/build.py');
    process.exit(2);
  }
  const localHtml = fs.readFileSync(DIST, 'utf8');
  const local = stampOf(localHtml);
  const localSha = crypto.createHash('sha256').update(fs.readFileSync(DIST)).digest('hex');
  if (!local) {
    console.log('❌ 本地 dist 没有构建戳（不是 build.py 产物？）');
    process.exit(2);
  }
  console.log('本地  : v' + local.version + ' · build ' + local.build + ' · ' + local.date +
    ' · dirty=' + local.dirty + ' · ' + fs.statSync(DIST).size + ' B · ' + localSha.slice(0, 16));

  let onlineHtml;
  try {
    const r = await fetch(URL_, { redirect: 'follow' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    onlineHtml = await r.text();
  } catch (e) {
    console.log('❌ 取线上失败：' + e.message + '（网络/代理问题，不代表线上是旧的）');
    process.exit(2);
  }
  const online = stampOf(onlineHtml);
  if (!online) {
    console.log('❌ 线上页面里没有构建戳 —— 可能被 CDN 换了页，或上传的不是 build.py 产物');
    process.exit(1);
  }
  console.log('线上  : v' + online.version + ' · build ' + online.build + ' · ' + online.date +
    ' · dirty=' + online.dirty + ' · ' + Buffer.byteLength(onlineHtml, 'utf8') + ' B');

  const same = online.version === local.version && online.build === local.build && online.dirty === local.dirty;
  if (same) {
    console.log('\n✅ 线上 = 本地 dist（版本/提交/dirty 位全一致），玩家看到的就是这一份');
    process.exit(0);
  }

  console.log('\n❌ 线上 ≠ 本地 dist —— 玩家看到的是旧包');
  if (online.build && online.build !== local.build) {
    let behind = '';
    try {
      behind = execSync('git rev-list --count ' + online.build + '..HEAD', { cwd: ROOT, encoding: 'utf8' }).trim();
    } catch (e) { /* 线上 build 可能是本地没有的提交 */ }
    console.log('   线上 build ' + online.build + ' → 本地 HEAD ' + local.build +
      (behind ? '（线上落后 ' + behind + ' 个提交）' : ''));
  }
  if (online.version !== local.version) {
    console.log('   线上版本 v' + online.version + ' → 本地 v' + local.version);
  }
  if (online.dirty !== local.dirty) {
    console.log('   dirty 位不同：线上 ' + online.dirty + ' / 本地 ' + local.dirty +
      '（线上是脏构建 = 上传了未提交的产物）');
  }
  console.log('   ⇒ 处理：重新 python tools/release/build.py，然后把 **整个 dist 文件夹**传上 Cloudflare');
  process.exit(1);
})();

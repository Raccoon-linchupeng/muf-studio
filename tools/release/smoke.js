/* 发布物冒烟检查（静态，不启动浏览器）
 * 目的：确保 dist/index.html 是"能单独发出去"的那一份，而不是开发构建。
 * 用法：node tools/release/smoke.js [dist目录]
 * 退出码：0 = 通过；1 = 失败
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.dirname(path.dirname(__dirname));
const DIST = process.argv[2] ? path.resolve(process.argv[2]) : path.join(ROOT, 'dist');
const INDEX = path.join(DIST, 'index.html');
const VER = fs.readFileSync(path.join(ROOT, 'VERSION'), 'utf8').trim();

const fails = [];
function chk(ok, msg) { console.log((ok ? '✅ ' : '❌ ') + msg); if (!ok) fails.push(msg); }

if (!fs.existsSync(INDEX)) {
  console.error('❌ 找不到 ' + INDEX + '，先跑 python tools/release/build.py');
  process.exit(1);
}
const html = fs.readFileSync(INDEX, 'utf8');
const size = fs.statSync(INDEX).size;

chk(size < 12 * 1024 * 1024, '单文件体积 ≤12MB（实际 ' + (size / 1048576).toFixed(2) + 'MB）');
chk(!/<script[^>]*\bsrc\s*=/.test(html), '无外链脚本（0 个）');
chk(/window\.MUF_VERSION\s*=/.test(html), '含构建戳 window.MUF_VERSION');
chk(html.indexOf('"version":"' + VER + '"') >= 0, '构建戳版本 = VERSION（' + VER + '）');
/* ⭐ 2026-11-02 压首包：美术从"内联"改成"外置 assets/"
   ⛔ 这里断言的重点不是数量好看，而是**引用与文件必须对得上** ——
      漏传一个文件，线上就是 404 空卡面；以前的"至少 1 张内联图"现在反而会误报。 */
const inlineLeft = (html.match(/data:(?:image|audio)\/[A-Za-z0-9.+-]+;base64,/g) || []).length;
chk(inlineLeft === 0, '首包里已无内联图/BGM（残留 ' + inlineLeft + '）');
// 只认"真的在引用里"的写法（必须紧跟在引号或 url( 之后）—— 否则代码注释里
// 写一句 `assets/bgm-xx.mp3` 也会被当成缺失文件，属于假红。
const refs = Array.from(new Set(
  (html.match(/[("']assets\/[A-Za-z0-9_.\-]+\.(?:jpg|png|mp3)/g) || []).map(s => s.slice(1))
));
const missing = refs.filter(r => !fs.existsSync(path.join(DIST, r)));
const imgRefs = refs.filter(r => /\.(jpg|png)$/.test(r));
chk(imgRefs.length >= 150, '美术已外置（assets 图片引用 ' + imgRefs.length + ' 张）');
chk(missing.length === 0, 'assets 引用零缺失（缺失 ' + missing.length + (missing.length ? '：' + missing.slice(0, 3).join(',') : '') + '）');
const bgmRefs = refs.filter(r => /\.mp3$/.test(r));
chk(bgmRefs.length >= 1, 'BGM 已外置（' + bgmRefs.length + ' 条）');
chk(/id="titleScreen"/.test(html), '含首页容器 titleScreen');
chk(/id="mainBtn"/.test(html), '含主按钮 mainBtn');
chk(fs.existsSync(path.join(DIST, 'robots.txt')), '有 robots.txt');
if (fs.existsSync(path.join(DIST, '_headers'))) {
  const h = fs.readFileSync(path.join(DIST, '_headers'), 'utf8');
  chk(/X-Robots-Tag:\s*noindex/i.test(h), '_headers 含 noindex');
}
const sums = path.join(DIST, 'SHA256SUMS.txt');
chk(fs.existsSync(sums), '有 SHA256SUMS.txt');

console.log('---------------------------------------------');
if (fails.length) {
  console.log('❌ 发布冒烟失败 ' + fails.length + ' 项');
  process.exit(1);
}
console.log('✅ 发布冒烟通过（' + (size / 1048576).toFixed(2) + 'MB · v' + VER + '）');

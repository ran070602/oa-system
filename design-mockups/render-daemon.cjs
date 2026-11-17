/**
 * 排版稿渲染守护进程（仅本目录使用，不属于项目代码）
 *
 * 为什么需要守护进程：DSH 沙箱禁止进程打开命名管道（Chromium 的 mojo 通道依赖它），
 * 浏览器每次冷启动都会被拦；因此在这里启动**一次**浏览器，之后改写 HTML/CSS，
 * 由本进程检测文件变化并重新截图，避免反复拉起浏览器。
 *
 * 输出：mine.png / done.png（1600×1100 @1.185 DPR = 1896×1304）
 * 诊断：diag-mine.json / diag-done.json（各区块几何位置 + 溢出检查）
 * 日志：render.log
 */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const DIR = __dirname;
const W = 1600;
// 1101 * 1.185 = 1304.7 -> Chromium 向下取整得到 1304，正好对齐参考图 1896×1304
const H = 1101;
const DPR = 1896 / W; // 1.185 -> 输出正好 1896 宽
const PAGES = [
  { file: 'mine.html', out: 'mine.png', diag: 'diag-mine.json' },
  { file: 'done.html', out: 'done.png', diag: 'diag-done.json' },
];
const WATCH = ['mockup.css', 'mine.html', 'done.html'];

const logPath = path.join(DIR, 'render.log');
fs.writeFileSync(logPath, '');
const log = (...args) => fs.appendFileSync(logPath, args.join(' ') + '\n');

const DIAG_SCRIPT = () => {
  const rect = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
  };
  const scroll = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    return { scrollH: el.scrollHeight, clientH: el.clientHeight, scrollW: el.scrollWidth, clientW: el.clientWidth };
  };
  const overflow = [];
  document.querySelectorAll('body *').forEach((el) => {
    if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0) {
      const cls = typeof el.className === 'string' ? el.className : '';
      overflow.push({ sel: el.tagName.toLowerCase() + (cls ? '.' + cls.trim().split(/\s+/).join('.') : ''), scrollW: el.scrollWidth, clientW: el.clientWidth });
    }
  });
  const detailBody = document.querySelector('.detail-body');
  const dbRect = detailBody ? detailBody.getBoundingClientRect() : null;
  const belowBody = [];
  if (dbRect) {
    detailBody.querySelectorAll('*').forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.bottom > dbRect.bottom + 0.5) {
        const cls = typeof el.className === 'string' ? el.className : '';
        belowBody.push({ sel: el.tagName.toLowerCase() + (cls ? '.' + cls.trim().split(/\s+/).join('.') : ''), bottom: Math.round(r.bottom), limit: Math.round(dbRect.bottom) });
      }
    });
  }
  const cards = [...document.querySelectorAll('.card')].map((el) => {
    const r = el.getBoundingClientRect();
    return { y: Math.round(r.y), h: Math.round(r.height), bottom: Math.round(r.bottom), active: el.classList.contains('card--active') };
  });
  return {
    viewport: { w: window.innerWidth, h: window.innerHeight, dpr: window.devicePixelRatio },
    bodyScroll: { w: document.body.scrollWidth, h: document.body.scrollHeight },
    blocks: {
      sider: rect('.sider'),
      topbar: rect('.topbar'),
      content: rect('.content'),
      hero: rect('.hero'),
      panel: rect('.panel'),
      tabs: rect('.panel__tabs'),
      split: rect('.split'),
      listPane: rect('.list-pane'),
      listToolbar: rect('.list-toolbar'),
      listScroll: rect('.list-scroll'),
      detailPane: rect('.detail-pane'),
      detailHead: rect('.detail-head'),
      detailBody: rect('.detail-body'),
      fields: rect('.fields'),
      process: rect('.process'),
      lastStepEnd: (() => {
        const steps = [...document.querySelectorAll('.step')];
        const el = steps[steps.length - 1];
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { bottom: Math.round(r.bottom), h: Math.round(r.height) };
      })(),
      processEnd: rect('.process-end'),
      tip: rect('.tip'),
      detailFoot: rect('.detail-foot'),
    },
    scroll,
    cardCount: cards.length,
    cards,
    overflow,
    belowBody,
  };
};

async function main() {
  const browser = await chromium.launch({
    channel: 'msedge',
    args: ['--force-color-profile=srgb', '--hide-scrollbars', '--disable-lcd-text'],
  });
  const context = await browser.newContext({
    viewport: { width: W, height: H },
    deviceScaleFactor: DPR,
    locale: 'zh-CN',
    colorScheme: 'light',
  });
  const page = await context.newPage();
  page.on('console', (m) => log('[console]', m.type(), m.text()));
  page.on('pageerror', (e) => log('[pageerror]', e.message));

  async function render(item) {
    const url = 'file:///' + path.join(DIR, item.file).replace(/\\/g, '/');
    await page.goto(url, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(150);
    await page.screenshot({ path: path.join(DIR, item.out), animations: 'disabled' });
    const diag = await page.evaluate(DIAG_SCRIPT);
    fs.writeFileSync(path.join(DIR, item.diag), JSON.stringify(diag, null, 2));
    log(`[render] ${item.file} -> ${item.out} | body=${JSON.stringify(diag.bodyScroll)} | cards=${diag.cardCount} | overflow=${diag.overflow.length} | belowBody=${diag.belowBody.length}`);
  }

  const stamps = new Map();
  for (const name of WATCH) stamps.set(name, fs.statSync(path.join(DIR, name)).mtimeMs);
  for (const item of PAGES) await render(item);
  log('[ready] watching', JSON.stringify({ WATCH, dpr: DPR }));

  setInterval(async () => {
    let changed = false;
    for (const name of WATCH) {
      try {
        const m = fs.statSync(path.join(DIR, name)).mtimeMs;
        if (m !== stamps.get(name)) {
          stamps.set(name, m);
          changed = true;
          log('[change]', name, new Date().toISOString());
        }
      } catch (e) {
        log('[stat-error]', name, e.message);
      }
    }
    if (!changed) return;
    for (const item of PAGES) {
      try {
        await render(item);
      } catch (e) {
        log('[render-error]', item.file, e.message);
      }
    }
    log('[done]', new Date().toISOString());
  }, 700);
}

main().catch((e) => {
  log('[fatal]', e.stack || e.message);
  process.exit(1);
});

#!/usr/bin/env node
/* 工具 01「打一个字出候选」搜索冒烟测试。
 * 用法：NODE_PATH=<global node_modules> node work/tools/smoke_tool01_search.js
 */
const path = require('path');
const fs = require('fs');

let puppeteer;
try { puppeteer = require('puppeteer'); }
catch (e) { puppeteer = require(process.env.PUPPETEER_MODULE); }

const FILE = 'file://' + path.resolve(__dirname, '..', '..', 'tool01.html');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = ms => new Promise(r => setTimeout(r, ms));

const errors = [], fails = [];
let cases = 0;
function check(ok, label, detail) {
  cases++;
  if (!ok) fails.push({ label, detail });
}

async function type(page, value) {
  await page.$eval('#q', (el, v) => {
    el.value = v;
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
  await sleep(230);
}
async function listState(page) {
  return page.evaluate(() => {
    const b = document.getElementById('qList');
    return {
      open: b.classList.contains('open'),
      n: b.querySelectorAll('.citem').length,
      text: b.textContent,
      count: document.getElementById('count').textContent
    };
  });
}

(async () => {
  const launch = { headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] };
  if (fs.existsSync(CHROME)) launch.executablePath = CHROME;
  const browser = await puppeteer.launch(launch);
  const page = await browser.newPage();
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.setViewport({ width: 1280, height: 900 });
  await page.goto(FILE, { waitUntil: 'load' });
  await sleep(400);

  const init = await page.evaluate(() => ({
    schools: SCHOOLS.length,
    hasWrap: !!document.getElementById('qWrap'),
    hasList: !!document.getElementById('qList'),
    hasToggle: !!document.getElementById('qToggle'),
    placeholder: document.getElementById('q').placeholder
  }));
  console.log('初始化:', JSON.stringify(init));
  check(init.schools === 694, '数据·694 所学校', init.schools);
  check(init.hasWrap && init.hasList && init.hasToggle, '浮层候选结构齐全', init);
  check(init.placeholder.includes('打字搜'), '输入提示已更新', init.placeholder);

  // 打一个字就出候选
  await page.focus('#q');
  await type(page, '于');
  let r = await listState(page);
  check(r.open && r.n > 0 && r.text.includes('五旬节于良发小学'), '输入「于」出候选', { n: r.n, text: r.text.slice(0, 120) });

  await type(page, '丽');
  r = await listState(page);
  check(r.n > 0 && r.text.includes('陈丽玲'), '输入「丽」出候选', { n: r.n, text: r.text.slice(0, 120) });
  check(r.n < 40, '「丽」结果已收敛（不是全表）', r.n);

  // 繁体输入也要命中简体数据
  await type(page, '麗');
  r = await listState(page);
  check(r.open && r.text.includes('陈丽玲'), '繁体「麗」经归一命中', { n: r.n, text: r.text.slice(0, 120) });
  const shown = Number((r.count.match(/显示\s*(\d+)/) || [])[1] || 0);
  check(shown > 0, '繁体输入时地图仍有匹配学校', { count: r.count, shown });

  // 地址 / 地区 / 英文 / 多关键词
  await type(page, '天水围');
  r = await listState(page);
  check(r.n > 0 && r.text.includes('天水围'), '搜「天水围」有结果', { n: r.n, text: r.text.slice(0, 100) });
  await type(page, '喇沙');
  r = await listState(page);
  check(r.n > 0, '搜「喇沙」有结果', r.n);
  await type(page, '南区');
  r = await listState(page);
  check(r.n > 0 && r.text.includes('南区'), '搜「南区」有结果', { n: r.n, text: r.text.slice(0, 100) });
  await type(page, '北区 圣公会');
  r = await listState(page);
  check(r.n > 0, '多关键词「北区 圣公会」有结果', r.n);
  await type(page, 'zzzz不存在的学校');
  r = await listState(page);
  check(r.open && r.text.includes('找不到'), '无结果有明确提示', r.text.slice(0, 120));

  // 点 ▾ 展开清单：空输入也能浏览
  await type(page, '');
  await page.click('#qToggle');
  r = await listState(page);
  check(r.open && r.n > 0, '空输入点 ▾ 也展开候选', { open: r.open, n: r.n });
  await page.click('#qToggle');
  r = await listState(page);
  check(!r.open, '再点 ▾ 收起清单', r.open);

  // 点选 → 填入校名 + 地图定位 + popup
  await type(page, '陈丽玲');
  await page.$eval('#qList .citem', el => el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })));
  await sleep(950);
  r = await page.evaluate(() => ({
    v: document.getElementById('q').value,
    count: document.getElementById('count').textContent,
    open: document.getElementById('qList').classList.contains('open'),
    popup: document.querySelectorAll('.leaflet-popup').length,
    popupText: document.querySelector('.leaflet-popup') ? document.querySelector('.leaflet-popup').textContent.slice(0, 80) : ''
  }));
  console.log('点选结果:', JSON.stringify(r));
  check(r.v.includes('陈丽玲'), '点选后输入框填入校名', r.v);
  check(!r.open, '点选后清单关闭', r.open);
  check(/显示\s*1\s*\/\s*694/.test(r.count), '点选后只剩该校', r.count);
  check(r.popup >= 1 && r.popupText.includes('陈丽玲'), '点选后地图打开该校 popup', { popup: r.popup, text: r.popupText });

  // 键盘：↑↓ / Enter / Esc
  await page.focus('#q');
  await type(page, '');
  await type(page, '丽');
  await page.keyboard.press('ArrowDown');
  r = await page.evaluate(() => document.querySelectorAll('#qList .citem.on').length);
  check(r === 1, 'ArrowDown 选中第一项', r);
  await page.keyboard.press('Enter');
  await sleep(200);
  r = await page.evaluate(() => ({ v: document.getElementById('q').value, open: document.getElementById('qList').classList.contains('open') }));
  check(r.v && !r.open, 'Enter 选中并关闭清单', r);
  await type(page, '');
  await type(page, '丽');
  await page.keyboard.press('Escape');
  r = await page.evaluate(() => document.getElementById('qList').classList.contains('open'));
  check(!r, 'Esc 关闭清单', r);

  // 移动端：不横向溢出，浮层不出屏
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await page.reload({ waitUntil: 'load' });
  await sleep(400);
  await page.click('#toggle'); // 移动端筛选面板默认收起
  await sleep(250);
  const panelOpen = await page.$eval('#panel', el => el.classList.contains('open'));
  check(panelOpen, '移动端筛选面板可展开', panelOpen);
  await page.focus('#q');
  await type(page, '丽');
  r = await page.evaluate(() => {
    const b = document.getElementById('qList').getBoundingClientRect();
    return {
      sw: document.documentElement.scrollWidth,
      left: b.left, right: b.right, open: document.getElementById('qList').classList.contains('open')
    };
  });
  check(r.sw <= 391, '390px 无横向溢出', r.sw);
  check(r.open && r.left >= 0 && r.right <= 391, '移动端浮层不出屏', r);

  await browser.close();

  console.log('\n结果: ' + (cases - fails.length) + '/' + cases + ' 通过，JS 错误 ' + errors.length);
  if (errors.length) console.log(errors.slice(0, 8).join('\n'));
  if (fails.length) {
    console.log('\n失败:');
    fails.forEach(f => console.log(' - ' + f.label + ' :: ' + JSON.stringify(f.detail)));
    process.exit(1);
  }
})().catch(e => { console.error(e); process.exit(1); });

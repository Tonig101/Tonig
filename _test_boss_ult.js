'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const HTML = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');

global.setTimeout = () => 0; global.clearTimeout = () => {};
global.setInterval = () => 0; global.clearInterval = () => {};
global.requestAnimationFrame = () => 0; global.cancelAnimationFrame = () => {};

function makeEl(tag) {
  const cls = { add() {}, remove() {}, toggle() {}, contains() { return false; } };
  return {
    tagName: (tag || 'div').toUpperCase(), classList: cls, style: {}, dataset: {},
    children: [], childNodes: [], innerHTML: '', textContent: '', innerText: '', value: '',
    id: '', className: '', title: '', disabled: false, checked: false,
    scrollTop: 0, scrollHeight: 0, clientHeight: 0, clientWidth: 0,
    offsetWidth: 0, offsetHeight: 0, offsetTop: 0, offsetLeft: 0,
    getContext() { return null; },
    addEventListener() {}, removeEventListener() {}, dispatchEvent() {},
    appendChild() { return makeEl(); }, removeChild() {}, insertBefore() {}, replaceChild() {},
    append() {}, prepend() {}, before() {}, after() {}, remove() {}, replaceWith() {},
    setAttribute() {}, getAttribute() { return null; }, removeAttribute() {}, hasAttribute() { return false; },
    closest() { return null; }, contains() { return false; }, matches() { return false; },
    insertAdjacentHTML() {}, insertAdjacentText() {},
    querySelector() { return makeEl(); }, querySelectorAll() { return []; },
    getElementsByTagName() { return []; }, getElementsByClassName() { return []; },
    focus() {}, blur() {}, click() {},
    getBoundingClientRect() { return { left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0, x: 0, y: 0 }; },
  };
}
const documentStub = {
  documentElement: makeEl('html'), body: makeEl('body'), head: makeEl('head'),
  createElement: (t) => makeEl(t), createElementNS: (ns, t) => makeEl(t),
  getElementById: () => makeEl('div'), querySelector: () => makeEl('div'), querySelectorAll: () => [],
  addEventListener() {}, removeEventListener() {},
  createTextNode: () => makeEl(), getElementsByClassName: () => [], getElementsByTagName: () => [],
};
const silentConsole = () => ({ log() {}, info() {}, warn() {}, error() {}, debug() {}, table() {}, trace() {} });
const sandbox = {
  console: silentConsole(),
  setTimeout: global.setTimeout, clearTimeout: global.clearTimeout,
  setInterval: global.setInterval, clearInterval: global.clearInterval,
  requestAnimationFrame: global.requestAnimationFrame, cancelAnimationFrame: global.cancelAnimationFrame,
  document: documentStub,
  localStorage: { getItem() { return null; }, setItem() {}, removeItem() {}, clear() {} },
  sessionStorage: { getItem() { return null; }, setItem() {}, removeItem() {}, clear() {} },
  location: { href: '', protocol: 'file:', host: '', pathname: '', search: '', hash: '' },
  navigator: { userAgent: 'node' },
  performance: { now: () => Date.now() },
  alert() {}, confirm() { return true; }, prompt() { return null; },
  Image: function () { this.src = ''; this.onload = null; this.onerror = null; },
  AudioContext: function () {}, webkitAudioContext: function () {},
  addEventListener() {}, removeEventListener() {}, dispatchEvent() {},
  scrollTo() {}, scrollBy() {}, focus() {}, blur() {}, print() {},
  matchMedia() { return { matches: false, media: '', addListener() {}, removeEventListener() {}, addEventListener() {} }; },
  innerWidth: 1200, innerHeight: 800,
};
sandbox.window = sandbox; sandbox.self = sandbox; sandbox.globalThis = sandbox;
vm.createContext(sandbox);

function extractScripts(html) {
  const out = [];
  const re = /<script\b[^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html))) out.push(m[1]);
  return out.join('\n;\n');
}
vm.runInContext(extractScripts(HTML), sandbox, { filename: 'index.html' });

const SIM = sandbox.SIM;
const GAME = sandbox.GAME;

console.log('首领战配置: _uiBoss=' + SIM._uiBoss + ' _uiBossUlt=' + SIM._uiBossUlt + ' _uiBossUltPct=' + SIM._uiBossUltPct + ' _uiBossHp=' + SIM._uiBossHp);

// hook _bossUlt 记录触发
let ultCount = 0;
const origUlt = SIM._bossUlt;
SIM._bossUlt = function (boss) {
  const hpBefore = boss.hp;
  const pct = (SIM._uiBossUltPct > 0) ? SIM._uiBossUltPct : 50;
  const th = Math.floor(boss.maxHp * pct / 100);
  const ultUsedBefore = GAME.bossUltUsed;
  const cmdBefore = boss.cmd;
  const handBefore = boss.hand.length;
  origUlt.call(SIM, boss);
  if (GAME.bossUltUsed && !ultUsedBefore) {
    ultCount++;
    console.log('[大招触发] hpBefore=' + hpBefore + ' 阈值=' + th + ' maxHp=' + boss.maxHp +
      ' | cmd ' + cmdBefore + '->' + boss.cmd + ' | 手牌 ' + handBefore + '->' + boss.hand.length +
      ' | 玩家血量=' + GAME.player.hp + '/' + GAME.player.maxHp);
  }
};

const games = 30;
let res = { player: 0, enemy: 0, draw: 0, timeout: 0 };
let bossDiedWithoutUlt = 0; // 首领死了但大招没触发
for (let i = 0; i < games; i++) {
  let r;
  try {
    r = SIM.playGame2v1Boss('D', 'S', 'U', null, null, null);
  } catch (e) {
    console.error('[第' + i + '局异常] ' + e.message);
    continue;
  }
  res[r.winner]++;
}
console.log('胜负统计: ' + JSON.stringify(res));
console.log('大招触发次数: ' + ultCount + ' / ' + games + ' 局');
console.log('(首领在被打到阈值前就死亡则大招来不及触发，属正常)');
process.exit(0);
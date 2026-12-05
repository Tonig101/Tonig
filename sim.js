// ============================================================
// KARDS 全卡组自动模拟对抗测试 (headless)
// 用途：
//   1) 5国20套预设卡组两两对抗，量化胜率，检验平衡
//   2) 验证两处修复无回归：
//      a) 钳击解除逻辑(_releasePincer)在所有离场场景正确
//      b) AI指挥点作弊同步 maxCmd（cmd 永不 > maxCmd）
// 运行： node sim.js [gamesPerMatchup] [--verbose]
//   2v2：node sim.js --2v2 [局数]  或  指定四名队员卡组：
//        node sim.js --2v2 10 --a1 D:r0 --a2 S:r0 --b1 U:r0 --b2 B:r0
// ============================================================
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const HTML = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');

// ---------------- 参数 ----------------
const args = process.argv.slice(2);
const GAMES_PER = parseInt(args.find(a => /^\d+$/.test(a)) || '6', 10);
const VERBOSE = args.indexOf('--verbose') >= 0 || args.indexOf('-v') >= 0;

// 指定卡组：--a 阵营:卡组id   --b 阵营:卡组id   --vs 阵营:卡组id
// --a/--b 双方各指定一套，打定制对阵；--vs 指定一套，与其余全部卡组逐个对抗
function argVal(flag) {
  const i = args.indexOf(flag);
  if (i < 0) return null;
  const v = args[i + 1];
  if (!v || v.startsWith('--')) return null;
  return v;
}
const SPEC_A = argVal('--a');
const SPEC_B = argVal('--b');
const SPEC_VS = argVal('--vs');

// 2v2 模式：--2v2 进入 2v2 批量模拟；--a1/--a2/--b1/--b2 各指定一名队员卡组（缺省用默认四国各一套）
const IS_2V2 = args.indexOf('--2v2') >= 0;
const SPEC_A1 = argVal('--a1');
const SPEC_A2 = argVal('--a2');
const SPEC_B1 = argVal('--b1');
const SPEC_B2 = argVal('--b2');
const SEED_OVERRIDE = argVal('--seed') != null ? parseInt(argVal('--seed'), 10) : null;

// 2v2 全组合模式：--2v2all 枚举所有二人队伍（任意两套不同卡组无序组队）两两对抗，统计胜率矩阵
const IS_2V2_ALL = args.indexOf('--2v2all') >= 0;
const GAMES_PER_2V2ALL = parseInt(args.find(a => /^\d+$/.test(a)) || '1', 10);

// ---------------- 同步定时器队列 ----------------
const syncQueue = [];
function queue(fn) { if (typeof fn === 'function') syncQueue.push(fn); return 0; }
function clearQueue() { syncQueue.length = 0; }
global.setTimeout = queue;
global.clearTimeout = () => {};
global.setInterval = () => 0;
global.clearInterval = () => {};
global.requestAnimationFrame = queue;
global.cancelAnimationFrame = () => {};

// ---------------- DOM 桩 ----------------
function makeEl(tag) {
  const cls = {
    add() {}, remove() {}, toggle() {}, contains() { return false; },
  };
  return {
    tagName: (tag || 'div').toUpperCase(),
    classList: cls,
    style: {},
    dataset: {},
    children: [], childNodes: [],
    innerHTML: '', textContent: '', innerText: '', value: '', id: '', className: '', title: '',
    disabled: false, checked: false,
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
  getElementById: () => makeEl('div'),
  querySelector: () => makeEl('div'), querySelectorAll: () => [],
  addEventListener() {}, removeEventListener() {},
  createTextNode: () => makeEl(),
  getElementsByClassName: () => [], getElementsByTagName: () => [],
};

function silentConsole() { return { log() {}, info() {}, warn() {}, error() {}, debug() {}, table() {}, trace() {} }; }

const sandbox = {
  console: VERBOSE ? console : silentConsole(),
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
  // 浏览器中 window 即全局对象，这些"裸"全局函数存在（如 window.addEventListener）
  addEventListener() {}, removeEventListener() {}, dispatchEvent() {},
  scrollTo() {}, scrollBy() {}, focus() {}, blur() {}, print() {},
  matchMedia() { return { matches: false, media: '', addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }; },
  innerWidth: 1200, innerHeight: 800,
};
sandbox.window = sandbox;
sandbox.self = sandbox;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);

// 提取 <script> 内容
function extractScripts(html) {
  const out = [];
  const re = /<script\b[^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html))) out.push(m[1]);
  return out.join('\n;\n');
}

vm.runInContext(extractScripts(HTML), sandbox, { filename: 'index.html' });

// ---------------- 顶层导出 ----------------
const GAME = sandbox.GAME;
const SIM = sandbox.SIM;
const DeckStore = sandbox.DeckStore;
const DEFAULT_DECKS = sandbox.DEFAULT_DECKS;
const checkOrderCondition = sandbox.checkOrderCondition;

// ---------------- 关闭 UI / 动画副作用 ----------------
GAME.render = function () {};
GAME.log = function (msg, type) { if (VERBOSE) console.log('[LOG:' + (type || '') + '] ' + String(msg).replace(/<[^>]*>/g, '')); };
GAME.waitAnims = function () { return Promise.resolve(); };
GAME.showDmgEffect = function () {};
GAME.cleanupBattlefield = function () {};
sandbox.SFX = { play() {}, toggle() {}, togglePanel() {}, setVolume() {} };
sandbox.showCardPlayed = function () {};
sandbox.showOrderCardPlayed = function () {};
sandbox.playDeployFX = function () {};
sandbox.playDeathrattleFX = function () {};
sandbox.floatDamage = function () {};
sandbox.floatDamageAt = function () {};
sandbox.playArmorSpark = function () {};
sandbox.playPushTrail = function () {};
sandbox.playPushTrailFromRect = function () {};
sandbox.showTurnBanner = function () {};
sandbox.toast = function () {};
sandbox.orderFlash = function () {};
// 让 doAttack / _chainDmgFX 的动画 Promise 永不 resolve，避免延迟的 cleanup/checkEnd 污染后续对局
sandbox.playAttackLine = function () { return new Promise(function () {}); };

// 让 enterTargetSelect 对双方都自动结算（玩家侧也自动选目标，钳击避开自身）
GAME.enterTargetSelect = function (code, owner, sourceCard, onComplete) {
  const targets = GAME.getEffectTargets(code, owner);
  if (!targets.length) { if (onComplete) onComplete(); return; }
  const t = GAME.aiPickTarget(code, targets, owner, sourceCard);
  if (!t) { if (onComplete) onComplete(); return; }
  GAME.resolveEffectOnTarget(code, owner, sourceCard, t);
  if (onComplete) onComplete();
};

// 让 forecast / develop 的三选一弹窗在无头模拟下自动结算（模拟 AI 从三张中随机选一张）
GAME.forecastSelect = function (owner) {
  if (!owner || owner.hand.length >= 9) return;
  const types = ['clear', 'mist', 'storm'];
  const type = types[Math.floor(Math.random() * 3)];
  const pool = (GAME._forecastPool && GAME._forecastPool[type]) ? GAME._forecastPool[type].slice() : [];
  if (!pool.length) return;
  const picks = [];
  while (picks.length < 3 && pool.length) {
    picks.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  }
  const d = picks[Math.floor(Math.random() * picks.length)];
  const c = new sandbox.Card(d);
  c.owner = owner;
  owner.hand.push(c);
};

GAME.developSelect = function (owner) {
  if (!owner || owner.hand.length >= 9) return;
  const orders = owner.deck.filter(c => c.isOrder);
  if (!orders.length) return;
  const pool = orders.slice();
  const picks = [];
  while (picks.length < 3 && pool.length) {
    picks.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  }
  const pick = picks[Math.floor(Math.random() * picks.length)];
  owner.deck = owner.deck.filter(c => c !== pick);
  owner.hand.push(pick);
};

// 修正：同阵营内战时 data.active[faction] 无法同时表示双方不同卡组（先设玩家、后设敌方会互相覆盖），
// 用队列重写 DeckStore.active，使 _initGame 中「玩家→敌方」两次调用各取对应卡组
(function () {
  const deckQueue = [];
  DeckStore.__queueDeck = function (d) { deckQueue.push(d); };
  const _active = DeckStore.active;
  DeckStore.active = function (fc) {
    if (deckQueue.length) return deckQueue.shift();
    return _active.call(this, fc);
  };
})();

// ---------------- 可复现随机 ----------------
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function seedGame(seed) {
  sandbox.__prng = mulberry32(seed);
  vm.runInContext('Math.random = function(){ return __prng(); }', sandbox);
}

// ---------------- 中立 AI（双方共用同一套逻辑） ----------------
function deployValue(c, side, opp) {
  // 直接复用浏览器端 _cardValue 单位评分，保证出牌评分与实战 AI 完全一致（含阵营偏好/部署效果/局面调整）
  if (side && opp && typeof GAME._cardValue === 'function') return GAME._cardValue(c, side, opp);
  let v = c.atk * 1.5 + c.hp * 1.0;
  const eff = (c.atk * 1.5 + c.hp) / Math.max(1, c.cost);
  if (eff > 3) v += 3;
  if (c.hasB) v += 4;
  if (c.hasG) v += 3;
  if (c.hasA) v += 2;
  if (c.hasFr) v += 5;
  if (c.armor > 0) v += c.armor * 1.5;
  if (['draw1', 'drawOnDmg', 'chargeDraw', 'chargeDrawDR', 'furyDraw'].indexOf(c.effCode) >= 0) v += 2;
  // 部署效果收益：伤害型部署无目标时重罚（与 index.html 的 _deployFxValue 同口径）
  if (side && opp && typeof GAME._deployFxValue === 'function') v += GAME._deployFxValue(c, side, opp);
  return v;
}

function orderScore(c, side, opp) {
  // 直接复用浏览器端 _cardValue 指令评分（含群解/增益/回血/跳费/斩杀/阵营偏好），保证出牌评分与实战 AI 完全一致
  if (side && opp && typeof GAME._cardValue === 'function') return GAME._cardValue(c, side, opp);
  const fx = c.fx || c.effCode || '';
  let s = 10 - c.cost * 0.5;
  const oppUnits = opp.allUnits().filter(u => u.hp > 0);
  if (/dmg|kill|destroy|pin|bounce/.test(fx)) s += (oppUnits.length ? 8 : -30);
  // 群解实际收益（与 index.html 的 _aoeValue 保持同口径）
  const allDmgFx = { dmg3all: 3, dmg2allSelf1: 2, dmg1allTargets: 1, dmg1all: 1, dmg2all: 2, dmg2allAir: 2, dmg2allDrawIfWipe: 2 };
  if (allDmgFx[fx] && typeof GAME._aoeValue === 'function') s += GAME._aoeValue(fx, allDmgFx[fx], side, opp);
  if (/draw/.test(fx)) s += (side.hand.length <= 3 ? 6 : 2);
  if (/cmd1|cmd2/.test(fx)) s += 6;
  if (/heal/.test(fx)) s += (side.hp <= side.maxHp - 4 ? 5 : -15);
  // 针对敌方高威胁单位的对策价值（与 index.html 的 AI 评分保持一致）
  if (typeof GAME._counterValue === 'function') s += GAME._counterValue(c, side, opp);
  return s;
}

function botOrders(side, opp) {
  let guard = 0;
  while (guard++ < 40) {
    const orders = side.hand
      .filter(c => c.isOrder && c.cost <= side.cmd && checkOrderCondition(c, side).ok)
      .sort((a, b) => orderScore(b, side, opp) - orderScore(a, side, opp));
    if (!orders.length) break;
    const c = orders[0];
    // 空放拦截：换不到正收益时留牌，与浏览器端 _isWastefulPlay 同口径
    if (typeof GAME._isWastefulPlay === 'function' && GAME._isWastefulPlay(c, side, opp)) break;
    side.hand = side.hand.filter(x => x !== c);
    side.cmd -= c.cost;
    GAME.execOrder(side, c);
    if (GAME.checkEnd()) return;
  }
}

function botDeploy(side, opp) {
  let guard = 0;
  while (guard++ < 60) {
    if (side.support.length >= 4) break;
    const units = side.hand
      .filter(c => !c.isOrder && c.cost <= side.cmd)
      .sort((a, b) => deployValue(b, side, opp) - deployValue(a, side, opp));
    if (!units.length) break;
    const c = units[0];
    // 空放拦截：伤害型部署当前无目标则暂缓打出
    if (typeof GAME._isWastefulPlay === 'function' && GAME._isWastefulPlay(c, side, opp)) break;
    side.hand = side.hand.filter(x => x !== c);
    side.cmd -= c.cost;
    c.zone = 'support'; c.owner = side; c.justDeployed = true; c.justPlayed = true;
    GAME.aiPlaceUnit(c, side, opp);
    const countered = GAME.checkCounterOrder(side, c);
    if (countered) {
      side.support = side.support.filter(x => x !== c);
      c.zone = 'hand'; c.justDeployed = false; c.owner = null; c.resetToBase();
      side.hand.push(c);
    } else {
      if (!c.joinedNotDeployed) GAME.triggerDeploy(c, side);
      if (!c.canActOnDeploy) { c.canAct = false; c.apSpent = 99; }
    }
    if (GAME.checkEnd()) return;
  }
}

function shouldPush(u, side, opp) {
  // 复用浏览器端 AI 实战推送逻辑（远程留支援线/坦克守护推线/濒死避免送头），保证模拟与实战一致
  if (typeof GAME._shouldPush === 'function') return GAME._shouldPush(u, side, opp);
  // 兜底：与浏览器端 SIM.shouldPush 一致的简化规则
  if (!GAME.canPush(side)) return false;
  if (u.isA || u.isF || u.isO) return false; // 远程兵种留在支援阵线即可攻击
  if (u.isT) return true;                     // 坦克 2AP：推进后仍可攻击
  if (u.hasG) return true;                    // 守护上前线挡线
  return true;                                // 步兵推进抢前线
}

function botMove(side, opp) {
  let guard = 0;
  while (guard++ < 60) {
    if (!GAME.canPush(side)) break;
    const movers = side.support
      .filter(u => u.canStillMove && side.cmd >= u.acost && shouldPush(u, side, opp))
      .sort((a, b) => (b.effectiveAtk + b.hp) - (a.effectiveAtk + a.hp));
    if (!movers.length) break;
    const m = movers[0];
    side.cmd -= m.acost;
    side.support = side.support.filter(x => x !== m);
    side.fl.push(m);
    m.zone = 'frontline';
    m.spendAP(1);
    if (m.hasS) m.smokescreenActive = false;
    if (GAME.checkEnd()) return;
  }
}

function attackCtx(side, opp) {
  const myFA = GAME._calcFieldAtk(side);
  const oppFA = GAME._calcFieldAtk(opp);
  const attackers = side.allUnits().filter(u => u.hp > 0 && u.canStillAtk && side.cmd >= u.effAcost);
  const ctx = {
    board: GAME._evalBoard(side, opp),
    fieldLead: myFA.total - oppFA.total,
    oppHasLethal: oppFA.total >= side.hp,
    aiHasLethal: myFA.total >= opp.hp,
    aiCanLethal: GAME._calcLethal(side, opp),
    canKillSomething: false
  };
  for (const a of attackers) {
    if (ctx.canKillSomething) break;
    for (const t of GAME.getTargets(a)) {
      if (t.card && Math.max(0, a.effectiveAtk - (t.card.armor || 0)) >= t.card.hp) {
        ctx.canKillSomething = true; break;
      }
    }
  }
  return { attackers, ctx };
}

// 攻击评分直接复用浏览器端同一套函数，避免两端策略漂移
function attackScore(atk, ti, side, opp, ctx) {
  if (ti.card === null) return (atk.effectiveAtk >= opp.hp) ? 1000 : GAME._hqScore(atk, side, opp, ctx);
  return GAME._targetScore(atk, ti.card, side, opp, ctx);
}

function botAttack(side, opp) {
  let guard = 0;
  while (guard++ < 240) {
    const { attackers, ctx } = attackCtx(side, opp);
    if (!attackers.length) break;
    let best = null, bestScore = -Infinity;
    for (let i = 0; i < attackers.length; i++) {
      const atk = attackers[i];
      const targets = GAME.getTargets(atk);
      for (let j = 0; j < targets.length; j++) {
        const sc = attackScore(atk, targets[j], side, opp, ctx);
        if (sc > bestScore) { bestScore = sc; best = { atk: atk, ti: targets[j] }; }
      }
    }
    if (!best) break;
    // 全部动作亏本：血量安全就按兵不动，避免白送
    if (bestScore <= 0 && side.hp > side.maxHp * 0.5 && !ctx.oppHasLethal) break;
    GAME.doAttack(best.atk, best.ti);
    GAME.cleanup(side, 0);
    GAME.cleanup(opp, 0);
    if (GAME.checkEnd()) return;
  }
}

function botPlayTurn(side, opp) {
  botOrders(side, opp);
  if (GAME.gameOver) return;
  botDeploy(side, opp);
  if (GAME.gameOver) return;
  botMove(side, opp);
  if (GAME.gameOver) return;
  botAttack(side, opp);
  GAME.cleanup(side, 0);
  GAME.cleanup(opp, 0);
}

// ---------------- 不变量校验 ----------------
// 枚举一方所有"手牌+卡组"（2v2 时含每名队员各自保留的手牌/卡组）
function sideCards(s) {
  const arr = [].concat(s.hand || [], s.deck || []);
  if (s.members && s.members.length) {
    s.members.forEach(m => {
      arr.push.apply(arr, m.hand || []);
      arr.push.apply(arr, m.deck || []);
    });
  }
  return arr;
}
function checkInvariants() {
  const errs = [];
  [GAME.player, GAME.enemy].forEach((sd, si) => {
    const tag = si === 0 ? 'player' : 'enemy';
    if (sd.cmd > sd.maxCmd) errs.push(tag + ' cmd(' + sd.cmd + ') > maxCmd(' + sd.maxCmd + ')');
    if (sd.cmd < 0) errs.push(tag + ' cmd<0');
    if (sd.maxCmd > 24) errs.push(tag + ' maxCmd>24');
    sd.allUnits().forEach(u => {
      if (u.pincerPartnerUid) {
        const found = [GAME.player, GAME.enemy].some(x => x.allUnits().some(v => v.uid === u.pincerPartnerUid));
        if (!found) {
          let where = '完全消失';
          const sides = [GAME.player, GAME.enemy];
          for (let k = 0; k < sides.length; k++) {
            const s = sides[k];
            if (sideCards(s).some(v => v.uid === u.pincerPartnerUid)) { where = (s === sd ? '同方手牌/卡组' : '对方手牌/卡组'); break; }
          }
          errs.push(tag + ' [' + u.cn + '] 钳击伙伴悬空 uid=' + u.pincerPartnerUid + '（' + where + '，自身pincerAtk=' + u.pincerAtk + ' pincerExtra=' + u.pincerExtra + '）');
        }
      }
    });
  });
  return errs;
}

// ---------------- 单局对局 ----------------
// forceFirst: null=随机先手；true=player 先手；false=enemy 先手
function playOneGame(playerFc, playerDeckId, enemyFc, enemyDeckId, aiLevel, seed, forceFirst) {
  seedGame(seed);
  sandbox.ENEMY_FC = enemyFc;
  sandbox.AI_LEVEL = aiLevel;
  // 用队列注入双方卡组，避免同阵营内战覆盖问题
  DeckStore.__queueDeck(DeckStore.byId(playerFc, playerDeckId));
  DeckStore.__queueDeck(DeckStore.byId(enemyFc, enemyDeckId));
  GAME._initGame(playerFc);
  if (forceFirst === true || forceFirst === false) GAME.playerIsFirst = forceFirst;
  GAME.phase = 'play';

  const violations = [];
  while (!GAME.gameOver) {
    // 玩家回合
    GAME.turn++;
    const isPlayerTurn = (GAME.turn % 2 === 1) ? GAME.playerIsFirst : !GAME.playerIsFirst;
    const side = isPlayerTurn ? GAME.player : GAME.enemy;
    const opp = isPlayerTurn ? GAME.enemy : GAME.player;
    const skipDraw = (GAME.turn === 1) ? (isPlayerTurn ? GAME.playerIsFirst : !GAME.playerIsFirst) : false;
    GAME._startTurn(side, skipDraw);
    botPlayTurn(side, opp);
    violations.push.apply(violations, checkInvariants());
    if (GAME.gameOver) break;
    GAME.turn++;
    const isPlayerTurn2 = (GAME.turn % 2 === 1) ? GAME.playerIsFirst : !GAME.playerIsFirst;
    const side2 = isPlayerTurn2 ? GAME.player : GAME.enemy;
    const opp2 = isPlayerTurn2 ? GAME.enemy : GAME.player;
    const skipDraw2 = (GAME.turn === 1) ? (isPlayerTurn2 ? GAME.playerIsFirst : !GAME.playerIsFirst) : false;
    GAME._startTurn(side2, skipDraw2);
    botPlayTurn(side2, opp2);
    violations.push.apply(violations, checkInvariants());
    if (GAME.gameOver) break;
  }
  clearQueue();

  let winner;
  if (GAME.player.hp <= 0 && GAME.enemy.hp <= 0) winner = 'draw';
  else if (GAME.player.hp <= 0) winner = 'enemy';
  else if (GAME.enemy.hp <= 0) winner = 'player';
  else winner = 'timeout';
  return { winner, turns: GAME.turn, violations };
}

// ---------------- 2v2 单局对局 ----------------
// 复用浏览器端 SIM.initGame2v2 初始化 + 中立 AI（含队友配合逻辑），
// 回合顺序：蓝1 → 红1 → 蓝2 → 红2，同队两人共用 20 血总部。
function playOneGame2v2(fcA1, deckA1, fcA2, deckA2, fcB1, deckB1, fcB2, deckB2, seed) {
  seedGame(seed);
  SIM.initGame2v2(fcA1, fcA2, fcB1, fcB2, deckA1, deckA2, deckB1, deckB2);
  GAME.phase = 'play';

  const violations = [];
  const slots = [
    { side: 'A', member: 0 }, { side: 'B', member: 0 },
    { side: 'A', member: 1 }, { side: 'B', member: 1 },
  ];
  const tStart = Date.now();
  let hung = false;
  while (!GAME.gameOver) {
    if (Date.now() - tStart > 30000) { hung = true; break; }
    GAME.turn++;
    const slot = slots[(GAME.turn - 1) % 4];
    const side = slot.side === 'A' ? GAME.player : GAME.enemy;
    const opp = slot.side === 'A' ? GAME.enemy : GAME.player;
    SIM._activateMember(side, slot.member);
    SIM.startTurn(side, GAME.turn === 1);
    const tTurn = Date.now();
    botPlayTurn(side, opp);
    if (Date.now() - tTurn > 15000) { hung = true; break; }
    SIM._saveActiveMember(side);
    violations.push.apply(violations, checkInvariants());
    if (process.env.SIM_DEBUG && GAME.turn % 20000 === 0) {
      process.stderr.write('  DBG turn=' + GAME.turn + ' plHp=' + GAME.player.hp + ' enHp=' + GAME.enemy.hp +
        ' plFat=' + GAME.player.fatigue + ' enFat=' + GAME.enemy.fatigue +
        ' plDeck=' + GAME.player.deck.length + ' enDeck=' + GAME.enemy.deck.length +
        ' plHand=' + GAME.player.hand.length + ' enHand=' + GAME.enemy.hand.length +
        ' plU=' + GAME.player.allUnits().length + ' enU=' + GAME.enemy.allUnits().length +
        ' plCmd=' + GAME.player.cmd + ' enCmd=' + GAME.enemy.cmd + '\n');
      if (GAME.turn === 20000) {
        process.stderr.write('  PL hand: ' + GAME.player.hand.map(c => c.cn + '(' + c.cost + (c.isOrder ? 'X' : '') + ')').join(' ') + '\n');
        process.stderr.write('  EN hand: ' + GAME.enemy.hand.map(c => c.cn + '(' + c.cost + (c.isOrder ? 'X' : '') + ')').join(' ') + '\n');
      }
    }
    if (GAME.gameOver) break;
  }
  SIM._saveActiveMember(GAME.player);
  SIM._saveActiveMember(GAME.enemy);

  if (hung) {
    process.stderr.write('  !!! 挂起对局 seed=' + seed + ' 阵营=[' + fcA1 + ':' + deckA1 + ',' + fcA2 + ':' + deckA2 + '] vs [' + fcB1 + ':' + deckB1 + ',' + fcB2 + ':' + deckB2 + '] 回合=' + GAME.turn + '\n');
  }

  let winner;
  if (GAME.player.hp <= 0 && GAME.enemy.hp <= 0) winner = 'draw';
  else if (GAME.player.hp <= 0) winner = 'enemy';
  else if (GAME.enemy.hp <= 0) winner = 'player';
  else winner = 'timeout';
  return { winner, turns: GAME.turn, violations };
}

// ---------------- 专项测试：被抑制时钳击失效 ----------------
function runSuppressTest() {
  const Card = sandbox.Card;
  const assert = (cond, msg) => {
    if (cond) return;
    console.error('  ✗ 断言失败: ' + msg);
    process.exitCode = 1;
    throw new Error(msg);
  };

  seedGame(1);
  DeckStore.__queueDeck(DeckStore.byId('D', 'r3'));
  DeckStore.__queueDeck(DeckStore.byId('B', 'r0'));
  GAME._initGame('D');
  GAME.phase = 'play';

  // ---- 用例1：抑制指令(suppressOrder)解除钳击（pincerArmor 重甲加成）----
  const p1 = new Card(['钳击装甲兵','Pincer Panzergrenadier','D','I',4,4,4,1,0,'P','测试','pincerArmor',2]);
  const pa1 = new Card(['国民掷弹兵','Volksgrenadier','D','I',2,2,1,1,0,'','','draw1']);
  p1.owner = GAME.player; p1.zone = 'support'; p1.supSide = 'L'; p1.justDeployed = true; p1.justPlayed = true;
  pa1.owner = GAME.player; pa1.zone = 'support'; pa1.supSide = 'R'; pa1.justDeployed = true; pa1.justPlayed = true;
  GAME.player.support.push(p1, pa1);
  GAME.resolveEffectOnTarget('pincerArmor', GAME.player, p1, pa1);
  assert(pa1.atk === 3 && pa1.hp === 3 && pa1.maxHp === 3 && pa1.armor === 1,
    '钳击结对后伙伴应为3/3重甲1（实际 ' + pa1.atk + '/' + pa1.hp + ' 甲' + pa1.armor + '）');
  assert(p1.pincerPartnerUid === pa1.uid && pa1.pincerPartnerUid === p1.uid, '钳击应双向链接');

  GAME.resolveEffectOnTarget('suppressOrder', GAME.player, null, p1);
  assert(pa1.atk === 2 && pa1.hp === 2 && pa1.maxHp === 2 && pa1.armor === 0,
    '抑制后伙伴应失去+1/+1与重甲（实际 ' + pa1.atk + '/' + pa1.hp + ' 甲' + pa1.armor + '）');
  assert(pa1.pincerPartnerUid === 0 && p1.pincerPartnerUid === 0, '抑制后双方应断开钳击链接');
  assert(p1.atk === 4 && p1.hp === 4 && p1.maxHp === 4 && p1.kw === '' && p1.armor === 0,
    '被抑制单位应重置为4/4无词条无重甲（实际 ' + p1.atk + '/' + p1.hp + ' kw=' + p1.kw + ' 甲' + p1.armor + '）');

  // ---- 用例2：攻击抑制(suppress)解除钳击（pincerGuard 守护加成）----
  const p2 = new Card(['近卫钳击队','Guards Pincer Squad','S','I',2,3,2,1,0,'GP','测试','pincerGuard',2]);
  const pa2 = new Card(['动员兵','Mobilized Infantry','S','I',1,1,1,1,0,'','','dr_dmg2',4]);
  p2.owner = GAME.player; p2.zone = 'support'; p2.supSide = 'L'; p2.justDeployed = true; p2.justPlayed = true;
  pa2.owner = GAME.player; pa2.zone = 'support'; pa2.supSide = 'R'; pa2.justDeployed = true; pa2.justPlayed = true;
  GAME.player.support.push(p2, pa2);
  GAME.resolveEffectOnTarget('pincerGuard', GAME.player, p2, pa2);
  assert(pa2.atk === 2 && pa2.hp === 2 && pa2.hasG === true,
    '守护钳击结对后伙伴应为2/2且有守护（实际 ' + pa2.atk + '/' + pa2.hp + ' G=' + pa2.hasG + '）');

  const m18 = new Card(['M18地狱猫','M18 Hellcat','U','T',4,3,4,1,0,'B','','suppress',2]);
  m18.owner = GAME.enemy; m18.zone = 'support'; m18.supSide = 'L'; m18.justDeployed = true; m18.justPlayed = true;
  m18.canAct = true; m18.apSpent = 0; m18.attacksThisTurn = 0;
  GAME.enemy.support.push(m18);
  GAME.enemy.cmd = 10;
  GAME.doAttack(m18, { card: p2, zone: 'support' });
  assert(pa2.atk === 1 && pa2.hp === 1 && pa2.maxHp === 1 && pa2.hasG === false,
    '攻击抑制后伙伴应失去+1/+1与守护（实际 ' + pa2.atk + '/' + pa2.hp + ' G=' + pa2.hasG + '）');
  assert(pa2.pincerPartnerUid === 0 && p2.pincerPartnerUid === 0, '攻击抑制后双方应断开钳击链接');

  // ---- 用例3：攻击抑制解除钳击（pincerShock 冲击加成）----
  const p3 = new Card(['钳击突击队','Pincer Assault Team','J','I',3,2,2,1,0,'P','测试','pincerShock',2]);
  const pa3 = new Card(['步兵小队','Infantry Squad','J','I',2,2,1,1,0,'B','','']);
  p3.owner = GAME.player; p3.zone = 'support'; p3.supSide = 'L'; p3.justDeployed = true; p3.justPlayed = true;
  pa3.owner = GAME.player; pa3.zone = 'support'; pa3.supSide = 'R'; pa3.justDeployed = true; pa3.justPlayed = true;
  GAME.player.support.push(p3, pa3);
  GAME.resolveEffectOnTarget('pincerShock', GAME.player, p3, pa3);
  assert(pa3.atk === 3 && pa3.hp === 3 && pa3.hasC === true,
    '冲击钳击结对后伙伴应为3/3且有冲击（实际 ' + pa3.atk + '/' + pa3.hp + ' C=' + pa3.hasC + '）');

  const firefly = new Card(['萤火虫坦克','Sherman Firefly','B','T',5,5,5,2,1,'','','suppress',2]);
  firefly.owner = GAME.enemy; firefly.zone = 'support'; firefly.supSide = 'R'; firefly.justDeployed = true; firefly.justPlayed = true;
  firefly.canAct = true; firefly.apSpent = 0; firefly.attacksThisTurn = 0;
  GAME.enemy.support.push(firefly);
  GAME.enemy.cmd = 10;
  GAME.doAttack(firefly, { card: p3, zone: 'support' });
  assert(pa3.atk === 2 && pa3.hp === 2 && pa3.maxHp === 2 && pa3.hasC === false,
    '攻击抑制后伙伴应失去+1/+1与冲击（实际 ' + pa3.atk + '/' + pa3.hp + ' C=' + pa3.hasC + '）');
  assert(pa3.pincerPartnerUid === 0 && p3.pincerPartnerUid === 0, '攻击抑制后双方应断开钳击链接');

  console.log('=== 专项：被抑制时钳击失效 ===');
  console.log('  OK — 3 个用例全部通过（suppressOrder / M18攻击抑制 / 萤火虫攻击抑制，均正确解除双方钳击）');
  clearQueue();
}

// ---------------- 专项测试：动员累积血量真实生效 ----------------
function runMobilizeTest() {
  const Card = sandbox.Card;
  const applyDmg = sandbox._applyDmg;
  const assert = (cond, msg) => {
    if (cond) return;
    console.error('  ✗ 断言失败: ' + msg);
    process.exitCode = 1;
    throw new Error(msg);
  };

  seedGame(1);
  DeckStore.__queueDeck(DeckStore.byId('S', 'r0'));
  DeckStore.__queueDeck(DeckStore.byId('B', 'r0'));
  GAME._initGame('S');
  GAME.phase = 'play';

  const mob = new Card(['动员兵','Mobilized Infantry','S','I',1,1,1,1,0,'','动员（每回合累积+1/+1，受伤停止累积但数值保留）。亡计：对随机一个敌方单位造成2点伤害。','dr_dmg2',4,'mobilize']);
  mob.owner = GAME.player; mob.zone = 'support'; mob.supSide = 'L';
  GAME.player.support.push(mob);

  assert(mob.atk === 1 && mob.hp === 1 && mob.maxHp === 1,
    '初始应为1/1（实际 ' + mob.atk + '/' + mob.hp + ' max' + mob.maxHp + '）');

  // 熬过己方回合：动员累积 +1/+1 应真正落到 atk/hp/maxHp
  mob.resetTurn();
  assert(mob.atk === 2 && mob.hp === 2 && mob.maxHp === 2,
    '熬过1回合应真实 +1/+1 → 2/2（实际 ' + mob.atk + '/' + mob.hp + ' max' + mob.maxHp + '）');

  mob.resetTurn();
  assert(mob.atk === 3 && mob.hp === 3 && mob.maxHp === 3,
    '熬过2回合应 3/3（实际 ' + mob.atk + '/' + mob.hp + ' max' + mob.maxHp + '）');

  // 核心回归点：被打1点不应死，动员加的血必须有效
  applyDmg(mob, 1);
  assert(mob.hp === 2 && mob.hp > 0,
    '被打1点后应剩2血、不死（实际 hp=' + mob.hp + '）');
  assert(mob.mobStopped === true && mob.mobilized === false,
    '受伤后应停止累积（mobStopped=' + mob.mobStopped + '）');

  // 受伤后不再累积，但已获数值保留
  mob.resetTurn();
  assert(mob.atk === 3 && mob.maxHp === 3 && mob.hp === 2,
    '受伤后回合开始不应再累积，已获数值保留（实际 ' + mob.atk + '/' + mob.hp + ' max' + mob.maxHp + '）');

  // 被打致死点：3/2 再打2点 → hp=0 死亡（累计血量已真实参与结算）
  applyDmg(mob, 2);
  assert(mob.hp <= 0, '再打2点后应死亡（实际 hp=' + mob.hp + '）');

  console.log('=== 专项：动员累积血量真实生效 ===');
  console.log('  OK — 动员兵 1/1→3/3 真实叠加，被打1点不死，受伤停止累积且数值保留');
  clearQueue();
}

// ---------------- 主流程 ----------------
function main() {
  if (args.indexOf('--test-suppress') >= 0) {
    runSuppressTest();
    return;
  }
  if (args.indexOf('--test-mobilize') >= 0) {
    runMobilizeTest();
    return;
  }
  const factions = Object.keys(DEFAULT_DECKS);
  const decks = [];
  factions.forEach(fc => {
    DEFAULT_DECKS[fc].forEach(d => decks.push({ fc, id: d.id, name: d.name }));
  });

  // 单个调试对局
  const verboseArgs = args.filter(a => a.length <= 2 && /^[A-Z]$/.test(a));
  if (VERBOSE && verboseArgs.length >= 2) {
    const pa = decks.find(d => d.fc === verboseArgs[0] && d.id === (args[args.indexOf(verboseArgs[0]) + 1] || 'r0'));
    const eb = decks.find(d => d.fc === verboseArgs[1]);
    if (pa && eb) {
      const r = playOneGame(pa.fc, pa.id, eb.fc, eb.id, 1, 12345);
      console.log('调试对局:', pa.name, 'vs', eb.name, '=>', r.winner, '回合', r.turns);
      console.log('不变量违规:', r.violations.length ? r.violations : '无');
    }
    return;
  }

  const pickDeck = spec => {
    if (!spec || spec.indexOf(':') < 0) return null;
    const fc = spec.split(':')[0];
    const id = spec.split(':')[1];
    return decks.find(d => d.fc === fc && d.id === id) || null;
  };
  const listDecks = () => {
    console.log('可用卡组（用 阵营:卡组id 指定）：');
    Object.keys(DEFAULT_DECKS).forEach(fc => {
      const ids = decks.filter(d => d.fc === fc).map(d => d.id + '=' + d.name);
      console.log('  [' + fc + '] ' + ids.join('  '));
    });
  };

  // ---- 模式四：2v2 全组合胜率分析（所有二人队伍两两对抗） ----
  if (IS_2V2_ALL) {
    console.log('=== 2v2 全组合胜率分析 ===');
    console.log('  卡组数: ' + decks.length + '  ' + factions.map(fc => '[' + fc + ']' + DEFAULT_DECKS[fc].length).join(' '));
    const teams = [];
    for (let i = 0; i < decks.length; i++) {
      for (let j = i + 1; j < decks.length; j++) {
        teams.push({
          a: decks[i], b: decks[j],
          key: decks[i].fc + ':' + decks[i].id + '+' + decks[j].fc + ':' + decks[j].id,
        });
      }
    }
    const gPer = GAMES_PER_2V2ALL;
    const totalMatchups = teams.length * (teams.length - 1) / 2;
    console.log('  队伍数: ' + teams.length + '（任意两套不同卡组无序组队）');
    console.log('  每对阵局数: ' + gPer + '（交替先后手）  总对局: ' + (totalMatchups * gPer));
    console.log('');

    const tstat = {};
    teams.forEach(t => { tstat[t.key] = { win: 0, loss: 0, draw: 0, timeout: 0, games: 0, turns: 0 }; });

    const viol = [];
    let seed = 40000;
    let done = 0;
    const t0 = Date.now();

    for (let i = 0; i < teams.length; i++) {
      for (let j = i + 1; j < teams.length; j++) {
        const ti = teams[i], tj = teams[j];
        for (let g = 0; g < gPer; g++) {
          const blue = (i + j + g) % 2 === 0 ? ti : tj;
          const red = blue === ti ? tj : ti;
          if (process.env.SIM_TRACE) process.stderr.write('  > [' + ti.key + ' vs ' + tj.key + '] seed=' + seed + ' blue=' + blue.key + '\n');
          const r = playOneGame2v2(blue.a.fc, blue.a.id, blue.b.fc, blue.b.id, red.a.fc, red.a.id, red.b.fc, red.b.id, seed++);
          const bs = tstat[blue.key], rs = tstat[red.key];
          bs.games++; rs.games++; bs.turns += r.turns; rs.turns += r.turns;
          if (r.winner === 'player') { bs.win++; rs.loss++; }
          else if (r.winner === 'enemy') { rs.win++; bs.loss++; }
          else if (r.winner === 'draw') { bs.draw++; rs.draw++; }
          else { bs.timeout++; rs.timeout++; }
          if (r.violations.length) viol.push(blue.key + ' vs ' + red.key + ': ' + r.violations.join('; '));
        }
        done++;
        if (done % 500 === 0) {
          const el = ((Date.now() - t0) / 1000).toFixed(0);
          process.stderr.write('  进度 ' + done + '/' + totalMatchups + ' 对阵 (' + (done / totalMatchups * 100).toFixed(1) + '%) 用时 ' + el + 's  [' + ti.key + ' vs ' + tj.key + ']\n');
        }
      }
    }

    const secs = ((Date.now() - t0) / 1000).toFixed(1);
    console.log('用时: ' + secs + 's，总对局: ' + (totalMatchups * gPer));
    console.log('');

    const teamRows = teams.map(t => {
      const s = tstat[t.key];
      return { a: t.a, b: t.b, wr: s.win / Math.max(1, s.games), ...s };
    }).sort((x, y) => y.wr - x.wr);

    console.log('=== 2v2 队伍组合胜率榜（按胜率降序） ===');
    teamRows.forEach(r => {
      const wrPct = (r.wr * 100).toFixed(1).padStart(5);
      console.log(
        '  ' + wrPct + '%  [' + r.a.fc + '] ' + r.a.name.padEnd(12) + ' + [' + r.b.fc + '] ' + r.b.name.padEnd(12) +
        '  胜' + String(r.win).padStart(3) + ' 负' + String(r.loss).padStart(3) + ' 局' + String(r.games).padStart(3)
      );
    });

    const dstat = {};
    decks.forEach(d => { dstat[d.fc + ':' + d.id] = { fc: d.fc, name: d.name, win: 0, loss: 0, draw: 0, timeout: 0, games: 0 }; });
    teams.forEach(t => {
      const s = tstat[t.key];
      [t.a, t.b].forEach(d => {
        const k = d.fc + ':' + d.id;
        dstat[k].win += s.win; dstat[k].loss += s.loss; dstat[k].draw += s.draw;
        dstat[k].timeout += s.timeout; dstat[k].games += s.games;
      });
    });
    const deckRows = decks.map(d => {
      const s = dstat[d.fc + ':' + d.id];
      return { fc: d.fc, name: d.name, wr: s.win / Math.max(1, s.games), ...s };
    }).sort((x, y) => y.wr - x.wr);

    console.log('');
    console.log('=== 单卡组 2v2 胜率（按胜率降序） ===');
    deckRows.forEach(r => {
      const wrPct = (r.wr * 100).toFixed(1).padStart(5);
      console.log(
        '  ' + wrPct + '%  [' + r.fc + '] ' + r.name.padEnd(14) +
        '  胜' + String(r.win).padStart(4) + ' 负' + String(r.loss).padStart(4) + ' 局' + String(r.games).padStart(4)
      );
    });

    const fAgg = {};
    deckRows.forEach(r => {
      if (!fAgg[r.fc]) fAgg[r.fc] = { win: 0, games: 0, n: 0 };
      fAgg[r.fc].win += r.win; fAgg[r.fc].games += r.games; fAgg[r.fc].n++;
    });
    console.log('');
    console.log('=== 阵营平均 2v2 胜率 ===');
    Object.keys(fAgg).sort((x, y) => (fAgg[y].win / fAgg[y].games) - (fAgg[x].win / fAgg[x].games))
      .forEach(fc => {
        const f = fAgg[fc];
        console.log('  [' + fc + '] ' + ((f.win / f.games) * 100).toFixed(1) + '%  (' + f.n + ' 套卡组)');
      });

    console.log('');
    console.log('=== 不变量校验（钳击/指挥点） ===');
    console.log(viol.length ? '  发现 ' + viol.length + ' 处违规：' + viol.slice(0, 5).join(' | ') : '  OK — 无违规');
    return;
  }

  // ---- 模式三：2v2 批量模拟 ----
  if (IS_2V2) {
    const fallback = (fc, id) => decks.find(d => d.fc === fc && d.id === id);
    const A1 = pickDeck(SPEC_A1) || fallback('D', 'r0');
    const A2 = pickDeck(SPEC_A2) || fallback('S', 'r0');
    const B1 = pickDeck(SPEC_B1) || fallback('U', 'r0');
    const B2 = pickDeck(SPEC_B2) || fallback('B', 'r0');
    if (!A1 || !A2 || !B1 || !B2) { console.error('2v2 卡组解析失败（--a1/--a2/--b1/--b2 格式：阵营:卡组id）'); listDecks(); process.exitCode = 1; return; }
    console.log('=== 2v2 批量模拟 ===');
    console.log('  蓝方: [' + A1.fc + '] ' + A1.name + '  &  [' + A2.fc + '] ' + A2.name);
    console.log('  红方: [' + B1.fc + '] ' + B1.name + '  &  [' + B2.fc + '] ' + B2.name);
    console.log('  局数: ' + GAMES_PER);
    console.log('');
    const stat = {
      A: { win: 0, loss: 0, draw: 0, timeout: 0, turns: 0 },
      B: { win: 0, loss: 0, draw: 0, timeout: 0, turns: 0 },
    };
    const viol = [];
    for (let g = 0; g < GAMES_PER; g++) {
      const r = playOneGame2v2(A1.fc, A1.id, A2.fc, A2.id, B1.fc, B1.id, B2.fc, B2.id, SEED_OVERRIDE != null ? SEED_OVERRIDE + g : 20000 + g);
      stat.A.turns += r.turns; stat.B.turns += r.turns;
      if (r.winner === 'player') { stat.A.win++; stat.B.loss++; }
      else if (r.winner === 'enemy') { stat.B.win++; stat.A.loss++; }
      else if (r.winner === 'draw') { stat.A.draw++; stat.B.draw++; }
      else { stat.A.timeout++; stat.B.timeout++; }
      if (r.violations.length) viol.push('第' + (g + 1) + '局: ' + r.violations.join('; '));
    }
    const wrA = (stat.A.win / GAMES_PER * 100).toFixed(1);
    console.log('  蓝方 胜' + stat.A.win + ' 负' + stat.A.loss + ' 平' + stat.A.draw + ' 超时' + stat.A.timeout + '  胜率 ' + wrA + '%');
    console.log('  红方 胜' + stat.B.win + ' 负' + stat.B.loss + ' 平' + stat.B.draw + ' 超时' + stat.B.timeout + '  胜率 ' + (100 - wrA) + '%');
    console.log('  平均回合数: ' + (stat.A.turns / GAMES_PER).toFixed(1));
    console.log('');
    console.log('=== 不变量校验（钳击/指挥点） ===');
    console.log(viol.length ? '  发现 ' + viol.length + ' 处违规：' + viol.slice(0, 5).join(' | ') : '  OK — 无违规');
    return;
  }

  // ---- 模式一：双方各指定一套卡组，打定制对阵 ----
  if (SPEC_A && SPEC_B) {
    const A = pickDeck(SPEC_A), B = pickDeck(SPEC_B);
    if (!A) { console.error('找不到卡组 A：' + SPEC_A + '（格式 阵营:卡组id，如 B:r0）'); listDecks(); process.exitCode = 1; return; }
    if (!B) { console.error('找不到卡组 B：' + SPEC_B + '（格式 阵营:卡组id，如 J:r1）'); listDecks(); process.exitCode = 1; return; }
    console.log('=== 指定卡组对阵 ===');
    console.log('  A: [' + A.fc + '] ' + A.name + '  vs  B: [' + B.fc + '] ' + B.name);
    console.log('  每方局数: ' + GAMES_PER + '（双方轮流先后手）');
    console.log('');
    const stat = {
      A: { win: 0, loss: 0, draw: 0, timeout: 0, turns: 0 },
      B: { win: 0, loss: 0, draw: 0, timeout: 0, turns: 0 },
    };
    const viol = [];
    for (let g = 0; g < GAMES_PER; g++) {
      const r = playOneGame(A.fc, A.id, B.fc, B.id, 1, 5000 + g, g % 2 === 0);
      stat.A.turns += r.turns; stat.B.turns += r.turns;
      if (r.winner === 'player') { stat.A.win++; stat.B.loss++; }
      else if (r.winner === 'enemy') { stat.B.win++; stat.A.loss++; }
      else if (r.winner === 'draw') { stat.A.draw++; stat.B.draw++; }
      else { stat.A.timeout++; stat.B.timeout++; }
      if (r.violations.length) viol.push('第' + (g + 1) + '局: ' + r.violations.join('; '));
    }
    const wrA = (stat.A.win / GAMES_PER * 100).toFixed(1);
    console.log('  ' + A.name + ' 胜' + stat.A.win + ' 负' + stat.A.loss + ' 平' + stat.A.draw + ' 超时' + stat.A.timeout + '  胜率 ' + wrA + '%');
    console.log('  ' + B.name + ' 胜' + stat.B.win + ' 负' + stat.B.loss + ' 平' + stat.B.draw + ' 超时' + stat.B.timeout + '  胜率 ' + (100 - wrA) + '%');
    console.log('  平均回合数: ' + (stat.A.turns / GAMES_PER).toFixed(1));
    console.log('');
    console.log('=== 不变量校验（钳击/指挥点） ===');
    console.log(viol.length ? '  发现 ' + viol.length + ' 处违规：' + viol.slice(0, 5).join(' | ') : '  OK — 无违规');
    return;
  }

  // ---- 模式二：指定一套卡组，与其余全部卡组逐个对抗 ----
  if (SPEC_VS) {
    const A = pickDeck(SPEC_VS);
    if (!A) { console.error('找不到卡组：' + SPEC_VS + '（格式 阵营:卡组id，如 D:r3）'); listDecks(); process.exitCode = 1; return; }
    console.log('=== 指定卡组对全部对手 ===');
    console.log('  指定: [' + A.fc + '] ' + A.name + '   每对阵局数: ' + GAMES_PER);
    console.log('');
    const rows = [];
    let violCount = 0;
    let seed = 7000;
    decks.forEach(B => {
      if (B.fc === A.fc && B.id === A.id) return;
      let win = 0, loss = 0, draw = 0, timeout = 0, turns = 0;
      for (let g = 0; g < GAMES_PER; g++) {
        const r = playOneGame(A.fc, A.id, B.fc, B.id, 1, seed++, g % 2 === 0);
        turns += r.turns;
        if (r.winner === 'player') win++;
        else if (r.winner === 'enemy') loss++;
        else if (r.winner === 'draw') draw++;
        else timeout++;
        if (r.violations.length) violCount++;
      }
      rows.push({ name: B.name, fc: B.fc, win, loss, draw, timeout, turns, wr: win / Math.max(1, win + loss + draw) });
    });
    rows.sort((a, b) => b.wr - a.wr);
    rows.forEach(r => {
      console.log('  ' + (r.wr * 100).toFixed(1).padStart(5) + '%  [' + r.fc + '] ' + r.name.padEnd(14) +
        '  胜' + String(r.win).padStart(3) + ' 负' + String(r.loss).padStart(3) +
        ' 平' + String(r.draw).padStart(2) + ' 超时' + String(r.timeout).padStart(2) +
        ' 均' + (r.turns / Math.max(1, r.win + r.loss + r.draw + r.timeout)).toFixed(1) + '回合');
    });
    const tw = rows.reduce((s, r) => s + r.win, 0);
    const tl = rows.reduce((s, r) => s + r.loss, 0);
    console.log('');
    console.log('  合计: 胜' + tw + ' 负' + tl + '  总胜率 ' + (tw / Math.max(1, tw + tl) * 100).toFixed(1) + '%');
    console.log('  不变量校验: ' + (violCount ? '发现 ' + violCount + ' 局违规' : 'OK — 无违规'));
    return;
  }

  if ((SPEC_A && !SPEC_B) || (SPEC_B && !SPEC_A)) {
    console.error('--a 与 --b 需同时指定（如 --a B:r0 --b J:r1）；单独测一套卡组请用 --vs B:r0');
    process.exitCode = 1;
    return;
  }

  console.log('=== KARDS 卡组平衡模拟 ===');
  console.log('卡组数:', decks.length, ' 每对阵局数:', GAMES_PER);
  console.log('');

  const stats = {};
  decks.forEach(d => {
    stats[d.fc + ':' + d.id] = { name: d.name, fc: d.fc, win: 0, loss: 0, draw: 0, games: 0 };
  });

  let totalViolations = [];
  let seed = 1;
  const start = Date.now();

  for (let i = 0; i < decks.length; i++) {
    for (let j = 0; j < decks.length; j++) {
      if (i === j) continue;
      const A = decks[i], B = decks[j];
      for (let g = 0; g < GAMES_PER; g++) {
        const r = playOneGame(A.fc, A.id, B.fc, B.id, 1, seed++);
        const ka = A.fc + ':' + A.id, kb = B.fc + ':' + B.id;
        stats[ka].games++; stats[kb].games++;
        if (r.winner === 'player') { stats[ka].win++; stats[kb].loss++; }
        else if (r.winner === 'enemy') { stats[kb].win++; stats[ka].loss++; }
        else { stats[ka].draw++; stats[kb].draw++; }
        if (r.violations.length) {
          totalViolations.push(A.name + ' vs ' + B.name + ': ' + r.violations.join('; '));
        }
      }
    }
  }

  const secs = ((Date.now() - start) / 1000).toFixed(1);
  console.log('用时: ' + secs + 's，总对局: ' + (decks.length * (decks.length - 1) * GAMES_PER));
  console.log('');
  console.log('=== 各卡组胜率（按胜率降序） ===');

  const rows = decks.map(d => {
    const s = stats[d.fc + ':' + d.id];
    const wr = s.win / Math.max(1, s.games);
    return { ...s, fc: d.fc, id: d.id, name: d.name, wr };
  }).sort((a, b) => b.wr - a.wr);

  const factionAgg = {};
  rows.forEach(r => {
    if (!factionAgg[r.fc]) factionAgg[r.fc] = { win: 0, games: 0, n: 0 };
    factionAgg[r.fc].win += r.win; factionAgg[r.fc].games += r.games; factionAgg[r.fc].n++;
  });

  rows.forEach(r => {
    const wrPct = (r.wr * 100).toFixed(1).padStart(5);
    console.log(
      '  ' + wrPct + '%  [' + r.fc + '] ' + r.name.padEnd(14) +
      '  胜' + String(r.win).padStart(4) + ' 负' + String(r.loss).padStart(4) +
      ' 平' + String(r.draw).padStart(3) + ' 局' + String(r.games).padStart(4)
    );
  });

  console.log('');
  console.log('=== 阵营平均胜率 ===');
  Object.keys(factionAgg).sort((a, b) => (factionAgg[b].win / factionAgg[b].games) - (factionAgg[a].win / factionAgg[a].games))
    .forEach(fc => {
      const f = factionAgg[fc];
      console.log('  [' + fc + '] ' + ((f.win / f.games) * 100).toFixed(1) + '%  (' + f.n + ' 套卡组)');
    });

  console.log('');
  console.log('=== 不变量校验（钳击/指挥点） ===');
  if (!totalViolations.length) {
    console.log('  OK — 无违规：cmd 始终 <= maxCmd，钳击伙伴无悬空引用');
  } else {
    const uniq = {};
    totalViolations.forEach(v => { uniq[v] = (uniq[v] || 0) + 1; });
    console.log('  发现 ' + totalViolations.length + ' 处违规（去重 ' + Object.keys(uniq).length + ' 种）：');
    Object.keys(uniq).slice(0, 20).forEach(k => console.log('    [' + uniq[k] + 'x] ' + k));
  }

  // 专项：地狱难度指挥点作弊同步校验
  console.log('');
  console.log('=== 专项：地狱难度(AI_LEVEL=4)指挥点同步 ===');
  let cheatViolations = 0;
  for (let t = 0; t < 40; t++) {
    const r = playOneGame(decks[0].fc, decks[0].id, decks[4].fc, decks[4].id, 4, 900000 + t);
    if (r.violations.length) { cheatViolations++; if (t === 0) console.log('  示例违规:', r.violations.slice(0, 3)); }
  }
  console.log(cheatViolations === 0
    ? '  OK — 40局地狱难度无 cmd>maxCmd 违规（+2作弊已同步 maxCmd）'
    : '  发现 ' + cheatViolations + ' 局违规');
}

main();
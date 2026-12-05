'use strict';
const fs = require('fs');
const path = require('path');
const src = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');

function grabBody(name) {
  const pat = name + ':function';
  const i = src.indexOf(pat);
  if (i < 0) return null;
  let s = i + name.length + 1;
  let depth = 0;
  for (let k = s; k < src.length; k++) {
    if (src[k] === '{') depth++;
    else if (src[k] === '}') { depth--; if (depth === 0) return src.slice(s, k + 1); }
  }
  return null;
}

const names = ['_effectDmg', '_highThreatUnit', 'isTargetedEffect', '_threatRank', '_unitWorth', '_aoeValue', '_deployFxValue', '_isWastefulPlay'];
const bodies = names.map(grabBody);
bodies.forEach((b, i) => { if (!b) { console.error('抽取失败: ' + names[i]); process.exit(1); } });

const GAME = {
  _evalBoard: () => 0,
};
const build = new Function('GAME', 'var API={' + names.map((n, i) => n + ':' + bodies[i]).join(',') + '};\nreturn API;');
const G = build(GAME);
Object.keys(G).forEach(k => { GAME[k] = G[k]; });

let TARGETS = [];
GAME.getEffectTargets = function () { return TARGETS; };

function side(units) {
  const hp = units.filter(u => u.hp > 0);
  return { hp: 20, maxHp: 20, fc: 'D', allUnits: () => hp, fl: units, support: units, hand: [] };
}
function mkUnit(o) {
  return Object.assign({
    hp: 3, maxHp: 3, atk: 3, effectiveAtk: 3, cost: 3, armor: 0, zone: 'support',
    hasG: false, hasB: false, hasFr: false, isA: false, isO: false, isT: false, isI: false, isF: false, effCode: '',
    canStillAtk: true,
  }, o);
}
function card(fields) {
  return Object.assign({ isOrder: false, fx: '', effCode: '', cost: 3, cn: '测试' }, fields);
}

const checks = [];
function check(label, cond, info) { checks.push({ label, ok: !!cond, info }); }

// ===== 一、群解评分 =====
{
  const empty = side([]);
  const v0 = GAME._aoeValue('dmg1all', 1, side([]), empty);
  check('群解·敌方空场 → 极负分', v0 <= -50, '得分=' + v0);

  const oneBig = side([mkUnit({ hp: 8, maxHp: 8, atk: 2, effectiveAtk: 2, isI: true })]);
  const v1 = GAME._aoeValue('dmg1all', 1, side([]), oneBig);
  const twoSmall = side([mkUnit({ hp: 1, atk: 1, effectiveAtk: 1 }), mkUnit({ hp: 1, atk: 1, effectiveAtk: 1 })]);
  const v2s = GAME._aoeValue('dmg1all', 1, side([]), twoSmall);
  const threeSmall = side([mkUnit({ hp: 1, atk: 1, effectiveAtk: 1 }), mkUnit({ hp: 1, atk: 1, effectiveAtk: 1 }), mkUnit({ hp: 1, atk: 1, effectiveAtk: 1 })]);
  const v3 = GAME._aoeValue('dmg1all', 1, side([]), threeSmall);
  check('群解·1个打不死大单位 → 负分（留牌）', v1 < 0, '得分=' + v1.toFixed(1));
  check('群解·2个1血兵全清 → 正分', v2s > 0, '得分=' + v2s.toFixed(1));
  check('群解·3个1血兵全清 → 显著正分', v3 > v2s, v3.toFixed(1) + ' vs ' + v2s.toFixed(1));
  check('群解·3小兵收益 > 单大单位', v3 > v1 + 20, v3.toFixed(1) + ' vs ' + v1.toFixed(1));

  const twoMed = side([mkUnit({ hp: 2, atk: 2, effectiveAtk: 2 }), mkUnit({ hp: 2, atk: 2, effectiveAtk: 2 })]);
  const v2 = GAME._aoeValue('dmg2all', 2, side([]), twoMed);
  check('群解·2个2血被2伤全清 → 正分', v2 > 0, '得分=' + v2.toFixed(1));

  const armor = side([mkUnit({ hp: 5, maxHp: 5, armor: 3, effectiveAtk: 1 })]);
  const va = GAME._aoeValue('dmg2all', 2, side([]), armor);
  check('群解·重甲吸收全部 → 极负分', va <= -50, '得分=' + va);
}

// ===== 二、伤害部署评分 =====
{
  const empty = side([]);
  const aoeDeploy = card({ fx: 'dmg1all', cn: '群伤部署' });
  const vd0 = GAME._deployFxValue(aoeDeploy, side([]), empty);
  check('部署·群伤部署敌方空场 → 大幅扣分', vd0 <= -50, '得分=' + vd0);

  const opp3 = side([mkUnit({ hp: 1, atk: 1, effectiveAtk: 1 }), mkUnit({ hp: 1, atk: 1, effectiveAtk: 1 }), mkUnit({ hp: 1, atk: 1, effectiveAtk: 1 })]);
  const vd3 = GAME._deployFxValue(aoeDeploy, side([]), opp3);
  check('部署·群伤部署敌方3小兵 → 正分', vd3 > 0, '得分=' + vd3.toFixed(1));

  const targeted = card({ fx: 'dmg2', cn: '单体伤害部署' });
  TARGETS = [];
  check('部署·指向性伤害部署无目标 → 重罚', GAME._deployFxValue(targeted, side([]), empty) <= -50,
    '得分=' + GAME._deployFxValue(targeted, side([]), empty));

  const big = mkUnit({ hp: 2, maxHp: 2, atk: 8, effectiveAtk: 8, isI: true });
  TARGETS = [big];
  const canKill = GAME._deployFxValue(targeted, side([]), side([big]));
  check('部署·指向性伤害能杀8攻单位 → 重奖', canKill >= 10, '得分=' + canKill.toFixed(1));

  const tanky = mkUnit({ hp: 9, maxHp: 9, atk: 1, effectiveAtk: 1 });
  TARGETS = [tanky];
  check('部署·打不死低威胁单位 → 不加分', GAME._deployFxValue(targeted, side([]), side([tanky])) <= 0,
    '得分=' + GAME._deployFxValue(targeted, side([]), side([tanky])).toFixed(1));
  TARGETS = [];
}

// ===== 三、空放拦截 =====
{
  const ai = side([]);
  const empty = side([]);
  const one = side([mkUnit({ hp: 8, maxHp: 8, atk: 3, effectiveAtk: 3 })]);
  const three = side([mkUnit({ hp: 1, effectiveAtk: 1 }), mkUnit({ hp: 1, effectiveAtk: 1 }), mkUnit({ hp: 1, effectiveAtk: 1 })]);

  const aoe = card({ isOrder: true, fx: 'dmg1all', cn: '扫场' });
  check('拦截·空场扫场 → 拦截', GAME._isWastefulPlay(aoe, ai, empty));
  check('拦截·单大单位+1伤扫场 → 拦截', GAME._isWastefulPlay(aoe, ai, one));
  check('拦截·3小兵扫场 → 允许', !GAME._isWastefulPlay(aoe, ai, three));

  const hq = card({ isOrder: true, fx: 'dmg2hq', cn: '直伤总部' });
  check('拦截·空场直伤总部 → 允许', !GAME._isWastefulPlay(hq, ai, empty));

  const kill = card({ isOrder: true, fx: 'kill2c', cn: '击杀' });
  check('拦截·空场击杀指令 → 拦截', GAME._isWastefulPlay(kill, ai, empty));

  const dmgDeploy = card({ isOrder: false, fx: 'dmg1all', cn: '群伤部署' });
  check('拦截·空场群伤部署 → 允许（单位本体有价值）', !GAME._isWastefulPlay(dmgDeploy, ai, empty));
  check('拦截·有3小兵群伤部署 → 允许', !GAME._isWastefulPlay(dmgDeploy, ai, three));

  // 回归：战斗被动/亡计等带 dmg 字样的单位不应被误判为伤害部署而拦截
  const tankPassive = card({ isOrder: false, fx: '', effCode: 'dmgBonusTank', cn: '四号突击坦克' });
  check('拦截·战斗被动单位(dmgBonusTank) → 不拦截', !GAME._isWastefulPlay(tankPassive, ai, empty));
  const deathrattle = card({ isOrder: false, fx: '', effCode: 'dr_dmg2all', cn: '虎I重型坦克' });
  check('拦截·亡计单位(dr_dmg2all) → 不拦截', !GAME._isWastefulPlay(deathrattle, ai, empty));
  const numAdv = card({ isOrder: false, fx: '', effCode: 'dmgBonusNumAdv', cn: '一式炮战车' });
  check('拦截·数量优势被动(dmgBonusNumAdv) → 不拦截', !GAME._isWastefulPlay(numAdv, ai, empty));

  const drawDeploy = card({ isOrder: false, fx: 'draw1', cn: '抽牌部署' });
  check('拦截·抽牌部署 → 不拦截', !GAME._isWastefulPlay(drawDeploy, ai, empty));
}

// ===== 四、增益/治疗部署（进攻时机计值） =====
{
  const ai = side([]);
  const opp = side([]);

  const ready1 = mkUnit({ hp: 3, maxHp: 3, atk: 3, effectiveAtk: 3, canStillAtk: true });
  const ready2 = mkUnit({ hp: 3, maxHp: 3, atk: 3, effectiveAtk: 3, canStillAtk: true });
  const ex1 = mkUnit({ hp: 3, maxHp: 3, atk: 3, effectiveAtk: 3, canStillAtk: false });
  const ex2 = mkUnit({ hp: 3, maxHp: 3, atk: 3, effectiveAtk: 3, canStillAtk: false });
  const buffCard = card({ fx: 'buff1', cn: '增益部署' });

  TARGETS = [ready1, ready2];
  const vReady = GAME._deployFxValue(buffCard, ai, opp);
  TARGETS = [ex1, ex2];
  const vExh = GAME._deployFxValue(buffCard, ai, opp);
  check('增益部署·可进攻受益 > 已行动受益', vReady > 0 && vReady > vExh,
    vReady.toFixed(1) + ' vs ' + vExh.toFixed(1));

  const hurtUnit = mkUnit({ hp: 1, maxHp: 3, atk: 3, effectiveAtk: 3 });
  TARGETS = [hurtUnit];
  const vHeal = GAME._deployFxValue(card({ fx: 'heal2', cn: '治疗部署' }), ai, opp);
  check('治疗部署·重伤单位治疗为正分', vHeal > 0, '得分=' + vHeal.toFixed(1));

  const fatUnit = mkUnit({ hp: 6, maxHp: 6, atk: 1, effectiveAtk: 1 });
  TARGETS = [fatUnit];
  const vFire = GAME._deployFxValue(card({ fx: 'innerFire', cn: '背水一战' }), ai, opp);
  check('innerFire·高血低攻单位为正分', vFire > 0, '得分=' + vFire.toFixed(1));
  TARGETS = [];
}

// ===== 五、回归 =====
{
  const plain = card({ isOrder: false, fx: '', cn: '普通单位' });
  check('回归·普通单位不拦截', !GAME._isWastefulPlay(plain, side([]), side([])));
}

let fail = 0;
checks.forEach(c => {
  console.log((c.ok ? '  PASS  ' : '  FAIL  ') + c.label + (c.info ? '  (' + c.info + ')' : ''));
  if (!c.ok) fail++;
});
console.log('\n---- ' + (checks.length - fail) + ' passed, ' + fail + ' failed ----');
if (fail) process.exitCode = 1;
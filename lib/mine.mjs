import fs from 'node:fs';
import path from 'node:path';

/**
 * 个人战报统计。数据来自 data/my-battles.json（由 scripts/grab-my.mjs 抓取）。
 *
 * 注意：battle_list / d_battle_list 各 7 位 = 1 阴阳师 + 5 式神 + 1 召唤位(9xx)。
 * 阴阳师 id 是 10-16，召唤位 id >= 900，统计时都要排除。
 */
export const YYS_IDS = new Set([10, 11, 12, 13, 14, 15, 16]);

export function isYys(id) { return YYS_IDS.has(Number(id)); }
export function isPet(id) { return Number(id) >= 900; }

export function loadMyBattles(file) {
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

const pct = (w, g) => (g ? Math.round((w / g) * 1000) / 10 : 0);

/** 把 7 位拆成 {yys, team[5]} ；兼容顺序不确定的情况 */
export function splitTeam(ids) {
  const list = (ids || []).map(Number).filter(Boolean);
  const yys = list.find((x) => isYys(x)) ?? null;
  const team = list.filter((x) => !isYys(x) && !isPet(x)).slice(0, 5);
  return { yys, team };
}

export function summarize(raw) {
  // 兼容两种格式：斗技助手原表行（battles）或仓库脱敏格式（data，字段名缩短）
  if (raw && Array.isArray(raw.data)) {
    raw = { ...raw, battles: raw.data.map((r) => ({
      time: r.t ? new Date(r.t * 1000).toISOString().slice(0, 19).replace('T', ' ') : '',
      win: !!r.win, score: r.score, oppScore: r.oppScore, dur: r.dur, round: r.round,
      myYys: r.yys, enemyYys: r.oppYys,
      myTeam: (r.team || []).map(String), enemyTeam: (r.opp || []).map(String),
      banSelf: r.ban == null ? '' : String(r.ban), banEnemy: r.oppBan == null ? '' : String(r.oppBan),
      myName: '', oppName: '', myServer: '', oppServer: '',
    })) };
  }
  const battles = (raw && raw.battles) || [];
  const rows = battles.map((b) => {
    const mine = splitTeam(b.myTeam);
    const theirs = splitTeam(b.enemyTeam);
    return {
      ...b,
      myYys: mine.yys,
      myTeam5: mine.team,
      enemyYys: theirs.yys,
      enemyTeam5: theirs.team,
    };
  }).filter((r) => r.myTeam5.length === 5 && r.enemyTeam5.length === 5);

  const wins = rows.filter((r) => r.win).length;
  const dates = rows.map((r) => (r.time || '').slice(0, 10)).filter(Boolean).sort();
  return {
    all: rows,
    games: rows.length,
    wins,
    losses: rows.length - wins,
    winRate: pct(wins, rows.length),
    firstDate: dates[0] || null,
    lastDate: dates[dates.length - 1] || null,
    head: raw ? raw.head : '',
    grabbedAt: raw ? raw.grabbedAt : null,
  };
}

/** 我常用阵容（按顺序，反应翻卡顺序） */
export function myTeams(rows) {
  const m = new Map();
  for (const r of rows) {
    const k = r.myTeam5.join('|');
    if (!m.has(k)) m.set(k, { team: r.myTeam5, games: 0, wins: 0 });
    const x = m.get(k); x.games++; if (r.win) x.wins++;
  }
  return [...m.values()].map((x) => ({ ...x, winRate: pct(x.wins, x.games) })).sort((a, b) => b.games - a.games);
}

/** 我对每个对手式神的胜率 */
export function vsShishen(rows) {
  const m = new Map();
  for (const r of rows) {
    for (const id of r.enemyTeam5) {
      if (!m.has(id)) m.set(id, { games: 0, wins: 0 });
      const x = m.get(id); x.games++; if (r.win) x.wins++;
    }
  }
  return [...m.entries()].map(([id, x]) => ({ id, games: x.games, wins: x.wins, winRate: pct(x.wins, x.games) })).sort((a, b) => b.games - a.games);
}

/** 我携带某式神时的胜率 */
export function withShishen(rows) {
  const m = new Map();
  for (const r of rows) {
    for (const id of r.myTeam5) {
      if (!m.has(id)) m.set(id, { games: 0, wins: 0 });
      const x = m.get(id); x.games++; if (r.win) x.wins++;
    }
  }
  return [...m.entries()].map(([id, x]) => ({ id, games: x.games, wins: x.wins, winRate: pct(x.wins, x.games) })).sort((a, b) => b.games - a.games);
}

/** Ban 位 */
export function banStats(rows) {
  const self = new Map(); const enemy = new Map();
  for (const r of rows) {
    if (r.banSelf) self.set(r.banSelf, (self.get(r.banSelf) || 0) + 1);
    if (r.banEnemy) enemy.set(r.banEnemy, (enemy.get(r.banEnemy) || 0) + 1);
  }
  const fmt = (m) => [...m.entries()].map(([id, n]) => ({ id, count: n, rate: pct(n, rows.length) })).sort((a, b) => b.count - a.count);
  return { self: fmt(self), enemy: fmt(enemy) };
}

/** 每日战绩 + 上分曲线 */
export function daily(rows) {
  const m = new Map();
  for (const r of rows) {
    const d = (r.time || '').slice(0, 10);
    if (!d) continue;
    if (!m.has(d)) m.set(d, { day: d, games: 0, wins: 0, scores: [] });
    const x = m.get(d); x.games++; if (r.win) x.wins++; if (Number.isFinite(r.score)) x.scores.push(r.score);
  }
  return [...m.values()].map((x) => ({
    day: x.day, games: x.games, wins: x.wins, winRate: pct(x.wins, x.games),
    scoreMin: x.scores.length ? Math.min(...x.scores) : null,
    scoreMax: x.scores.length ? Math.max(...x.scores) : null,
  })).sort((a, b) => a.day.localeCompare(b.day));
}

/** 御魂：个人战报里没带御魂数据，先留空接口 */
export function soulStats() { return []; }
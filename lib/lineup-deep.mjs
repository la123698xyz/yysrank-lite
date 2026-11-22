import { openSource, loadDicts } from './source.mjs';

/**
 * 以「我常用的阵容」为条件，扫全服库里所有用到这套阵容的对局，
 * 按 对手阵容 / 对方每个式神 / 我方御魂 / 胜负 交叉整理。
 *
 * 数据语义（踩过的坑，改前先读 project README）：
 *  - 每场对局在库里存两行（双方视角，阵容互换），必须按 btime+无序阵容对去重
 *  - 式神/阵容两侧都记一次出场，各自带自己那视角的胜负
 */
const pct = (w, g) => (g ? Math.round((w / g) * 1000) / 10 : 0);

function parseSouls(text, dict) {
  const out = {};
  if (!text) return out;
  for (const part of String(text).split(',')) {
    const [sid, suid] = part.split(':').map(Number);
    if (!sid) continue;
    const name = (dict.shishen.get(sid) || {}).name || dict.alias.get(sid) || ('#' + sid);
    out[name] = dict.souls.get(suid) || (suid === 0 ? '散' : ('#' + suid));
  }
  return out;
}

export function analyzeLineup(myNames, { bandKey = null, bands = null, onProgress } = {}) {
  if (!myNames || myNames.length !== 5) throw new Error('需要恰好 5 个式神');
  const dict = loadDicts();
  const idOf = new Map();
  for (const [id, s] of dict.shishen) idOf.set(s.name, Number(id));
  for (const [id, n] of dict.alias) if (!idOf.has(n)) idOf.set(n, Number(id));
  const missing = myNames.filter((n) => !idOf.has(n));
  if (missing.length) throw new Error('不认识的式神: ' + missing.join(', '));
  const target = myNames.map((n) => idOf.get(n)).sort((a, b) => a - b).join(',');
  const nm = (id) => (dict.shishen.get(Number(id)) || {}).name || dict.alias.get(Number(id)) || ('#' + id);

  const src = openSource();
  const total = src.prepare('select count(*) c from lineups').get().c;
  const seen = new Set();
  let scanned = 0, matched = 0;
  const oppTeam = new Map();   // 对方阵容 -> {games,wins}
  const oppSingle = new Map(); // 对方单个式神 -> {games,wins}
  const mySoulCombo = new Map(); // 我方御魂组合 -> {games,wins}
  const mySoulPerShishen = new Map(); // 式神|套装 -> {games,wins}
  const oppSoul = new Map();   // 对方御魂 -> {games,wins}
  const byScore = new Map();   // 分数段 -> {games,wins}
  const byDay = new Map();     // 日期 -> {games,wins}
  let wins = 0;
  let soulOk = 0, oppSoulOk = 0;
  let durSum = 0, durN = 0;

  const stmt = src.prepare('SELECT day, score, ms_ids, os_ids, ms_souls, os_souls, win, btime, dur, role_name, opp_name, opp_score FROM lineups ORDER BY btime, id');
  for (const r of stmt.iterate()) {
    scanned++;
    if (onProgress && scanned % 50000 === 0) onProgress(scanned, total, matched);
    if (r.btime) {
      const a = String(r.ms_ids), b = String(r.os_ids);
      const bk = r.btime + '|' + (a < b ? a + '::' + b : b + '::' + a);
      if (seen.has(bk)) continue;
      seen.add(bk);
    }
    const mine = String(r.ms_ids || '').split(',').map(Number).filter(Boolean);
    const theirs = String(r.os_ids || '').split(',').map(Number).filter(Boolean);
    if (mine.length !== 5 || theirs.length !== 5) continue;
    // 目标阵容可能在「我方」，也可能在「对方」——两侧都算命中
    const mineKey = mine.slice().sort((x, y) => x - y).join(',');
    const theKey = theirs.slice().sort((x, y) => x - y).join(',');
    let win = null, mySide = null, oppIds = null, mySouls = null, oppSouls = null;
    if (mineKey === target) { win = !!r.win; mySide = 'ms'; oppIds = theirs; mySouls = r.ms_souls; oppSouls = r.os_souls; }
    else if (theKey === target) { win = !r.win; mySide = 'os'; oppIds = mine; mySouls = r.os_souls; oppSouls = r.ms_souls; }
    else continue;
    if (bandKey) {
      const band = bands && bands.find((x) => x.key === bandKey);
      if (band && !(r.score >= band.min && r.score < band.max)) continue;
    }
    matched++;
    if (win) wins++;

    const ok = oppIds.map(nm).join('|');
    let o = oppTeam.get(ok); if (!o) { o = { games: 0, wins: 0 }; oppTeam.set(ok, o); }
    o.games++; if (win) o.wins++;

    for (const id of new Set(oppIds)) {
      let x = oppSingle.get(id); if (!x) { x = { games: 0, wins: 0 }; oppSingle.set(id, x); }
      x.games++; if (win) x.wins++;
    }

    const ms = parseSouls(mySouls, dict);
    const names = Object.keys(ms);
    if (names.length) {
      soulOk++;
      const combo = myNames.map((n) => n + '=' + (ms[n] || '-')).join('|');
      let c = mySoulCombo.get(combo); if (!c) { c = { games: 0, wins: 0, souls: ms }; mySoulCombo.set(combo, c); }
      c.games++; if (win) c.wins++;
      for (const n of names) {
        const k = n + '\u0000' + ms[n];
        let x = mySoulPerShishen.get(k); if (!x) { x = { games: 0, wins: 0 }; mySoulPerShishen.set(k, x); }
        x.games++; if (win) x.wins++;
      }
    }

    const os2 = parseSouls(oppSouls, dict);
    const onames = Object.keys(os2);
    if (onames.length) {
      oppSoulOk++;
      for (const n of onames) {
        const k = n + '\u0000' + os2[n];
        let x = oppSoul.get(k); if (!x) { x = { games: 0, wins: 0 }; oppSoul.set(k, x); }
        x.games++; if (win) x.wins++;
      }
    }

    const bk = bandKey || (r.score >= 6000 ? 's100' : r.score >= 4800 ? 's60_100' : r.score >= 3900 ? 's30_60' : r.score >= 3000 ? 's0_30' : 'lt3000');
    let sb = byScore.get(bk); if (!sb) { sb = { games: 0, wins: 0 }; byScore.set(bk, sb); }
    sb.games++; if (win) sb.wins++;

    let db2 = byDay.get(r.day); if (!db2) { db2 = { games: 0, wins: 0 }; byDay.set(r.day, db2); }
    db2.games++; if (win) db2.wins++;
    if (Number(r.dur) > 0) { durSum += Number(r.dur); durN++; }
  }
  src.close();
  if (onProgress) onProgress(scanned, total, matched);

  const statRows = (m, label) => [...m.entries()].map(([k, v]) => ({ [label]: k, games: v.games, wins: v.wins, winRate: pct(v.wins, v.games) })).sort((a, b) => b.games - a.games);

  return {
    lineup: myNames,
    scanned, matched, wins, losses: matched - wins, winRate: pct(wins, matched),
    avgDuration: durN ? Math.round(durSum / durN) : null,
    coverage: { soul: pct(soulOk, matched), oppSoul: pct(oppSoulOk, matched) },
    opponents: statRows(oppTeam, 'key').map((x) => ({ team: String(x.key).split('|'), games: x.games, wins: x.wins, winRate: x.winRate })),
    opponentShishen: [...oppSingle.entries()].map(([id, v]) => ({ id, name: nm(id), games: v.games, wins: v.wins, winRate: pct(v.wins, v.games) })).sort((a, b) => b.games - a.games),
    mySoulCombos: [...mySoulCombo.entries()].map(([k, v]) => ({ souls: v.souls, games: v.games, wins: v.wins, winRate: pct(v.wins, v.games) })).sort((a, b) => b.games - a.games),
    mySoulPerShishen: [...mySoulPerShishen.entries()].map(([k, v]) => { const [s, soul] = k.split('\u0000'); return { shishen: s, soul, games: v.games, wins: v.wins, winRate: pct(v.wins, v.games) }; }).sort((a, b) => b.games - a.games),
    opponentSouls: [...oppSoul.entries()].map(([k, v]) => { const [s, soul] = k.split('\u0000'); return { shishen: s, soul, games: v.games, winRate: pct(v.wins, v.games) }; }).sort((a, b) => b.games - a.games),
    byBand: [...byScore.entries()].map(([k, v]) => ({ band: k, games: v.games, winRate: pct(v.wins, v.games) })),
    byDay: [...byDay.entries()].map(([k, v]) => ({ day: k, games: v.games, winRate: pct(v.wins, v.games) })).sort((a, b) => a.day.localeCompare(b.day)),
  };
}

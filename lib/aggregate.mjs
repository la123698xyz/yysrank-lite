import fs from 'node:fs';
import path from 'node:path';
import { available, openSource, loadDicts, COMPACT_FILE, hasCompact, readCompact } from './source.mjs';

export const BANDS = [
  { key: 'lt3000', label: '名仕以下(<3000分)', min: -1e9, max: 3000 },
  { key: 's0_30', label: '0-30星(3000-3900)', min: 3000, max: 3900 },
  { key: 's30_60', label: '30-60星(3900-4800)', min: 3900, max: 4800 },
  { key: 's60_100', label: '60-100星(4800-6000)', min: 4800, max: 6000 },
  { key: 's100', label: '100星+(>=6000)', min: 6000, max: 1e9 },
];
export function bandOf(score) {
  const n = Number(score);
  if (!Number.isFinite(n)) return null;
  return BANDS.find((b) => n >= b.min && n < b.max) || null;
}
const pct = (w, g) => (g ? Math.round((w / g) * 1000) / 10 : 0);

/**
 * 建聚合。两条数据来源，优先级：本地斗技助手库 > 仓库自带 battles-compact.json。
 *
 * 两条必须记住的事实：
 * 1. 库里同一场对局存两行（双方视角，阵容互换）。不去重 → 场次翻倍、胜率恒 50%。
 * 2. 式神/阵容两侧都要记一次出场，但每侧带自己那场的胜负。
 */
export function buildAggregate({ onProgress } = {}) {
  const useLocal = available();
  const dict = loadDicts();
  const rename = (id) => (dict.shishen.get(Number(id)) || {}).name || dict.alias.get(Number(id)) || ('#' + id);
  const soulName = (id) => dict.souls.get(id) || (id === 0 ? '散' : ('#' + id));

  const mk = () => new Map();
  const shishen = mk(), shishenByBand = mk();
  const teams = mk(), teamsByBand = mk();
  const pairs = mk();
  const souls = mk(), soulsByBand = mk();
  const bandBattles = new Map();
  const daily = new Map();
  const shishenDaily = mk();
  const get = (m, k, init) => { let r = m.get(k); if (!r) { r = init(); m.set(k, r); } return r; };
  const stat = () => ({ games: 0, wins: 0 });

  let n = 0, rawTotal = 0, battles = 0;
  const seenBattle = new Set();

  const handle = (day, score, winFlag, btime, dur, msIds, osIds, msSouls) => {
    if (btime) {
      const a = msIds.join(','), b = osIds.join(',');
      const bk = btime + '|' + (a < b ? a + '::' + b : b + '::' + a);
      if (seenBattle.has(bk)) return;
      seenBattle.add(bk);
    }
    const my = msIds.map(rename), en = osIds.map(rename);
    if (my.length !== 5 || en.length !== 5) return;
    battles++;
    const band = bandOf(score);
    const bandKey = band ? band.key : 'unknown';
    const win = !!winFlag;

    const bb = get(bandBattles, bandKey, stat); bb.games++; if (win) bb.wins++;

    const touchSh = (name, w, side) => {
      const one = (m) => {
        const r = get(m, name, () => ({ myGames: 0, myWins: 0, enemyGames: 0, enemyWins: 0 }));
        if (side === 'my') { r.myGames++; if (w) r.myWins++; } else { r.enemyGames++; if (w) r.enemyWins++; }
      };
      one(shishen);
      if (!shishenByBand.has(bandKey)) shishenByBand.set(bandKey, mk());
      one(shishenByBand.get(bandKey));
    };
    for (const x of my) touchSh(x, win, 'my');
    for (const x of en) touchSh(x, !win, 'enemy');

    for (const x of my) {
      if (!shishenDaily.has(x)) shishenDaily.set(x, new Map());
      const d = shishenDaily.get(x);
      const rd = get(d, day, stat); rd.games++; if (win) rd.wins++;
    }

    const touchTeam = (key, w) => {
      const one = (m) => { const r = get(m, key, stat); r.games++; if (w) r.wins++; };
      one(teams);
      if (!teamsByBand.has(bandKey)) teamsByBand.set(bandKey, mk());
      one(teamsByBand.get(bandKey));
    };
    const myKey = my.join('|'), enKey = en.join('|');
    touchTeam(myKey, win);
    touchTeam(enKey, !win);

    const touchPair = (key, w) => { const r = get(pairs, key, stat); r.games++; if (w) r.wins++; };
    touchPair(myKey + '::' + enKey, win);
    touchPair(enKey + '::' + myKey, !win);

    if (msSouls) {
      for (const part of String(msSouls).split(',')) {
        const [sid, suid] = part.split(':').map(Number);
        if (!sid || suid === undefined) continue;
        const sk = rename(sid) + '\u0000' + soulName(suid);
        const one = (m) => { const x = get(m, sk, stat); x.games++; if (win) x.wins++; };
        one(souls);
        if (!soulsByBand.has(bandKey)) soulsByBand.set(bandKey, mk());
        one(soulsByBand.get(bandKey));
      }
    }

    const d = get(daily, day, stat); d.games++; if (win) d.wins++;
  };

  if (useLocal) {
    const src = openSource();
    rawTotal = src.prepare('SELECT count(*) AS c FROM lineups').get().c;
    const stmt = src.prepare('SELECT day, score, ms_ids, os_ids, ms_souls, win, btime, dur FROM lineups ORDER BY btime, id');
    for (const r of stmt.iterate()) {
      n++;
      if (onProgress && n % 50000 === 0) onProgress(n, rawTotal);
      handle(r.day, r.score, r.win, r.btime, r.dur,
        String(r.ms_ids || '').split(',').map(Number).filter(Boolean),
        String(r.os_ids || '').split(',').map(Number).filter(Boolean),
        r.ms_souls);
    }
    src.close();
    sourceKind = 'local';
  } else if (hasCompact()) {
    const j = readCompact();
    rawTotal = j.data.length;
    for (const row of j.data) {
      n++;
      if (onProgress && n % 50000 === 0) onProgress(n, rawTotal);
      // [day, score, win, btime, dur, yysId, myIds, enemyIds, mySouls, enemySouls]
      handle(row[0], row[1], row[2], row[3], row[4], row[6] || [], row[7] || [], row[8]);
    }
    sourceKind = 'compact';
  } else {
    throw new Error('没有数据来源：找不到斗技助手库，也没有 data/battles-compact.json');
  }

  if (onProgress) onProgress(rawTotal, rawTotal);

  const shishenOut = (m) => [...m.entries()].map(([name, v]) => ({
    key: name, name,
    myGames: v.myGames, myWins: v.myWins, myWinRate: pct(v.myWins, v.myGames),
    enemyGames: v.enemyGames, enemyWinRate: pct(v.enemyWins, v.enemyGames),
    games: v.myGames + v.enemyGames,
    pickRate: pct(v.myGames + v.enemyGames, battles * 10),
  })).sort((a, b) => b.games - a.games);
  const statOut = (m) => [...m.entries()].map(([k, v]) => ({ key: k, games: v.games, wins: v.wins, winRate: pct(v.wins, v.games) }));
  const byBandObj = (m, fn) => Object.fromEntries([...m.entries()].map(([k, mm]) => [k, fn(mm)]));

  return {
    builtAt: new Date().toISOString(),
    source: { battles, rawRows: rawTotal, days: [...daily.keys()].sort(), kind: sourceKind },
    dicts: {
      shishen: [...dict.shishen.entries()].map(([id, s]) => ({ id, name: s.name, rarityName: s.rarityName, icon: s.icon, pinyin: s.pinyin || '', initials: s.initials || '' })),
      yys: [...dict.yys.entries()].map(([id, name]) => ({ id, name })),
      servers: [...dict.servers.entries()].map(([id, s]) => ({ id, name: s.name, region: s.region })),
    },
    bands: BANDS,
    shishen: shishenOut(shishen),
    shishenByBand: byBandObj(shishenByBand, shishenOut),
    teams: statOut(teams).sort((a, b) => b.games - a.games),
    teamsByBand: byBandObj(teamsByBand, (m) => statOut(m).sort((a, b) => b.games - a.games)),
    pairs: statOut(pairs).sort((a, b) => b.games - a.games),
    souls: statOut(souls).sort((a, b) => b.games - a.games),
    soulsByBand: byBandObj(soulsByBand, (m) => statOut(m).sort((a, b) => b.games - a.games)),
    bandBattles: Object.fromEntries([...bandBattles.entries()].map(([k, v]) => [k, { games: v.games, wins: v.wins, winRate: pct(v.wins, v.games) }])),
    daily: [...daily.entries()].map(([day, v]) => ({ day, games: v.games, wins: v.wins, winRate: pct(v.wins, v.games) })).sort((a, b) => a.day.localeCompare(b.day)),
    shishenDaily: byBandObj(shishenDaily, (m) => [...m.entries()].map(([day, v]) => ({ day, games: v.games, wins: v.wins, winRate: pct(v.wins, v.games) })).sort((a, b) => a.day.localeCompare(b.day))),
  };
}
let sourceKind = 'none';
export function writeAggregate(agg, file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(agg));
  return file;
}

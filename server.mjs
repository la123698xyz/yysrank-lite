import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openSource, loadDicts } from './lib/source.mjs';
import * as MINE from './lib/mine.mjs';
import { analyzeLineup } from './lib/lineup-deep.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('.', import.meta.url)));
const PUBLIC_DIR = path.join(ROOT, 'public');
const AGG_FILE = process.env.AGG_FILE || path.join(ROOT, 'data', 'agg.json');
const MY_FILE = process.env.MY_FILE || path.join(ROOT, 'data', 'my-battles.json');
const PORT = Number(process.env.PORT || 7311);
const HOST = process.env.HOST || '127.0.0.1';

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon' };

let cache = { mtime: 0, agg: null };

/** 名字 → 式神 id；含 shishen-alias 里的补丁（如 612 笼梦祸津神） */
let nameIdCache = null;
function nameToId() {
  if (nameIdCache) return nameIdCache;
  const dict = loadDicts();
  const m = new Map();
  for (const [id, s] of dict.shishen) m.set(s.name, Number(id));
  for (const [id, name] of dict.alias) if (!m.has(name)) m.set(name, Number(id));
  nameIdCache = m;
  return m;
}

/** 只读打开斗技助手的库，供「看真实对局」用；采集进行中也能读（WAL） */
let srcHandle = null;
function sourceDb() {
  if (srcHandle) return srcHandle;
  srcHandle = openSource();
  return srcHandle;
}
function loadAgg() {
  if (!fs.existsSync(AGG_FILE)) throw new Error('还没有聚合数据，先跑 node scripts/build-agg.mjs');
  const st = fs.statSync(AGG_FILE);
  if (cache.agg && cache.mtime === st.mtimeMs) return cache.agg;
  cache = { mtime: st.mtimeMs, agg: JSON.parse(fs.readFileSync(AGG_FILE, 'utf8')) };
  return cache.agg;
}

function json(res, code, body) {
  const buf = Buffer.from(JSON.stringify(body));
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'content-length': buf.length, 'cache-control': 'no-store' });
  res.end(buf);
}

const pct = (w, g) => (g ? Math.round((w / g) * 1000) / 10 : 0);

/** 选口径：mode=band 取该分数段切片，mode=all 用全局 */
const byGames = (a, b) => b.games - a.games || b.winRate - a.winRate;

function slice(agg, mode, band) {
  const useBand = mode !== 'all' && band;
  return {
    shishen: (useBand ? (agg.shishenByBand[band] || []) : agg.shishen).slice().sort(byGames),
    teams: (useBand ? (agg.teamsByBand[band] || []) : agg.teams).slice().sort(byGames),
    souls: (useBand ? (agg.soulsByBand[band] || []) : agg.souls).slice().sort(byGames),
  };
}

function teamRows(list, n, { minGames = 1, sort = 'games' } = {}) {
  const rows = [];
  for (const r of list) {
    const team = r.key.split('|').slice(0, n);
    if (team.length < n) continue;
    if (r.games < minGames) continue;
    rows.push({ team, key: team.join('|'), games: r.games, wins: r.wins, winRate: r.winRate });
  }
  if (n < 5) {
    // 前 N 手需要合并相同前缀
    const merged = new Map();
    for (const r of rows) {
      const k = r.key;
      if (!merged.has(k)) merged.set(k, { team: r.team, key: k, games: 0, wins: 0 });
      const m = merged.get(k); m.games += r.games; m.wins += r.wins;
    }
    const out = [...merged.values()].map((x) => ({ ...x, winRate: pct(x.wins, x.games) }));
    return out.sort(sort === 'winRate' ? (a, b) => b.winRate - a.winRate || b.games - a.games : (a, b) => b.games - a.games || b.winRate - a.winRate);
  }
  return rows.sort(sort === 'winRate' ? (a, b) => b.winRate - a.winRate || b.games - a.games : (a, b) => b.games - a.games || b.winRate - a.winRate);
}

function handleApi(req, res, url) {
  const agg = loadAgg();
  const p = url.pathname;
  const mode = url.searchParams.get('mode') === 'all' ? 'all' : 'band';
  const band = url.searchParams.get('band') || 's30_60';
  const n = Math.max(1, Math.min(5, Number(url.searchParams.get('n') || 5)));
  const minGames = Math.max(1, Number(url.searchParams.get('minGames') || 1));
  const q = (url.searchParams.get('q') || '').trim();

  if (p === '/api/meta') {
    return json(res, 200, { bands: agg.bands, dicts: agg.dicts, builtAt: agg.builtAt, source: { battles: agg.source.battles, rawRows: agg.source.rawRows, days: agg.source.days } });
  }

  if (p === '/api/overview') {
    const s = slice(agg, mode, band);
    const total = agg.source.battles;
    const wins = agg.daily.reduce((a, d) => a + d.wins, 0);
    const byBand = agg.bands.map((b) => {
      const x = agg.bandBattles[b.key] || { games: 0, wins: 0, winRate: 0 };
      return { key: b.key, label: b.label, games: x.games, wins: x.wins, winRate: x.winRate, share: pct(x.games, total) };
    });
    return json(res, 200, {
      mode, band, games: total, wins, winRate: pct(wins, total),
      byBand, daily: agg.daily,
      topShishen: s.shishen.slice(0, 10),
      builtAt: agg.builtAt, days: agg.source.days, rawRows: agg.source.rawRows,
    });
  }

  if (p === '/api/shishen') {
    const s = slice(agg, mode, band);
    let rows = s.shishen;
    if (q) rows = rows.filter((r) => r.key.includes(q));
    return json(res, 200, { mode, band, total: rows.length, rows: rows.slice(0, 300) });
  }

  if (p === '/api/shishen-detail') {
    const name = url.searchParams.get('name');
    if (!name) return json(res, 400, { error: '缺少 name' });
    const daily = agg.shishenDaily[name] || [];
    const rows = agg.shishen.filter((r) => r.key === name)[0] || null;
    const icons = (agg.dicts.shishen.find((x) => x.name === name) || {});
    return json(res, 200, { name, rows, daily, meta: icons });
  }

  if (p === '/api/teams') {
    const s = slice(agg, mode, band);
    return json(res, 200, { mode, band, n, rows: teamRows(s.teams, n, { minGames }).slice(0, 200) });
  }

  if (p === '/api/counter') {
    const s = slice(agg, mode, band);
    const pool = teamRows(s.teams, n, { minGames });
    const keep = new Map(pool.map((r) => [r.key, r]));
    const out = [];
    for (const pr of agg.pairs) {
      const [myKey, enKey] = pr.key.split('::');
      const my = myKey.split('|').slice(0, n).join('|');
      const en = enKey.split('|').slice(0, n).join('|');
      if (!keep.has(my)) continue;
      if (pr.games < minGames) continue;
      out.push({ my: my.split('|'), enemy: en.split('|'), games: pr.games, wins: pr.wins, winRate: pr.winRate });
    }
    return json(res, 200, { mode, band, n, rows: out.sort((a, b) => b.games - a.games).slice(0, 200) });
  }

  if (p === '/api/matchup') {
    const name = url.searchParams.get('name');
    if (!name) return json(res, 400, { error: '缺少 name' });
    const s = slice(agg, mode, band);
    const withMe = new Map();
    const againstMe = new Map();
    for (const pr of agg.pairs) {
      const [myKey, enKey] = pr.key.split('::');
      const my = myKey.split('|');
      const en = enKey.split('|');
      if (my.includes(name)) {
        for (const e of en) {
          if (e === name) continue;
          if (!withMe.has(e)) withMe.set(e, { games: 0, wins: 0 });
          const r = withMe.get(e); r.games += pr.games; r.wins += pr.wins;
        }
      }
      if (en.includes(name)) {
        for (const m of my) {
          if (m === name) continue;
          if (!againstMe.has(m)) againstMe.set(m, { games: 0, wins: 0 });
          const r = againstMe.get(m); r.games += pr.games; r.wins += pr.wins;
        }
      }
    }
    const fmt = (m) => [...m.entries()].map(([k, v]) => ({ name: k, games: v.games, wins: v.wins, winRate: pct(v.wins, v.games) }))
      .sort((a, b) => b.games - a.games).slice(0, 60);
    return json(res, 200, { mode, band, name, asMine: fmt(withMe), asEnemy: fmt(againstMe) });
  }

  if (p === '/api/souls') {
    const s = slice(agg, mode, band);
    const want = (url.searchParams.get('shishen') || '').trim();
    let rows = s.souls.map((r) => { const [sname, soul] = r.key.split('\u0000'); return { shishen: sname, soul, games: r.games, wins: r.wins, winRate: r.winRate }; });
    if (want) rows = rows.filter((r) => r.shishen === want);
    rows.sort((a, b) => b.games - a.games);
    return json(res, 200, { mode, band, rows: rows.slice(0, 200) });
  }

  /**
   * /api/vs?my=思金神,笼梦祸津神,石长姬,阎魔,龙珏
   * 自选我方 5 人，返回：
   *   summary  这套阵容整体战绩
   *   opponents 对面出现过哪些阵容（按场次）
   *   matchups 对面每个「单式神」遇上我方的胜率
   *   recent   具体对局流水（对手昵称/分数/结果/时长）
   */
  if (p === '/api/vs') {
    const myRaw = (url.searchParams.get('my') || '').split(',').map((x) => x.trim()).filter(Boolean);
    if (myRaw.length !== 5) return json(res, 400, { error: '需要恰好 5 个式神，当前 ' + myRaw.length + ' 个' });
    const n2id = nameToId();
    const missing = myRaw.filter((name) => !n2id.has(name));
    if (missing.length) return json(res, 400, { error: '不认识的式神：' + missing.join(', ') });
    const myIds = myRaw.map((name) => n2id.get(name));
    const mySet = myIds.slice().sort((a, b) => a - b);

    const db = sourceDb();
    const dict = loadDicts();

    // 分段过滤（按我方分数）
    const bandDef = mode === 'band' ? agg.bands.find((b) => b.key === band) : null;

    // 同一场对局在库里有两行，这里只取「我方视野」那一行即可（避免重复），
    // 用 btime+阵容无序对 去重。
    const stmt = db.prepare('SELECT day, score, ms_ids, os_ids, win, btime, opp_name, opp_score, dur FROM lineups WHERE btime IS NOT NULL ORDER BY btime DESC');
    const seen = new Set();
    const opposed = new Map();   // 对面阵容 key -> {games,wins}
    const singles = new Map();   // 对面的单个式神 -> {games,wins}
    const rows = [];
    let games = 0, wins = 0;
    for (const r of stmt.iterate()) {
      const myRow = String(r.ms_ids || '').split(',').map(Number).filter(Boolean);
      const enRow = String(r.os_ids || '').split(',').map(Number).filter(Boolean);
      if (myRow.length !== 5 || enRow.length !== 5) continue;
      const a = String(r.ms_ids), b = String(r.os_ids);
      const bk = r.btime + '|' + (a < b ? a + '::' + b : b + '::' + a);
      if (seen.has(bk)) continue;
      seen.add(bk);
      // 我方阵容匹配（顺序无关，因为翻卡顺序不一定稳定）
      if (myRow.slice().sort((x, y) => x - y).join(',') !== mySet.join(',')) continue;
      if (bandDef && !(r.score >= bandDef.min && r.score < bandDef.max)) continue;
      games++; if (r.win) wins++;
      const oppKey = enRow.map((id) => (dict.shishen.get(id) || {}).name || dict.alias.get(id) || ('#' + id)).join('|');
      let o = opposed.get(oppKey); if (!o) { o = { games: 0, wins: 0 }; opposed.set(oppKey, o); }
      o.games++; if (r.win) o.wins++;
      for (const id of new Set(enRow)) {
        let x = singles.get(id); if (!x) { x = { games: 0, wins: 0 }; singles.set(id, x); }
        x.games++; if (r.win) x.wins++;
      }
      if (rows.length < 200) {
        rows.push({
          day: r.day, score: r.score, win: !!r.win,
          oppTeam: enRow.map((id) => (dict.shishen.get(id) || {}).name || dict.alias.get(id) || ('#' + id)),
          oppName: r.opp_name || '', oppScore: r.opp_score, dur: r.dur,
        });
      }
    }
    const nm = (id) => (dict.shishen.get(id) || {}).name || dict.alias.get(id) || ('#' + id);
    return json(res, 200, {
      mode, band, my: myRaw,
      summary: { games, wins, winRate: pct(wins, games) },
      opponents: [...opposed.entries()].map(([k, v]) => ({ team: k.split('|'), games: v.games, wins: v.wins, winRate: pct(v.wins, v.games) }))
        .sort((a, b) => b.games - a.games).slice(0, 200),
      matchups: [...singles.entries()].map(([id, v]) => ({ name: nm(id), games: v.games, wins: v.wins, winRate: pct(v.wins, v.games) }))
        .sort((a, b) => b.games - a.games).slice(0, 60),
      recent: rows,
    });
  }

  /* ================= 我的战报 ================= */
  if (p === '/api/my') {
    const raw = MINE.loadMyBattles(MY_FILE);
    if (!raw) return json(res, 200, { ok: false, error: '还没有个人战报，先跑 node scripts/grab-my.mjs' });
    const sum = MINE.summarize(raw);
    const view = url.searchParams.get('view') || 'overview';
    const dict = loadDicts();
    const nm = (id) => (dict.shishen.get(Number(id)) || {}).name || dict.alias.get(Number(id)) || ('#' + id);
    const yy = (id) => dict.yys.get(Number(id)) || ('#' + id);
    const base = { ok: true, games: sum.games, wins: sum.wins, losses: sum.losses, winRate: sum.winRate, firstDate: sum.firstDate, lastDate: sum.lastDate, head: sum.head, grabbedAt: sum.grabbedAt };

    if (view === 'overview') {
      return json(res, 200, {
        ...base,
        daily: MINE.daily(sum.all),
        myTeams: MINE.myTeams(sum.all).slice(0, 10).map((x) => ({ team: x.team, teamNames: x.team.map(nm), games: x.games, wins: x.wins, winRate: x.winRate })),
        topEnemy: MINE.vsShishen(sum.all).slice(0, 10).map((x) => ({ name: nm(x.id), games: x.games, winRate: x.winRate })),
      });
    }
    if (view === 'teams') {
      return json(res, 200, { ...base, rows: MINE.myTeams(sum.all).map((x) => ({ team: x.team, teamNames: x.team.map(nm), games: x.games, wins: x.wins, winRate: x.winRate })) });
    }
    if (view === 'shishen') {
      return json(res, 200, {
        ...base,
        mine: MINE.withShishen(sum.all).map((x) => ({ name: nm(x.id), games: x.games, wins: x.wins, winRate: x.winRate })),
        enemy: MINE.vsShishen(sum.all).map((x) => ({ name: nm(x.id), games: x.games, wins: x.wins, winRate: x.winRate })),
      });
    }
    if (view === 'ban') {
      const b = MINE.banStats(sum.all);
      return json(res, 200, {
        ...base,
        self: b.self.map((x) => ({ name: nm(x.id), count: x.count, rate: x.rate })),
        enemy: b.enemy.map((x) => ({ name: nm(x.id), count: x.count, rate: x.rate })),
      });
    }
    if (view === 'list') {
      const rows = sum.all.slice().sort((a, b) => String(b.time).localeCompare(String(a.time)));
      return json(res, 200, {
        ...base,
        rows: rows.map((r) => ({
          time: r.time, win: r.win, score: r.score, oppScore: r.oppScore, dur: r.dur, round: r.round,
          myYys: yy(r.myYys), enemyYys: yy(r.enemyYys),
          myTeam: r.myTeam5.map(nm), enemyTeam: r.enemyTeam5.map(nm),
          banSelf: r.banSelf ? nm(r.banSelf) : '', banEnemy: r.banEnemy ? nm(r.banEnemy) : '',
          oppName: r.oppName || '', oppServer: r.oppServer || '',
        })),
      });
    }
    return json(res, 400, { error: '未知 view: ' + view });
  }

  /* 深度阵容分析：以一套阵容为条件，扫全服所有对局 */
  if (p === '/api/lineup-deep') {
    const my = (url.searchParams.get('my') || '').split(',').map((x) => x.trim()).filter(Boolean);
    if (my.length !== 5) return json(res, 400, { error: '需要恰好 5 个式神，当前 ' + my.length + ' 个' });
    if (new Set(my).size !== 5) return json(res, 400, { error: '5 个式神不能重复' });
    const useBand = url.searchParams.get('mode') !== 'all' ? (url.searchParams.get('band') || 's30_60') : null;
    try {
      const r = analyzeLineup(my, { bandKey: useBand, bands: loadAgg().bands });
      return json(res, 200, { ok: true, ...r });
    } catch (e) {
      return json(res, 400, { error: String(e && e.message ? e.message : e) });
    }
  }

  return json(res, 404, { error: '未知接口 ' + p });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', 'http://' + (req.headers.host || 'localhost'));
  try {
    if (url.pathname.startsWith('/api/')) return handleApi(req, res, url);
    let rel = url.pathname === '/' ? '/index.html' : url.pathname;
    rel = decodeURIComponent(rel);
    const target = path.join(PUBLIC_DIR, rel);
    if (!target.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end('forbidden'); }
    if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
      if (!path.extname(rel)) return serveFile(res, path.join(PUBLIC_DIR, 'index.html'));
      res.writeHead(404); return res.end('not found');
    }
    return serveFile(res, target);
  } catch (e) {
    json(res, 500, { error: String(e && e.message ? e.message : e) });
  }
});

function serveFile(res, file) {
  const ext = path.extname(file).toLowerCase();
  const buf = fs.readFileSync(file);
  res.writeHead(200, { 'content-type': MIME[ext] || 'application/octet-stream', 'content-length': buf.length, 'cache-control': 'no-store' });
  res.end(buf);
}

server.listen(PORT, HOST, () => {
  const agg = loadAgg();
  console.log('阳间斗技(lite) · 数据来自斗技助手 →  http://' + HOST + ':' + PORT);
  console.log('  ' + agg.source.battles + ' 场（去重后）· ' + agg.shishen.length + ' 式神 · ' + agg.source.days[0] + ' ~ ' + agg.source.days[agg.source.days.length - 1]);
});
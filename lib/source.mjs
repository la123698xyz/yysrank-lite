import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

/** 斗技助手数据目录（环境变量 DOUJI_DATA 或默认 G:\yys） */
export const DOUJI_DIR = process.env.DOUJI_DATA || 'G:\\yys';
const DB = path.join(DOUJI_DIR, 'db.sqlite');
const META = path.join(DOUJI_DIR, 'meta.json');
const PATCH = path.join(DOUJI_DIR, 'meta_patch.json');
const HERE = path.dirname(new URL(import.meta.url).pathname.replace(/^\//, ''));
const YUHUN_CANDIDATES = [
  path.join(DOUJI_DIR, 'yuhun.json'),
  path.join(HERE, '..', 'data', 'yuhun.json'),
];
const YUHUN = YUHUN_CANDIDATES.find((p) => fs.existsSync(p)) || YUHUN_CANDIDATES[0];

export function available() {
  return fs.existsSync(DB) && fs.existsSync(META);
}

/** 仓库里发布的数据文件（不依赖本地斗技助手库） */
export const COMPACT_FILE = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\//, '')), '..', 'data', 'battles-compact.json');
export function hasCompact() { return fs.existsSync(COMPACT_FILE); }

/** 读仓库自带数据：返回与 readBattles 相同结构的数组 */
export function readCompact() {
  const j = JSON.parse(fs.readFileSync(COMPACT_FILE, 'utf8'));
  return j;
}

/** 打开只读连接，绝不写它的库 */
export function openSource() {
  const db = new DatabaseSync(DB, { readOnly: true });
  return db;
}

const HERE_DIR = path.dirname(new URL(import.meta.url).pathname.replace(/^\//, ''));
const REPO_DICTS = path.join(HERE_DIR, '..', 'data', 'dicts.json');

export function loadDicts() {
  // 离线模式：仓库自带 dicts.json（由 scripts/export-dicts.mjs 生成）
  if (!fs.existsSync(META) && fs.existsSync(REPO_DICTS)) {
    const j = JSON.parse(fs.readFileSync(REPO_DICTS, 'utf8'));
    const shishen = new Map(j.shishen.map((x) => [Number(x.id), x]));
    const yys = new Map(j.yys.map((x) => [Number(x.id), x.name]));
    const servers = new Map(j.servers.map((x) => [String(x.id), x]));
    const souls = new Map(j.souls.map((x) => [Number(x.id), x.name]));
    const alias = new Map((j.alias || []).map((x) => [Number(x.id), x.name]));
    return { shishen, yys, servers, souls, alias };
  }
  const meta = JSON.parse(fs.readFileSync(META, 'utf8'));
  const patch = fs.existsSync(PATCH) ? JSON.parse(fs.readFileSync(PATCH, 'utf8')) : {};
  const shishen = new Map();
  for (const s of meta.shishen) shishen.set(Number(s.id), s);
  for (const s of patch.shishen || []) if (!shishen.has(Number(s.id))) shishen.set(Number(s.id), s);
  const yys = new Map(meta.yys.map((y) => [Number(y.id), y.name]));
  const servers = new Map(meta.servers.map((s) => [String(s.id), s]));
  const souls = new Map();
  if (fs.existsSync(YUHUN)) {
    for (const [k, v] of Object.entries(JSON.parse(fs.readFileSync(YUHUN, 'utf8')))) souls.set(Number(k), v.n || v.s || String(k));
  }
  const alias = new Map();
  const aliasFile = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\//, '')), '..', 'data', 'shishen-alias.json');
  if (fs.existsSync(aliasFile)) {
    for (const [k, v] of Object.entries(JSON.parse(fs.readFileSync(aliasFile, 'utf8')))) alias.set(Number(k), v);
  }
  return { shishen, yys, servers, souls, alias };
}

/**
 * "597,607,341" -> ["不知火","茨木童子",...]
 * 字典落后的式神（例如新上线但 meta.json 尚未收录的）会退化成 #id，
 * 可在 data/alias.json 里手工补名。
 */
export function idsToNames(ids, dict) {
  if (!ids) return [];
  return String(ids).split(',').map((x) => Number(x)).filter(Boolean)
    .map((id) => (dict.shishen.get(id) || {}).name || dict.alias.get(id) || ('#' + id));
}

/** "597:300012,607:300019" -> ["不知火:轮入道", ...] */
export function soulsToNames(text, dict) {
  if (!text) return {};
  const out = {};
  for (const part of String(text).split(',')) {
    const [id, soul] = part.split(':');
    if (!id) continue;
    out[(dict.shishen.get(Number(id)) || {}).name || ('#' + id)] = dict.souls.get(Number(soul)) || (Number(soul) === 0 ? '散' : ('#' + soul));
  }
  return out;
}

/**
 * 把一批对局读成统一结构。一场 = 我方 5 人 vs 对方 5 人。
 * lineups 每行就是「一个玩家的某一局」，win=1 表示我方(role)赢。
 */
export function readBattles(db, dict, { limit = 0, since = null, until = null } = {}) {
  const where = [];
  const args = [];
  if (since) { where.push('day >= ?'); args.push(since); }
  if (until) { where.push('day <= ?'); args.push(until); }
  const sql = 'SELECT id, day, server, role_name, score, yys_id, ms_ids, os_ids, ms_souls, os_souls, win, btime, opp_name, opp_score, opp_yys, dur FROM lineups'
    + (where.length ? ' WHERE ' + where.join(' AND ') : '')
    + ' ORDER BY btime, id' + (limit ? ' LIMIT ' + Number(limit) : '');
  const rows = db.prepare(sql).all(...args);
  return rows.map((r) => ({
    id: r.id,
    date: r.day,
    server: (dict.servers.get(String(r.server)) || {}).name || String(r.server || ''),
    roleName: r.role_name || '',
    score: r.score,
    yys: dict.yys.get(Number(r.yys_id)) || '',
    myTeam: idsToNames(r.ms_ids, dict),
    enemyTeam: idsToNames(r.os_ids, dict),
    mySouls: soulsToNames(r.ms_souls, dict),
    enemySouls: soulsToNames(r.os_souls, dict),
    win: !!r.win,
    btime: r.btime,
    oppName: r.opp_name || '',
    oppScore: r.opp_score,
    oppYys: dict.yys.get(Number(r.opp_yys)) || '',
    dur: r.dur,
  }));
}

/** 汇总 60 天库里有什么 */
export function summarize(db, dict) {
  const total = db.prepare('SELECT count(*) AS c FROM lineups').get().c;
  const games = db.prepare('SELECT 0 AS c FROM lineups WHERE 0').get?.() ?? null;
  const days = db.prepare('SELECT day, count(*) AS n FROM lineups GROUP BY day ORDER BY day').all();
  const roleNames = db.prepare("SELECT count(DISTINCT role_name) AS c FROM lineups WHERE role_name <> ''").get().c;
  const servers = db.prepare('SELECT count(DISTINCT server) AS c FROM lineups').get().c;
  const t = db.prepare('SELECT min(btime) AS a, max(btime) AS b FROM lineups').get();
  return { total, days, roleNames, servers, tMin: t.a, tMax: t.b };
}
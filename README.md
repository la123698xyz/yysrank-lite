# 阴阳师斗技数据看板（yysrank-lite）

复刻 [阳间斗技](https://yysrank.win/) 的核心查询界面，**自带 51.7 万场真实对局数据**，clone 下来即可跑，不需要安装任何采集工具。

## 数据

`data/battles-compact.json` —— **516,661 场**去重后的完整对局，2026-10-23 ~ 2026-11-30。

采集方式：通过「斗技助手」在大神 App 里读取**自己账号可见**的斗技排行榜（46 区服 × 前 100 名）及其公开战报。
只读、不伪造请求、不绕过鉴权，每天限量采集。

覆盖 2026-10-23 ~ 2026-11-30，共 20 个有数据的日子。

每场记录格式（紧凑数组，见文件内 `meta.format`）：

```
[day, score, win, btime, dur, yysId, myIds[5], enemyIds[5], mySouls, enemySouls]
```

- `myIds` / `enemyIds`：5 个式神 id（对应 `data/dicts.json`）
- `mySouls` / `enemySouls`：`"597:300012,607:300019"` 形式的「式神id:御魂id」
- `win`：1 = 我方胜利

字典（式神 282 / 御魂 64 / 阴阳师 6 / 区服 143）在 `data/dicts.json`。

## 快速开始

```bash
node scripts/build-agg.mjs   # 从 battles-compact.json 建聚合，约 7 秒
node server.mjs              # → http://127.0.0.1:7311
```

Node ≥ 22（用内置 `node:sqlite`），**零 npm 依赖**。

| 环境变量 | 默认 | 说明 |
|---|---|---|
| `PORT` / `HOST` | `7311` / `127.0.0.1` | 改 `0.0.0.0` 可局域网访问 |
| `AGG_FILE` | `data/agg.json` | 聚合产物路径 |
| `DOUJI_DATA` | `G:\yys` | 若存在本地斗技助手库则优先用它 |

## 页面

| 页面 | 内容 |
|---|---|
| 首页 | 对局总数、各分数段分布、每日数据量、出场 Top 10 |
| 式神榜 / 详情 | 我方与敌方分别的出场/胜率、每日趋势、常用御魂 |
| 阵容榜 | 前 1–5 手阵容的场次与胜率 |
| 阵容对抗 | 自选 5 人，查对面用了什么 |
| 阵容深挖 | 以一套阵容为条件扫全库，交叉输出对手/御魂/胜负 |
| 克制关系 | 单式神双向对位胜率 |
| 御魂胜率 | 「式神 + 套装」组合战绩 |
| 我的战报 | 个人战报（需自行抓取，见下） |

口径可切：按分数段（名仕以下 / 0-30星 / 30-60星 / 60-100星 / 100星+）或全部合并。

## 【重要】两个必须记住的统计陷阱

改代码前务必读这两条，否则算出来的数字全是错的。

### 1. 镜像对局必须去重

采集库里**同一场对局存两行**（我方视角 + 对方视角，阵容互换、胜负相反）。

不去重 → 场次翻倍，且**所有胜率恒为 50%**（一胜一负完全抵消）。

去重键：`btime + 双方阵容无序对`。实测 462,121 行 → 322,023 场。

### 2. 式神/阵容必须分侧统计

同一个式神在一场里可能出现在我方或敌方。若两侧合并进同一条记录，
每场对该式神同时记一胜一负 → **胜率同样是 50%**。

正确做法：`myGames/myWins` 与 `enemyGames/enemyWins` 分开存。
阵容榜则两侧都记（总 games 恰好 = 对局数 × 2，可作校验）。

### 自检

```bash
node scripts/verify.mjs
```

7 项校验，含「阵容 games = 对局×2」「式神出场 = 对局×10」等精确断言。

## 已知局限

- **数据偏高端局**：来自排行榜前 100 名，平均分明显高于全服。绝对胜率不可直接对照官方。
- **只有套装，没有面板**：御魂只到「套装」级别，没有主属性/副属性/速度数值，因此给不出速度线要求。
- **没有技能释放信息**：无法分析操作层面的问题（例如「该拉谁」）。
- **无 Ban 位数据**：榜单接口不返回 ban 字段；只有个人战报里有。
- **样本衰减**：只保留 60 天，且每天限量采集 10 次。

## 目录

```
.
├─ server.mjs              HTTP + JSON API + 静态文件
├─ lib/
│  ├─ source.mjs           数据源（本地库 / 仓库 compact 文件）+ 字典
│  ├─ aggregate.mjs        全表扫描建聚合（含去重与分侧）
│  ├─ lineup-deep.mjs      阵容深挖
│  ├─ mine.mjs             个人战报统计
│  └─ cdp.mjs              CDP 客户端（个人战报抓取用）
├─ public/                 前端（原生 JS，无构建）
├─ data/
│  ├─ battles-compact.json 516,661 场对局（79MB）
│  ├─ dicts.json           式神/御魂/阴阳师/区服字典
│  └─ shishen-alias.json   字典落后的新式神手工补名
└─ scripts/
   ├─ build-agg.mjs        建聚合
   ├─ verify.mjs           数据校验
   ├─ export-compact.mjs   从本地库导出紧凑数据
   ├─ export-dicts.mjs    导出字典
   └─ grab-my.mjs          抓个人战报（需手机 + CDP）
```

## API

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/meta` | 分数段 + 全部字典 |
| GET | `/api/overview?mode=band\|all&band=s30_60` | 首页概览 |
| GET | `/api/shishen?mode&band&q=` | 式神榜 |
| GET | `/api/shishen-detail?name=` | 单式神详情 |
| GET | `/api/teams?mode&band&n=5&minGames=50` | 阵容榜 |
| GET | `/api/vs?mode&band&my=a,b,c,d,e` | 自选阵容查对面 |
| GET | `/api/lineup-deep?mode&band&my=a,b,c,d,e` | 阵容深挖 |
| GET | `/api/counter?mode&band&n=5&minGames=50` | 阵容对抗 |
| GET | `/api/matchup?mode&band&name=` | 克制关系 |
| GET | `/api/souls?mode&band&shishen=` | 御魂胜率 |
| GET | `/api/my?view=overview\|teams\|shishen\|ban\|list` | 个人战报 |

## 个人战报

`data/my-battles.json` —— **104 场**本人对局（2026-10-23 ~ 11-24），61.5% 胜率。

**已脱敏**：删除了本人与全部对手的昵称、区服、role_id，只保留对局内容
（双方阵容、双方 Ban、分数、时长、回合、双方御魂）。

格式：

```
{t: unix秒, day, score, star, win, dur, round, yys, team[5], opp[5],
 ban, oppBan, oppScore, oppYys, mySouls, oppSouls}
```

### 重新抓取（需要自己的账号）

1. 手机开无线调试或插 USB，`adb connect` / 确认 `adb devices`
2. 大神 App 打开「我的 → 斗技战报」，**手动停在列表页**
3. 调用斗技助手的接口：

```bash
curl -X POST -H "content-type: application/json" \
     -d '{"role_id":"","days":0,"auto":false}' \
     http://127.0.0.1:8765/api/mb/grab
```

然后 `node scripts/export-my.mjs` 导出脱敏版。

> 注意：`auto:false` 很关键。改成 `auto:true` 会让工具自动导航，
> 而它的自动导航在真机场景会把 adb 转发指向空的 `chrome_devtools_remote`，导致 timed out。

⚠️ 若改用 CDP 自己解析（`scripts/grab-my.mjs`），注意：
`battle_result === "1"` 才是「我赢了」，已与页面「勝/敗」图标逐条校验。
**不要写成 `br === camp`，那是错的。**

## 声明

本项目只做**统计与可视化**，数据来自采集者本人账号可见的公开内容。
不含任何官方客户端代码，不复刻官方产品功能（斗技助手/御魂计算器/AI 推荐等）。
数据仅供参考，不保证准确性与时效性。
'use strict';

/**
 * 墨阁 · 私人书库
 * 零依赖 Node.js 服务：扫描本地书籍目录，提供 REST API 与文件读取。
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const DATA_DIR = path.join(ROOT, 'data');
const META_FILE = path.join(DATA_DIR, 'library.json');
const PORT = Number(process.env.PORT || 8787);
const ACCESS_PASSWORD = process.env.BOOK_PASSWORD || '';
const SESSION_COOKIE = 'moge_session';
const SESSION_TTL = 30 * 24 * 60 * 60 * 1000;
const sessions = new Map();
const loginAttempts = new Map();

/* ------------------------------------------------------------------ */
/* 书库种子：把目录里的文件组织成一本本可管理的书                       */
/* ------------------------------------------------------------------ */

const SEEDS = [
  {
    id: 'sanguo', title: '三国演义', author: '罗贯中', category: '古典名著',
    folder: '三国演义', keyword: null,
    description: '以东汉末年至西晋初年为背景，写魏、蜀、吴三国争雄的章回体历史演义，塑造了诸葛亮、曹操、关羽等经典形象。',
    tags: ['四大名著', '章回体', '历史演义'],
  },
  {
    id: 'shuihu', title: '水浒传', author: '施耐庵', category: '古典名著',
    folder: '水浒传', keyword: null,
    description: '北宋末年一百零八位好汉聚义梁山泊的故事，写尽官逼民反、快意恩仇与江湖义气。',
    tags: ['四大名著', '章回体', '英雄传奇'],
  },
  {
    id: 'honglou', title: '红楼梦', author: '曹雪芹 / 高鹗', category: '古典名著',
    folder: '红楼梦', keyword: null,
    description: '以贾府由盛而衰为背景，写宝黛爱情与世家百态，被誉为中国古典小说的巅峰之作。',
    tags: ['四大名著', '世情小说', '悲剧'],
  },
  {
    id: 'xiyou', title: '西游记', author: '吴承恩', category: '古典名著',
    folder: '西游记', keyword: null,
    description: '唐僧师徒西天取经、历经九九八十一难的神魔小说，想象奇崛，亦庄亦谐，寓意深远。',
    tags: ['四大名著', '神魔小说', '章回体'],
  },
  {
    id: 'jinpingmei', title: '金瓶梅', author: '兰陵笑笑生', category: '古典名著',
    folder: '金瓶梅', keyword: null,
    description: '借《水浒传》中西门庆一家的兴衰，写明代市井社会的欲望与人心，世情小说的开山之作。',
    tags: ['世情小说', '崇祯本', '明代'],
  },
  {
    id: 'asoiaf', title: '冰与火之歌', author: '乔治·R·R·马丁', category: '奇幻史诗',
    folder: '冰与火之歌', keyword: null,
    description: '维斯特洛大陆七国争雄的史诗奇幻，多线叙事与残酷权谋交织，十五册全本。',
    tags: ['史诗奇幻', '多线叙事', '权谋'],
  },
  {
    id: 'daomu', title: '盗墓笔记', author: '南派三叔', category: '悬疑冒险',
    folder: '盗墓笔记', keyword: null,
    description: '吴邪与张起灵等人的盗墓冒险，从七星鲁王宫到长白山云顶天宫，层层揭开古墓与古老家族的谜团。',
    tags: ['悬疑', '冒险', '盗墓'],
  },
  {
    id: 'zizhi', title: '资治通鉴（柏杨白话版）', author: '司马光 撰 / 柏杨 译', category: '史学典籍',
    folder: '资治通鉴全译本柏杨版', keyword: null,
    description: '编年体通史巨著，上起战国、下迄五代，柏杨白话全译并附“柏杨曰”评论。',
    tags: ['编年体', '通史', '柏杨'],
  },
  {
    id: 'yanjianfeishi', title: '眼见非实', author: '唐纳德·霍夫曼', category: '思想科普',
    folder: '眼见非实 - 唐纳德·霍夫曼', keyword: null,
    cover: '眼见非实 - 唐纳德·霍夫曼/眼见非实 - 唐纳德·霍夫曼.jpeg',
    description: '从认知科学与进化论出发追问：我们看见的，是真实的世界，还是大脑为我们建构的界面？',
    tags: ['认知科学', '知觉', '哲学'],
  },
  {
    id: 'ershisi', title: '二十四史（文白对照）', author: '《二十四史》编委会', category: '史学典籍',
    folder: '其它', keyword: '二十四史',
    description: '从《史记》到《明史》的二十四部正史文白对照全本，全十二册。',
    tags: ['正史', '文白对照', '典藏'],
  },
  {
    id: 'xiaodao', title: '小岛经济学', author: '彼得·希夫 / 安德鲁·希夫', category: '经济理财',
    folder: '其它', keyword: '小岛经济学',
    description: '用一个岛国的寓言讲清经济增长、货币、储蓄与通胀的底层逻辑，鱼、美元与经济的故事。',
    tags: ['经济学', '寓言', '通识'],
  },
  {
    id: 'xiaogou', title: '小狗钱钱', author: '博多·舍费尔', category: '经济理财',
    folder: '其它', keyword: '小狗钱钱',
    description: '以童话故事教孩子认识金钱、储蓄与投资，是写给孩子的财商启蒙，也适合大人补课。',
    tags: ['财商', '亲子', '理财入门'],
  },
  {
    id: 'jinbaduo', title: '津巴多普通心理学（第 8 版）', author: '菲利普·津巴多 等', category: '心理成长',
    folder: '其它', keyword: '津巴多',
    description: '心理学入门经典教材，覆盖感知、学习、记忆、人格、社会心理等核心领域，兼顾理论与应用。',
    tags: ['心理学', '教材', '第8版'],
  },
  {
    id: 'qiongchali', title: '穷查理宝典', author: '查理·芒格', category: '商业智慧',
    folder: '其它', keyword: '穷查理',
    description: '芒格历年演讲与箴言结集，讲多元思维模型、逆向思考与理性决策。',
    tags: ['芒格', '思维模型', '投资'],
  },
  {
    id: 'zhexue', title: '哲学入门', author: '墨阁编选', category: '哲学',
    folder: '哲学入门', keyword: null, materialOnly: true,
    description: '一条从零开始读哲学的路线：八本正编、一份书单、一张十二周路线图。按「它对你做什么」编排，附避坑提示与自检清单。',
    tags: ['哲学', '入门书单', '阅读路线'],
  },
  {
    id: 'kk2049', title: '2049：未来10000天的可能', author: '凯文·凯利', category: '思想科普',
    file: '未来10000天的可能.pdf', coverTitle: '未来10000天',
    description: '凯文·凯利对未来一万天的推演：从技术演进、社会结构到个人选择，讨论正在形成的可能性。',
    tags: ['未来学', '凯文·凯利', '趋势'],
  },
  {
    id: 'homer', title: '荷马史诗：伊利亚特·奥德赛', author: '荷马', category: '古典名著',
    file: '荷马史诗伊利亚特·奥德赛(插图珍藏本).pdf', coverTitle: '荷马史诗',
    description: '古希腊史诗双璧：《伊利亚特》写特洛伊战争的最后五十一天，《奥德赛》写奥德修斯十年归乡。插图珍藏本。',
    tags: ['史诗', '古希腊', '插图本'],
  },
];

const DEFAULT_META = {
  sanguo: { status: 'reading', progress: 18, rating: 5, favorite: true },
  honglou: { status: 'reading', progress: 42, rating: 5, favorite: true },
  shuihu: { status: 'finished', progress: 100, rating: 4 },
};

const EBOOK_FORMATS = new Set(['.epub', '.pdf', '.mobi', '.azw3', '.txt', '.djvu']);
const PROJECT_FILES = new Set(['server.js', 'README.md', 'package.json', 'package-lock.json', '启动书库.bat', '启动公网访问.bat']);
const MATERIAL_HINTS = [
  '思维导图', '读书笔记', '深度解析', '图鉴', '地图', '宣传图',
  '商品主图', '主图', '封面', 'code_artifact', '笔记', '手册',
];
const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg']);

const STATUSES = new Set(['wishlist', 'reading', 'finished']);
const CATEGORY_ORDER = ['古典名著', '奇幻史诗', '悬疑冒险', '史学典籍', '思想科普', '哲学', '经济理财', '心理成长', '商业智慧'];

/* ------------------------------------------------------------------ */
/* 工具                                                               */
/* ------------------------------------------------------------------ */

function fmtFormat(ext) {
  return ext.replace('.', '').toUpperCase();
}

function fileKind(relPath) {
  const ext = path.extname(relPath).toLowerCase();
  const name = path.basename(relPath);
  if (IMAGE_EXT.has(ext)) return 'image';
  if (ext === '.html' || ext === '.htm') return 'html';
  if (EBOOK_FORMATS.has(ext)) {
    if (ext === '.pdf' && MATERIAL_HINTS.some((h) => name.includes(h))) return 'material';
    return 'ebook';
  }
  return 'other';
}

function walk(dir) {
  const out = [];
  let entries = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(abs));
    else if (entry.isFile()) out.push(abs);
  }
  return out;
}

function relPath(abs) {
  return path.relative(ROOT, abs).split(path.sep).join('/');
}

function fileRecord(abs, kind) {
  const stat = fs.statSync(abs);
  const ext = path.extname(abs).toLowerCase();
  return {
    name: path.basename(abs),
    path: relPath(abs),
    kind,
    format: IMAGE_EXT.has(ext) ? fmtFormat(ext) : fmtFormat(ext),
    ext,
    size: stat.size,
    mtime: stat.mtimeMs,
    openable: ext === '.pdf' || ext === '.html' || ext === '.htm' || IMAGE_EXT.has(ext),
  };
}

function readMeta() {
  try {
    const raw = fs.readFileSync(META_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      version: 1,
      books: parsed.books && typeof parsed.books === 'object' ? parsed.books : {},
      custom: Array.isArray(parsed.custom) ? parsed.custom : [],
    };
  } catch {
    return { version: 1, books: {}, custom: [] };
  }
}

function writeMeta(meta) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = META_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(meta, null, 2), 'utf8');
  fs.renameSync(tmp, META_FILE);
}

function seedMetaFor(id) {
  return {
    status: 'wishlist',
    progress: 0,
    rating: 0,
    favorite: false,
    tags: [],
    notes: '',
    ...(DEFAULT_META[id] || {}),
  };
}

function defaultMetaFor(id) {
  const seed = SEEDS.find((s) => s.id === id);
  return {
    ...seedMetaFor(id),
    tags: seed && Array.isArray(seed.tags) ? seed.tags : [],
  };
}

function autoId(folderName) {
  let hash = 0;
  for (let i = 0; i < folderName.length; i += 1) hash = (hash * 31 + folderName.charCodeAt(i)) >>> 0;
  return `auto-${hash.toString(36)}`;
}

function splitFolderName(folderName) {
  const match = folderName.match(/^(.*?)\s+-\s+(.+)$/);
  if (match) return { title: match[1].trim(), author: match[2].trim() };
  return { title: folderName, author: '佚名' };
}

function scanBooks(meta) {
  const topEntries = fs.readdirSync(ROOT, { withFileTypes: true });
  const folders = new Map(
    topEntries.filter((e) => e.isDirectory() && !e.name.startsWith('.') && ['public', 'data', 'node_modules'].indexOf(e.name) === -1)
      .map((e) => [e.name, path.join(ROOT, e.name)])
  );

  const books = [];
  const usedFiles = new Set();

  for (const seed of SEEDS) {
    const files = [];
    if (seed.file) {
      const abs = path.join(ROOT, seed.file);
      try {
        const rec = fileRecord(abs, 'ebook');
        files.push(rec);
        usedFiles.add(rec.path);
      } catch {
        continue;
      }
    } else {
      const folder = folders.get(seed.folder);
      if (!folder) continue;

      for (const abs of walk(folder)) {
        const rel = relPath(abs);
        const name = path.basename(abs);
        if (seed.keyword && !name.includes(seed.keyword) && !rel.includes(seed.keyword)) continue;
        const kind = fileKind(rel);
        if (!['ebook', 'material', 'image', 'html'].includes(kind)) continue;
        files.push(fileRecord(abs, kind));
        usedFiles.add(rel);
      }
    }

    const ebooks = files.filter((f) => f.kind === 'ebook');
    // 有些条目本身就是一份策划出来的专题（书单 + 路线图），没有电子书原文
    if (!ebooks.length && !seed.materialOnly) continue;
    const materials = files.filter((f) => f.kind !== 'ebook');
    const formats = [...new Set(ebooks.map((f) => f.format))];
    const size = ebooks.reduce((sum, f) => sum + f.size, 0);
    const stored = meta.books[seed.id] || {};
    const newest = files.reduce((max, f) => Math.max(max, f.mtime), 0);

    books.push({
      id: seed.id,
      title: stored.title || seed.title,
      author: stored.author || seed.author,
      category: stored.category || seed.category,
      description: stored.description || seed.description,
      folder: seed.folder || null,
      custom: false,
      formats,
      size,
      cover: seed.cover || null,
      coverTitle: seed.coverTitle || null,
      ebooks,
      materials: materials.sort((a, b) => a.name.localeCompare(b.name, 'zh')),
      meta: {
        ...defaultMetaFor(seed.id),
        ...stored,
        tags: stored.tags ?? (seed.tags || []),
        updatedAt: stored.updatedAt || newest || null,
      },
    });
  }

  for (const item of meta.custom) {
    const stored = meta.books[item.id] || {};
    books.push({
      id: item.id,
      title: item.title,
      author: item.author || '佚名',
      category: item.category || '未分类',
      description: item.description || '',
      folder: null,
      custom: true,
      formats: [],
      size: 0,
      cover: null,
      ebooks: [],
      materials: [],
      meta: { ...defaultMetaFor(item.id), ...stored, tags: stored.tags || item.tags || [], updatedAt: stored.updatedAt || item.createdAt || null },
    });
  }

  // 没有写进 SEEDS 的新文件夹：自动收录，保证“放进目录 → 重新扫描”就能看到
  const seededFolders = new Set(SEEDS.map((s) => s.folder));
  for (const [name, folder] of folders) {
    if (seededFolders.has(name)) continue;
    const files = walk(folder)
      .map((abs) => fileRecord(abs, fileKind(relPath(abs))))
      .filter((f) => ['ebook', 'material', 'image', 'html'].includes(f.kind));
    const ebooks = files.filter((f) => f.kind === 'ebook');
    if (!ebooks.length) continue;

    const id = autoId(name);
    const stored = meta.books[id] || {};
    const fallback = splitFolderName(name);
    const formats = [...new Set(ebooks.map((f) => f.format))];
    const size = ebooks.reduce((sum, f) => sum + f.size, 0);
    const newest = files.reduce((max, f) => Math.max(max, f.mtime), 0);

    books.push({
      id,
      title: stored.title || fallback.title,
      author: stored.author || fallback.author,
      category: stored.category || '未分类',
      description: stored.description || '从书库目录自动收录的书。',
      folder: name,
      custom: false,
      formats,
      size,
      cover: null,
      ebooks,
      materials: files.filter((f) => f.kind !== 'ebook').sort((a, b) => a.name.localeCompare(b.name, 'zh')),
      meta: {
        ...defaultMetaFor(id),
        ...stored,
        tags: stored.tags ?? [],
        updatedAt: stored.updatedAt || newest || null,
      },
    });
  }

  const looseFiles = topEntries
    .filter((e) => e.isFile() && !e.name.startsWith('.') && !PROJECT_FILES.has(e.name))
    .map((e) => fileRecord(path.join(ROOT, e.name), fileKind(e.name)))
    .filter((f) => !usedFiles.has(f.path))
    .sort((a, b) => a.name.localeCompare(b.name, 'zh'));

  books.sort((a, b) => {
    const ca = CATEGORY_ORDER.indexOf(a.category);
    const cb = CATEGORY_ORDER.indexOf(b.category);
    if (ca !== cb) return (ca === -1 ? 99 : ca) - (cb === -1 ? 99 : cb);
    return a.title.localeCompare(b.title, 'zh');
  });

  return { books, looseFiles };
}

function computeStats(books, looseFiles) {
  const formats = new Set();
  let size = 0;
  let files = 0;
  for (const book of books) {
    book.formats.forEach((f) => formats.add(f));
    size += book.size;
    files += book.ebooks.length + book.materials.length;
  }
  return {
    total: books.length,
    finished: books.filter((b) => b.meta.status === 'finished').length,
    reading: books.filter((b) => b.meta.status === 'reading').length,
    wishlist: books.filter((b) => b.meta.status === 'wishlist').length,
    favorites: books.filter((b) => b.meta.favorite).length,
    size,
    files: files + looseFiles.length,
    formats: [...formats].sort(),
    categories: CATEGORY_ORDER.filter((c) => books.some((b) => b.category === c)),
  };
}

function buildLibrary() {
  const meta = readMeta();
  const { books, looseFiles } = scanBooks(meta);
  return { books, looseFiles, stats: computeStats(books, looseFiles), scannedAt: Date.now() };
}

/* ------------------------------------------------------------------ */
/* HTTP 工具                                                          */
/* ------------------------------------------------------------------ */

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.pdf': 'application/pdf',
  '.epub': 'application/epub+zip',
  '.mobi': 'application/x-mobipocket-ebook',
  '.azw3': 'application/vnd.amazon.ebook',
  '.txt': 'text/plain; charset=utf-8',
};

function sendJSON(res, code, data) {
  const body = JSON.stringify(data);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function sendText(res, code, text) {
  res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(text);
}

function sendHtml(res, code, html, extraHeaders = {}) {
  res.writeHead(code, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Robots-Tag': 'noindex, nofollow',
    ...extraHeaders,
  });
  res.end(html);
}

function loginPage(message = '') {
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>墨阁 · 私人书库</title>
<style>
  * { box-sizing: border-box; }
  body {
    margin: 0; min-height: 100vh; display: grid; place-items: center;
    background: radial-gradient(80% 60% at 50% 0%, #2a2018, #15110d 70%);
    font-family: -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
    color: #f3e6d0; padding: 20px;
  }
  .card {
    width: min(360px, 88vw); padding: 36px 30px 28px; text-align: center;
    background: linear-gradient(180deg, #241d16, #1a1410);
    border: 1px solid #3a2f24; border-radius: 16px;
    box-shadow: 0 30px 80px -20px rgba(0, 0, 0, 0.8);
  }
  .seal {
    width: 54px; height: 54px; margin: 0 auto 18px; display: grid; place-items: center;
    border: 1px solid rgba(215, 176, 122, 0.5); border-radius: 8px;
    background: rgba(157, 47, 39, 0.3); color: #e7caa0;
    font-family: "Songti SC", "SimSun", serif; font-size: 26px;
  }
  h1 { margin: 0; font-family: "Songti SC", "SimSun", serif; font-size: 23px; font-weight: 600; letter-spacing: 0.2em; }
  .sub { margin: 6px 0 24px; font-size: 10.5px; letter-spacing: 0.14em; color: #8d8172; }
  input {
    width: 100%; height: 44px; padding: 0 14px; outline: none;
    border: 1px solid #3f3428; border-radius: 9px;
    background: #15110d; color: #f3e6d0; font-size: 14px;
  }
  input:focus { border-color: #b08a52; box-shadow: 0 0 0 3px rgba(176, 138, 82, 0.12); }
  button {
    width: 100%; height: 44px; margin-top: 12px; border: 0; border-radius: 9px;
    background: linear-gradient(180deg, #a93730, #8f2a23); color: #fdf4e6;
    font-size: 14px; letter-spacing: 0.08em; cursor: pointer;
  }
  button:hover { background: #b23c34; }
  .err { min-height: 18px; margin: 12px 0 0; font-size: 12px; color: #e08a7d; }
  .note { margin: 16px 0 0; font-size: 10.5px; line-height: 1.7; color: #6f6354; }
</style>
</head>
<body>
  <form class="card" method="post" action="/login">
    <div class="seal">阁</div>
    <h1>墨阁</h1>
    <p class="sub">私人书库 · 远程访问</p>
    <input type="password" name="password" placeholder="访问密码" autocomplete="current-password" autofocus required>
    <button type="submit">进入书库</button>
    <p class="err">${message}</p>
    <p class="note">仅限本人使用。连续输错会被暂时限制访问。</p>
  </form>
</body>
</html>`;
}

function readRaw(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 10000) {
        reject(new Error('请求体过大'));
        req.destroy();
      }
    });
    req.on('end', () => resolve(raw));
    req.on('error', reject);
  });
}

function parseCookies(req) {
  const out = {};
  const header = req.headers.cookie || '';
  header.split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx === -1) return;
    out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  });
  return out;
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

function isAuthed(req) {
  if (!ACCESS_PASSWORD) return true;
  const token = parseCookies(req)[SESSION_COOKIE];
  if (!token) return false;
  const expiry = sessions.get(token);
  if (!expiry || expiry < Date.now()) {
    sessions.delete(token);
    return false;
  }
  return true;
}

function clientIp(req) {
  return String(req.headers['cf-connecting-ip'] || req.socket.remoteAddress || '');
}

async function handleLogin(req, res) {
  const ip = clientIp(req);
  const now = Date.now();
  const attempts = (loginAttempts.get(ip) || []).filter((t) => now - t < 60000);
  if (attempts.length >= 8) {
    return sendHtml(res, 429, loginPage('尝试过于频繁，请一分钟后再试。'));
  }
  const raw = await readRaw(req);
  const password = new URLSearchParams(raw).get('password') || '';
  if (!safeEqual(password, ACCESS_PASSWORD)) {
    attempts.push(now);
    loginAttempts.set(ip, attempts);
    return sendHtml(res, 401, loginPage('密码不正确。'));
  }
  loginAttempts.delete(ip);
  const token = crypto.randomBytes(24).toString('hex');
  sessions.set(token, Date.now() + SESSION_TTL);
  const secure = String(req.headers['x-forwarded-proto'] || '').includes('https') ? '; Secure' : '';
  res.writeHead(302, {
    Location: '/',
    'Cache-Control': 'no-store',
    'Set-Cookie': `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(SESSION_TTL / 1000)}${secure}`,
  });
  res.end();
}

setInterval(() => {
  const now = Date.now();
  for (const [token, expiry] of sessions) {
    if (expiry < now) sessions.delete(token);
  }
}, 60 * 60 * 1000).unref();

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1e6) {
        reject(new Error('请求体过大'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('JSON 解析失败'));
      }
    });
    req.on('error', reject);
  });
}

function serveStatic(res, relUrl) {
  const filePath = path.join(PUBLIC_DIR, relUrl === '/' ? 'index.html' : relUrl);
  if (!filePath.startsWith(PUBLIC_DIR)) return sendText(res, 403, 'Forbidden');
  fs.readFile(filePath, (err, buf) => {
    if (err) return sendText(res, 404, 'Not found');
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(buf);
  });
}

function sanitizeMetaPatch(patch, previous) {
  const out = { ...previous };
  if (typeof patch.title === 'string' && patch.title.trim()) out.title = patch.title.trim().slice(0, 120);
  if (typeof patch.author === 'string') out.author = patch.author.trim().slice(0, 80);
  if (typeof patch.category === 'string' && patch.category.trim()) out.category = patch.category.trim().slice(0, 40);
  if (typeof patch.description === 'string') out.description = patch.description.slice(0, 2000);
  if (STATUSES.has(patch.status)) out.status = patch.status;
  if (typeof patch.progress === 'number' && Number.isFinite(patch.progress)) {
    out.progress = Math.max(0, Math.min(100, Math.round(patch.progress)));
  }
  if (typeof patch.rating === 'number' && Number.isFinite(patch.rating)) {
    out.rating = Math.max(0, Math.min(5, Math.round(patch.rating)));
  }
  if (typeof patch.favorite === 'boolean') out.favorite = patch.favorite;
  if (Array.isArray(patch.tags)) {
    out.tags = [...new Set(patch.tags.filter((t) => typeof t === 'string').map((t) => t.trim()).filter(Boolean))].slice(0, 12);
  }
  if (typeof patch.notes === 'string') out.notes = patch.notes.slice(0, 20000);
  if (out.status === 'finished') out.progress = 100;
  if (out.status === 'wishlist' && out.progress >= 100) out.progress = 0;
  out.updatedAt = Date.now();
  return out;
}

async function handleApi(req, res, urlObj) {
  const pathname = urlObj.pathname;

  if (pathname === '/api/library' && req.method === 'GET') {
    return sendJSON(res, 200, buildLibrary());
  }

  if (pathname === '/api/scan' && req.method === 'POST') {
    return sendJSON(res, 200, buildLibrary());
  }

  if (pathname === '/api/books' && req.method === 'POST') {
    const body = await readBody(req);
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (!title) return sendJSON(res, 400, { error: '书名不能为空' });
    const meta = readMeta();
    const id = 'custom-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const createdAt = Date.now();
    meta.custom.push({
      id,
      title: title.slice(0, 120),
      author: (body.author || '').trim().slice(0, 80) || '佚名',
      category: (body.category || '').trim().slice(0, 40) || '未分类',
      description: (body.description || '').slice(0, 2000),
      tags: Array.isArray(body.tags) ? body.tags.slice(0, 12) : [],
      createdAt,
    });
    meta.books[id] = {
      status: STATUSES.has(body.status) ? body.status : 'wishlist',
      progress: 0,
      rating: 0,
      favorite: false,
      tags: Array.isArray(body.tags) ? body.tags.slice(0, 12) : [],
      notes: '',
      updatedAt: createdAt,
    };
    writeMeta(meta);
    return sendJSON(res, 201, { ok: true, id });
  }

  const bookMatch = pathname.match(/^\/api\/books\/([A-Za-z0-9_-]+)$/);
  if (bookMatch) {
    const id = bookMatch[1];
    const meta = readMeta();
    const isCustom = meta.custom.some((c) => c.id === id);
    const isSeed = SEEDS.some((s) => s.id === id);
    if (!isCustom && !isSeed) return sendJSON(res, 404, { error: '未找到这本书' });

    if (req.method === 'PATCH') {
      const body = await readBody(req);
      meta.books[id] = sanitizeMetaPatch(body, meta.books[id] || defaultMetaFor(id));
      const custom = meta.custom.find((c) => c.id === id);
      if (custom) {
        if (body.title) custom.title = meta.books[id].title;
        if (typeof body.author === 'string') custom.author = meta.books[id].author;
        if (body.category) custom.category = meta.books[id].category;
        if (typeof body.description === 'string') custom.description = meta.books[id].description;
      }
      writeMeta(meta);
      return sendJSON(res, 200, { ok: true, meta: meta.books[id] });
    }

    if (req.method === 'DELETE') {
      if (!isCustom) return sendJSON(res, 400, { error: '扫描导入的书籍不能删除，可在设置中隐藏' });
      meta.custom = meta.custom.filter((c) => c.id !== id);
      delete meta.books[id];
      writeMeta(meta);
      return sendJSON(res, 200, { ok: true });
    }
  }

  if (pathname === '/api/file' && req.method === 'GET') {
    const rel = urlObj.searchParams.get('p') || '';
    const abs = path.resolve(ROOT, rel);
    if (!abs.startsWith(ROOT + path.sep)) return sendText(res, 403, 'Forbidden');
    const normalized = path.relative(ROOT, abs).split(path.sep).join('/');
    const blocked = ['data/', 'tools/', '.git/', 'public/', 'site/', 'scripts/', 'docs/'];
    if (
      blocked.some((prefix) => normalized.startsWith(prefix)) ||
      ['server.js', 'package.json', 'README.md', '.gitignore', '启动书库.bat'].includes(normalized)
    ) {
      return sendText(res, 403, 'Forbidden');
    }
    let stat;
    try {
      stat = fs.statSync(abs);
    } catch {
      return sendText(res, 404, '文件不存在');
    }
    if (!stat.isFile()) return sendText(res, 404, '文件不存在');

    const ext = path.extname(abs).toLowerCase();
    const headers = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'private, max-age=60',
      'Content-Disposition': ext === '.pdf' || ext === '.html' || ext === '.htm' || IMAGE_EXT.has(ext)
        ? 'inline' : `attachment; filename*=UTF-8''${encodeURIComponent(path.basename(abs))}`,
    };

    const range = req.headers.range;
    if (range) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (m) {
        let start = m[1] ? Number(m[1]) : 0;
        let end = m[2] ? Number(m[2]) : stat.size - 1;
        if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= stat.size) {
          res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
          return res.end();
        }
        end = Math.min(end, stat.size - 1);
        res.writeHead(206, {
          ...headers,
          'Content-Range': `bytes ${start}-${end}/${stat.size}`,
          'Content-Length': end - start + 1,
        });
        return fs.createReadStream(abs, { start, end }).pipe(res);
      }
    }

    res.writeHead(200, { ...headers, 'Content-Length': stat.size });
    return fs.createReadStream(abs).pipe(res);
  }

  return sendJSON(res, 404, { error: '接口不存在' });
}

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  try {
    if (ACCESS_PASSWORD) {
      if (urlObj.pathname === '/login') {
        if (req.method === 'POST') {
          await handleLogin(req, res);
          return;
        }
        if (isAuthed(req)) {
          res.writeHead(302, { Location: '/', 'Cache-Control': 'no-store' });
          return res.end();
        }
        return sendHtml(res, 200, loginPage());
      }

      if (urlObj.pathname === '/logout') {
        const token = parseCookies(req)[SESSION_COOKIE];
        if (token) sessions.delete(token);
        res.writeHead(302, {
          Location: '/login',
          'Cache-Control': 'no-store',
          'Set-Cookie': `${SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax`,
        });
        return res.end();
      }

      if (!isAuthed(req)) {
        if (urlObj.pathname.startsWith('/api/')) {
          return sendJSON(res, 401, { error: '请先登录' });
        }
        res.writeHead(302, { Location: '/login', 'Cache-Control': 'no-store' });
        return res.end();
      }
    }

    if (urlObj.pathname.startsWith('/api/')) {
      await handleApi(req, res, urlObj);
    } else {
      serveStatic(res, urlObj.pathname);
    }
  } catch (err) {
    console.error('[error]', err);
    if (!res.headersSent) sendJSON(res, 500, { error: err.message || '服务器内部错误' });
    else res.end();
  }
});

server.listen(PORT, '127.0.0.1', () => {
  const lib = buildLibrary();
  console.log(`墨阁书库已启动: http://127.0.0.1:${PORT}`);
  console.log(`扫描到 ${lib.books.length} 本书、${lib.stats.files} 个文件`);
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`端口 ${PORT} 已被占用，书库可能已经在运行：http://127.0.0.1:${PORT}`);
    process.exit(1);
  }
  throw err;
});

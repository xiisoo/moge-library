'use strict';

/**
 * 从本地书库 API 生成公开书目站的数据文件。
 * 只导出书目信息，绝不包含阅读进度、笔记、收藏、文件路径。
 *
 * 用法：node scripts/build-catalog.js
 */

const fs = require('fs');
const path = require('path');

const API = process.env.BOOK_API || 'http://127.0.0.1:8787';
const OUT = path.join(__dirname, '..', 'site', 'data', 'catalog.json');

async function main() {
  const res = await fetch(`${API}/api/library`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`书库接口返回 ${res.status}`);
  const lib = await res.json();

  const books = lib.books.map((b) => ({
    id: b.id,
    title: b.title,
    author: b.author,
    category: b.category,
    description: b.description,
    coverTitle: b.coverTitle || null,
    tags: Array.isArray(b.meta.tags) ? b.meta.tags : [],
    formats: b.formats,
    size: b.size,
    fileCount: b.ebooks.length + b.materials.length,
  }));

  const pad = (n) => String(n).padStart(2, '0');
  const d = new Date();
  const generatedAt = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const catalog = { generatedAt, books };

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(catalog, null, 2), 'utf8');
  console.log(`已生成 ${books.length} 本书的公开书目 → ${path.relative(process.cwd(), OUT)}`);
}

main().catch((err) => {
  console.error('生成失败：' + err.message);
  process.exit(1);
});

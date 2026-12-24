'use strict';

/* ------------------------------------------------------------------ */
/* 墨阁 · 私人书库 —— 前端                                                */
/* ------------------------------------------------------------------ */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const STATUS = {
  wishlist: { label: '想读', order: 0 },
  reading: { label: '在读', order: 1 },
  finished: { label: '已读', order: 2 },
};

const CATEGORY_COLORS = ['#b4483c', '#5b7a6a', '#6b7a9c', '#a98a58', '#8a6a8e', '#7d8a5c', '#9c6b4f', '#5f7f86'];

const COVER_PALETTE = [
  ['#35534d', '#172a26'],
  ['#5d3a37', '#2b1917'],
  ['#3d4b64', '#1d2534'],
  ['#6b5333', '#332512'],
  ['#4b3c55', '#241c2b'],
  ['#405544', '#1e2b21'],
  ['#6a3d2f', '#2f1a13'],
  ['#374d54', '#1a272b'],
];

const state = {
  library: null,
  filter: 'all',
  query: '',
  sort: localStorage.getItem('moge.sort') || 'updated',
  view: localStorage.getItem('moge.view') || 'grid',
  selectedId: null,
  loading: true,
  error: null,
  saveTimer: null,
};

/* ---------------------------- 工具 ---------------------------- */

function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtSize(bytes) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let i = 0;
  let n = bytes;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i += 1;
  }
  return `${n >= 100 || i === 0 ? Math.round(n) : n.toFixed(1)} ${units[i]}`;
}

function fmtDate(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`;
}

function fmtTime(ts = Date.now()) {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function hashString(str) {
  let h = 0;
  for (let i = 0; i < str.length; i += 1) h = (h * 31 + str.charCodeAt(i)) >>> 0;
  return h;
}

function paletteFor(id) {
  return COVER_PALETTE[hashString(id) % COVER_PALETTE.length];
}

function categoryColor(name) {
  if (!name) return '#8d7d67';
  return CATEGORY_COLORS[hashString(name) % CATEGORY_COLORS.length];
}

function bookById(id) {
  return state.library ? state.library.books.find((b) => b.id === id) || null : null;
}

function localStats() {
  const books = state.library ? state.library.books : [];
  const loose = state.library ? state.library.looseFiles : [];
  const formats = new Set();
  let size = 0;
  let files = loose.length;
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
    files,
    formats: [...formats].sort(),
  };
}

function fileUrl(p) {
  return `/api/file?p=${encodeURIComponent(p)}`;
}

function shortCoverTitle(title) {
  if ([...title].length <= 6) return title;
  return title.replace(/（[^）]*）|\([^)]*\)/g, '').trim() || title;
}

function coverTitleClass(title) {
  const len = [...title].length;
  if (len <= 1) return 1;
  if (len <= 2) return 2;
  if (len <= 3) return 3;
  if (len <= 4) return 4;
  if (len <= 5) return 5;
  return 6;
}

/* ---------------------------- 封面 ---------------------------- */

function generatedCover(book) {
  const [a, b] = paletteFor(book.id);
  const title = book.coverTitle || shortCoverTitle(book.title);
  return `
    <div class="gen" style="--a:${a};--b:${b}" aria-hidden="true">
      <span class="gen-cat">${esc(book.category)}</span>
      <span class="gen-title len-${coverTitleClass(title)}">${esc(title)}</span>
      <span class="gen-author">${esc(book.author)}</span>
      <span class="gen-mark">墨阁藏本</span>
    </div>`;
}

function coverMarkup(book) {
  return `
    ${generatedCover(book)}
    ${book.cover ? `<img src="${fileUrl(book.cover)}" alt="${esc(book.title)} 封面" loading="lazy">` : ''}`;
}

/* ---------------------------- 数据 ---------------------------- */

async function loadLibrary() {
  state.loading = true;
  state.error = null;
  renderContent();
  try {
    const res = await fetch('/api/library', { cache: 'no-store' });
    if (!res.ok) throw new Error(`接口返回 ${res.status}`);
    state.library = await res.json();
  } catch (err) {
    state.error = err.message || '无法载入书库';
  } finally {
    state.loading = false;
    renderAll();
    openDetailFromHash();
  }
}

async function patchBook(id, patch, options = {}) {
  const res = await fetch(`/api/books/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || '保存失败');
  }
  const data = await res.json();
  const book = bookById(id);
  if (book) {
    book.meta = { ...book.meta, ...data.meta };
    if (typeof patch.title === 'string') book.title = data.meta.title;
    if (typeof patch.author === 'string') book.author = data.meta.author;
    if (typeof patch.category === 'string') book.category = data.meta.category;
    if (typeof patch.description === 'string') book.description = data.meta.description;
  }
  renderStats();
  renderSidebar();
  if (options.render !== false) renderContent();
  if (!options.silent) toast('已保存');
  return book;
}

/* ---------------------------- 筛选 ---------------------------- */

function visibleBooks() {
  if (!state.library) return [];
  const q = state.query.trim().toLowerCase();
  let books = state.library.books.slice();

  if (state.filter === 'reading') books = books.filter((b) => b.meta.status === 'reading');
  else if (state.filter === 'finished') books = books.filter((b) => b.meta.status === 'finished');
  else if (state.filter === 'wishlist') books = books.filter((b) => b.meta.status === 'wishlist');
  else if (state.filter === 'favorite') books = books.filter((b) => b.meta.favorite);
  else if (state.filter.startsWith('cat:')) {
    const cat = state.filter.slice(4);
    books = books.filter((b) => b.category === cat);
  }

  if (q) {
    books = books.filter((b) => {
      const haystack = [b.title, b.author, b.category, b.description, ...(b.meta.tags || [])].join('\n').toLowerCase();
      return haystack.includes(q);
    });
  }

  const byTitle = (a, b) => a.title.localeCompare(b.title, 'zh');
  if (state.sort === 'title') books.sort(byTitle);
  else if (state.sort === 'rating') books.sort((a, b) => (b.meta.rating || 0) - (a.meta.rating || 0) || byTitle(a, b));
  else if (state.sort === 'size') books.sort((a, b) => b.size - a.size || byTitle(a, b));
  else {
    books.sort((a, b) => (b.meta.updatedAt || 0) - (a.meta.updatedAt || 0) || byTitle(a, b));
  }
  return books;
}

function viewMeta(filter, count) {
  if (filter === 'loose') {
    return { title: '零散资料', sub: `${count} 份未归入书籍的文件` };
  }
  const map = {
    all: ['全部藏书', `共 ${count} 册`],
    reading: ['正在读', `${count} 册在读`],
    finished: ['已读完', `${count} 册读毕`],
    wishlist: ['想读', `${count} 册待读`],
    favorite: ['收藏', `${count} 册珍藏`],
  };
  if (filter === 'log') {
    return { title: '阅读记录', sub: `逐本记下进度与笔记 · 共 ${count} 册` };
  }
  if (filter.startsWith('cat:')) {
    return { title: filter.slice(4), sub: `${count} 册藏书` };
  }
  const [title, sub] = map[filter] || map.all;
  return { title, sub };
}

/* ---------------------------- 渲染：侧栏 ---------------------------- */

function renderSidebar() {
  if (!state.library) return;
  const { books, looseFiles } = state.library;
  const stats = localStats();

  $('#c-all').textContent = stats.total;
  $('#c-reading').textContent = stats.reading;
  $('#c-finished').textContent = stats.finished;
  $('#c-wishlist').textContent = stats.wishlist;
  $('#c-fav').textContent = stats.favorites;
  $('#c-log').textContent = books.filter((b) => (b.meta.progress || 0) > 0 || (b.meta.notes || '').trim()).length;
  $('#c-loose').textContent = looseFiles.length;
  $('#foot-size').textContent = fmtSize(stats.size);
  $('#foot-files').textContent = stats.files;

  const categories = [...new Set(books.map((b) => b.category))];
  $('#categories').innerHTML = categories
    .map((cat) => {
      const n = books.filter((b) => b.category === cat).length;
      const active = state.filter === `cat:${cat}`;
      return `
        <button class="nav-item ${active ? 'is-active' : ''}" data-filter="cat:${esc(cat)}">
          <span class="nav-ico" style="--cat-color:${categoryColor(cat)}"></span>
          <span class="nav-name">${esc(cat)}</span><em>${n}</em>
        </button>`;
    })
    .join('');

  $$('.nav-item[data-filter]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.filter === state.filter);
  });
}

/* ---------------------------- 渲染：统计 ---------------------------- */

function renderStats() {
  if (!state.library) return;
  const stats = localStats();
  const pct = stats.total ? Math.round((stats.finished / stats.total) * 100) : 0;
  const readingBooks = state.library.books.filter((b) => b.meta.status === 'reading');
  const avg = readingBooks.length
    ? Math.round(readingBooks.reduce((s, b) => s + (b.meta.progress || 0), 0) / readingBooks.length)
    : 0;
  const cards = [
    { label: '藏书', value: stats.total, unit: '册', sub: stats.formats.join(' · ') || '暂无电子书' },
    { label: '已读完', value: stats.finished, unit: '册', sub: `完成度 ${pct}%` },
    { label: '正在读', value: stats.reading, unit: '册', sub: readingBooks.length ? `平均进度 ${avg}%` : '尚未开始阅读' },
    { label: '电子书容量', value: fmtSize(stats.size).split(' ')[0], unit: fmtSize(stats.size).split(' ')[1] || '', sub: `${stats.favorites} 册已收藏` },
    { label: '文件', value: stats.files, unit: '个', sub: `含 ${stats.total} 本书与零散资料` },
  ];
  $('#stats').innerHTML = cards
    .map(
      (c) => `
      <div class="stat">
        <div class="stat-label">${c.label}</div>
        <div class="stat-value">${esc(c.value)}<small>${esc(c.unit)}</small></div>
        <div class="stat-sub">${esc(c.sub)}</div>
      </div>`
    )
    .join('');
}

/* ---------------------------- 渲染：内容 ---------------------------- */

function renderContent() {
  const content = $('#content');
  const titleEl = $('#view-title');
  const subEl = $('#view-sub');

  if (state.loading && !state.library) {
    titleEl.textContent = '全部藏书';
    subEl.textContent = '正在整理书架…';
    content.innerHTML = `
      <div class="skeleton-grid">
        ${Array.from({ length: 10 })
          .map(
            () => `<div class="book"><div class="skel cover"></div><div class="skel line"></div><div class="skel line short"></div></div>`
          )
          .join('')}
      </div>`;
    return;
  }

  if (state.error) {
    titleEl.textContent = '书库载入失败';
    subEl.textContent = state.error;
    content.innerHTML = `
      <div class="empty">
        <div class="seal">!</div>
        <h3>无法读取书库</h3>
        <p>${esc(state.error)}，请确认服务仍在运行后重试。</p>
        <p style="margin-top:14px"><button class="btn ghost" data-action="reload">重新载入</button></p>
      </div>`;
    return;
  }

  if (!state.library) return;

  if (state.filter === 'loose') {
    renderLoose(content, titleEl, subEl);
    return;
  }

  if (state.filter === 'log') {
    const logBooks = visibleBooks();
    const logMeta = viewMeta('log', logBooks.length);
    titleEl.textContent = logMeta.title;
    subEl.textContent = logMeta.sub;
    if (!logBooks.length) {
      content.innerHTML = `
        <div class="empty">
          <div class="seal">空</div>
          <h3>没有找到匹配的书籍</h3>
          <p>换个关键词，或清除当前筛选条件。</p>
          <p style="margin-top:16px"><button class="btn ghost" data-action="reset">看看全部藏书</button></p>
        </div>`;
      return;
    }
    content.innerHTML = renderLog(logBooks);
    return;
  }

  const books = visibleBooks();
  const meta = viewMeta(state.filter, books.length);
  titleEl.textContent = meta.title;
  subEl.textContent = meta.sub;

  if (!books.length) {
    content.innerHTML = `
      <div class="empty">
        <div class="seal">空</div>
        <h3>${state.query ? '没有找到匹配的藏书' : '这个书架还是空的'}</h3>
        <p>${state.query ? '换个关键词，或清除当前筛选条件。' : '把电子书放进书库目录，或手动添加一条记录。'}</p>
        <p style="margin-top:16px"><button class="btn ghost" data-action="reset">看看全部藏书</button></p>
      </div>`;
    return;
  }

  content.innerHTML = state.view === 'list' ? renderList(books) : renderGrid(books);
}

function statusChip(book) {
  const info = STATUS[book.meta.status] || STATUS.wishlist;
  return `<span class="status-chip ${book.meta.status}">${info.label}</span>`;
}

function renderGrid(books) {
  return `<div class="grid">${books
    .map((book) => {
      const formats = book.formats.slice(0, 2);
      const extra = book.formats.length - formats.length;
      return `
      <article class="book" data-id="${esc(book.id)}" tabindex="0" role="button" aria-label="${esc(book.title)}，${esc(book.author)}">
        <div class="cover">
          ${coverMarkup(book)}
          ${statusChip(book)}
          <button class="fav-btn ${book.meta.favorite ? 'is-on' : ''}" data-fav="${esc(book.id)}" title="${book.meta.favorite ? '取消收藏' : '加入收藏'}" aria-label="收藏">${book.meta.favorite ? '♥' : '♡'}</button>
        </div>
        <div class="book-info">
          <h3 class="book-title">${esc(book.title)}</h3>
          <p class="book-author">${esc(book.author)}</p>
          <div class="book-meta">
            <div class="badges">
              ${formats.length ? formats.map((f) => `<span class="badge">${esc(f)}</span>`).join('') : '<span class="badge">仅记录</span>'}
              ${extra > 0 ? `<span class="badge more">+${extra}</span>` : ''}
            </div>
            ${book.meta.rating ? `<span class="mini-rating">★ ${book.meta.rating}</span>` : ''}
          </div>
          <div class="progress-line"><i style="width:${book.meta.progress || 0}%"></i></div>
        </div>
      </article>`;
    })
    .join('')}</div>`;
}

function renderList(books) {
  return `
    <div class="list">
      <div class="list-head">
        <span>书名 / 作者</span><span>分类</span><span>状态</span><span>进度</span><span style="text-align:right">容量</span>
      </div>
      ${books
        .map((book) => {
          const [a, b] = paletteFor(book.id);
          const first = [...book.title][0] || '书';
          return `
          <div class="list-row" data-id="${esc(book.id)}" tabindex="0" role="button" aria-label="${esc(book.title)}">
            <div class="row-book">
              <div class="thumb" style="--a:${a};--b:${b}">
                <span>${esc(first)}</span>
                ${book.cover ? `<img src="${fileUrl(book.cover)}" alt="" loading="lazy">` : ''}
              </div>
              <div class="row-title">
                <strong>${esc(book.title)}</strong>
                <span>${esc(book.author)}${book.formats.length ? ` · ${book.formats.join(' / ')}` : ''}</span>
              </div>
            </div>
            <div class="row-cat">${esc(book.category)}</div>
            <div class="row-status ${book.meta.status}">${(STATUS[book.meta.status] || STATUS.wishlist).label}</div>
            <div class="row-progress">
              <div class="bar"><i style="width:${book.meta.progress || 0}%"></i></div>
              <span>${book.meta.progress || 0}%</span>
            </div>
            <div class="row-size">${fmtSize(book.size)}</div>
          </div>`;
        })
        .join('')}
    </div>`;
}

function updateLogHint() {
  const el = $('#log-hint-text');
  if (!el || !state.library) return;
  const books = visibleBooks();
  const recorded = books.filter((b) => (b.meta.progress || 0) > 0 || (b.meta.notes || '').trim()).length;
  const notes = books.filter((b) => (b.meta.notes || '').trim()).length;
  el.textContent = `共 ${books.length} 本 · 已记录 ${recorded} 本 · 有笔记 ${notes} 本`;
}

const logNoteTimers = new Map();

async function flushLogNote(id) {
  const notes = $(`[data-log-notes="${id}"]`);
  if (!notes) return;
  const saved = $(`[data-log-save="${id}"]`);
  if (saved) saved.textContent = '保存中…';
  try {
    await patchBook(id, { notes: notes.value }, { silent: true, render: false });
    if (saved) {
      saved.textContent = `已保存 ${fmtTime()}`;
      setTimeout(() => {
        if (saved.textContent.startsWith('已保存')) saved.textContent = '';
      }, 2600);
    }
    updateLogHint();
  } catch (err) {
    if (saved) saved.textContent = '';
    toast(err.message, true);
  }
}

function updateLogRow(book) {
  const card = $(`.log-card[data-id="${book.id}"]`);
  if (!card) return;
  $$('[data-log-status]', card).forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.logStatus === book.meta.status);
  });
  const range = $('[data-log-progress]', card);
  if (range) range.value = book.meta.progress || 0;
  const label = $('[data-log-label]', card);
  if (label) label.textContent = `${book.meta.progress || 0}%`;
}

function renderLog(books) {
  const recorded = books.filter((b) => (b.meta.progress || 0) > 0 || (b.meta.notes || '').trim()).length;
  const notes = books.filter((b) => (b.meta.notes || '').trim()).length;
  return `
    <div class="log-hint">
      <span id="log-hint-text">共 ${books.length} 本 · 已记录 ${recorded} 本 · 有笔记 ${notes} 本</span>
      <span class="hint-right">改动会自动保存</span>
    </div>
    <div class="log-list">
      ${books
        .map((book) => {
          const [a, b] = paletteFor(book.id);
          const first = [...book.title][0] || '书';
          return `
          <article class="log-card" data-id="${esc(book.id)}">
            <div class="log-book">
              <div class="thumb" style="--a:${a};--b:${b}">
                <span>${esc(first)}</span>
                ${book.cover ? `<img src="${fileUrl(book.cover)}" alt="" loading="lazy">` : ''}
              </div>
              <div class="log-book-text">
                <button class="log-title" data-log-open="${esc(book.id)}" title="打开详情">${esc(book.title)}</button>
                <span>${esc(book.author)} · ${esc(book.category)}</span>
              </div>
            </div>
            <div class="log-controls">
              <div class="status-switch small" role="group" aria-label="阅读状态">
                ${Object.entries(STATUS)
                  .map(
                    ([key, info]) =>
                      `<button type="button" data-log-status="${key}" data-id="${esc(book.id)}" class="${book.meta.status === key ? 'is-active' : ''}">${info.label}</button>`
                  )
                  .join('')}
              </div>
              <div class="log-progress">
                <input type="range" min="0" max="100" step="1" value="${book.meta.progress || 0}" data-log-progress="${esc(book.id)}" aria-label="阅读进度">
                <b data-log-label>${book.meta.progress || 0}%</b>
              </div>
            </div>
            <div class="log-notes">
              <textarea rows="2" data-log-notes="${esc(book.id)}" placeholder="摘抄、想法或下一步阅读计划…">${esc(book.meta.notes || '')}</textarea>
              <span class="log-save" data-log-save="${esc(book.id)}"></span>
            </div>
            <button class="log-open" data-log-open="${esc(book.id)}">详情</button>
          </article>`;
        })
        .join('')}
    </div>`;
}

function renderLoose(content, titleEl, subEl) {
  const files = state.library.looseFiles || [];
  const meta = viewMeta('loose', files.length);
  titleEl.textContent = meta.title;
  subEl.textContent = meta.sub;
  if (!files.length) {
    content.innerHTML = `<div class="empty"><div class="seal">净</div><h3>没有零散文件</h3><p>书库根目录下的文件会自动归入这里。</p></div>`;
    return;
  }
  content.innerHTML = `
    <div class="loose-grid">
      ${files
        .map(
          (f) => `
        <a class="loose-card" href="${fileUrl(f.path)}" target="_blank" rel="noopener">
          <span class="file-ext ${esc(f.ext.replace('.', ''))}">${esc(f.format)}</span>
          <span class="loose-main">
            <span class="loose-name" title="${esc(f.name)}">${esc(f.name)}</span>
            <span class="loose-sub">${fmtSize(f.size)} · ${f.openable ? '浏览器打开' : '下载查看'}</span>
          </span>
        </a>`
        )
        .join('')}
    </div>`;
}

/* ---------------------------- 详情 ---------------------------- */

function fileRow(file) {
  const ext = file.ext.replace('.', '');
  return `
    <li class="file-row">
      <span class="file-ext ${esc(ext)}">${esc(file.format)}</span>
      <span class="file-main">
        <span class="file-name" title="${esc(file.name)}">${esc(file.name)}</span>
        <span class="file-sub">${fmtSize(file.size)} · ${file.kind === 'ebook' ? '电子书' : '配套资料'}</span>
      </span>
      <a class="file-open" href="${fileUrl(file.path)}" target="_blank" rel="noopener">${file.openable ? '打开' : '下载'}</a>
    </li>`;
}

function detailMarkup(book) {
  const m = book.meta;
  const statusInfo = STATUS[m.status] || STATUS.wishlist;
  const files = [...book.ebooks, ...book.materials];
  return `
    <button class="modal-close" data-close aria-label="关闭">✕</button>
    <div class="detail">
      <aside class="detail-side">
        <div class="cover">${coverMarkup(book)}</div>
        <div class="side-tags">${(m.tags || []).map((t) => `<span>${esc(t)}</span>`).join('')}</div>
        <div class="side-fileline">
          <div><span>分类</span><b>${esc(book.category)}</b></div>
          <div><span>格式</span><b>${book.formats.length ? esc(book.formats.join(' / ')) : '仅记录'}</b></div>
          <div><span>文件</span><b>${files.length} 个</b></div>
          <div><span>合计</span><b>${fmtSize(book.size)}</b></div>
          <div><span>更新</span><b>${book.meta.updatedAt ? fmtDate(book.meta.updatedAt) : '—'}</b></div>
        </div>
      </aside>
      <div class="detail-body">
        <p class="detail-cat">${esc(book.category)}</p>
        <h2>${esc(book.title)}</h2>
        <p class="detail-author">${esc(book.author)}${book.custom ? ' · 手动添加' : ''}</p>
        <p class="detail-desc">${esc(book.description || '暂无简介。')}</p>

        <div class="block">
          <div class="block-head">
            <h3 class="block-title">阅读状态</h3>
            <span class="save-state" id="save-state"></span>
          </div>
          <div class="status-switch" id="status-switch">
            ${Object.entries(STATUS)
              .map(([key, info]) => `<button type="button" data-status="${key}" class="${m.status === key ? 'is-active' : ''}">${info.label}</button>`)
              .join('')}
          </div>
        </div>

        <div class="block">
          <div class="block-head"><h3 class="block-title">阅读进度</h3></div>
          <div class="progress-row">
            <input id="progress" type="range" min="0" max="100" step="1" value="${m.progress || 0}" aria-label="阅读进度">
            <b id="progress-label">${m.progress || 0}%</b>
          </div>
        </div>

        <div class="block">
          <div class="block-head">
            <h3 class="block-title">我的评分</h3>
            <span class="rating-text" id="rating-text">${m.rating ? `${m.rating} 星` : '尚未评分'}</span>
          </div>
          <div class="rating-row">
            <div class="stars" id="stars">
              ${[1, 2, 3, 4, 5]
                .map((i) => `<button type="button" data-star="${i}" class="${i <= (m.rating || 0) ? 'on' : ''}" aria-label="${i} 星">★</button>`)
                .join('')}
            </div>
          </div>
        </div>

        <div class="block">
          <div class="block-head"><h3 class="block-title">标签</h3><span class="block-note">回车添加</span></div>
          <div class="tag-editor" id="tag-editor">
            ${(m.tags || []).map((t) => `<span class="tag">${esc(t)}<button type="button" data-remove-tag="${esc(t)}" aria-label="移除标签">×</button></span>`).join('')}
            <input class="tag-input" id="tag-input" placeholder="＋ 新标签" maxlength="20">
          </div>
        </div>

        <div class="block">
          <div class="block-head">
            <h3 class="block-title">文件</h3>
            <span class="block-note">${book.ebooks.length} 本电子书 · ${book.materials.length} 份资料</span>
          </div>
          ${files.length
            ? `<ul class="file-list">${[...book.ebooks, ...book.materials].map(fileRow).join('')}</ul>`
            : `<p class="block-note">这是一条手动记录，暂未关联文件。把电子书放入书库目录后重新扫描即可关联。</p>`}
        </div>

        <div class="block">
          <div class="block-head"><h3 class="block-title">读书笔记</h3><span class="block-note">自动保存</span></div>
          <textarea class="notes-area" id="notes" placeholder="写下摘抄、心得或待办…">${esc(m.notes || '')}</textarea>
        </div>

        <div class="detail-actions">
          <div class="action-left">
            <button class="fav-toggle ${m.favorite ? 'is-on' : ''}" id="fav-toggle">${m.favorite ? '♥ 已收藏' : '♡ 收藏'}</button>
          </div>
          ${book.custom
            ? '<button class="btn danger" id="delete-book">删除这本书</button>'
            : `<span class="save-state">当前状态：${statusInfo.label}${book.folder ? ` · ${esc(book.folder)}` : ''}</span>`}
        </div>
      </div>
    </div>`;
}

function openDetail(id) {
  const book = bookById(id);
  if (!book) return;
  state.selectedId = id;
  const dialog = $('#detail');
  dialog.innerHTML = detailMarkup(book);
  if (!dialog.open) dialog.showModal();
  $('.detail-body', dialog).scrollTop = 0;
  bindDetail(book, dialog);
  if (location.hash !== `#book=${encodeURIComponent(id)}`) {
    history.replaceState(null, '', `#book=${encodeURIComponent(id)}`);
  }
}

function openDetailFromHash() {
  const id = new URLSearchParams(location.hash.slice(1)).get('book');
  if (id && bookById(id)) openDetail(id);
}

function setSaveState(text) {
  const el = $('#save-state');
  if (el) el.textContent = text;
}

function bindDetail(book, dialog) {
  $('[data-close]', dialog).addEventListener('click', () => dialog.close());
  dialog.onclick = (e) => {
    if (e.target === dialog) dialog.close();
  };

  const refreshStatusUI = () => {
    $$('#status-switch button', dialog).forEach((b) => {
      b.classList.toggle('is-active', b.dataset.status === book.meta.status);
    });
  };

  $$('#status-switch button', dialog).forEach((btn) => {
    btn.addEventListener('click', async () => {
      const status = btn.dataset.status;
      const patch = { status };
      if (status === 'finished') patch.progress = 100;
      try {
        await patchBook(book.id, patch, { silent: true });
        refreshStatusUI();
        $('#progress', dialog).value = book.meta.progress;
        $('#progress-label', dialog).textContent = `${book.meta.progress}%`;
        setSaveState(`已保存 ${fmtTime()}`);
      } catch (err) {
        toast(err.message, true);
      }
    });
  });

  const progress = $('#progress', dialog);
  progress.addEventListener('input', () => {
    $('#progress-label', dialog).textContent = `${progress.value}%`;
  });
  progress.addEventListener('change', async () => {
    const value = Number(progress.value);
    const patch = { progress: value };
    if (value >= 100) patch.status = 'finished';
    else if (value > 0 && book.meta.status === 'wishlist') patch.status = 'reading';
    try {
      await patchBook(book.id, patch, { silent: true });
      refreshStatusUI();
      setSaveState(`已保存 ${fmtTime()}`);
    } catch (err) {
      toast(err.message, true);
    }
  });

  $$('#stars button', dialog).forEach((btn) => {
    btn.addEventListener('click', async () => {
      const rating = Number(btn.dataset.star);
      try {
        await patchBook(book.id, { rating }, { silent: true });
        $$('#stars button', dialog).forEach((b) => b.classList.toggle('on', Number(b.dataset.star) <= book.meta.rating));
        $('#rating-text', dialog).textContent = `${book.meta.rating} 星`;
        setSaveState(`已保存 ${fmtTime()}`);
      } catch (err) {
        toast(err.message, true);
      }
    });
  });

  const tagInput = $('#tag-input', dialog);
  const commitTag = async () => {
    const value = tagInput.value.trim();
    if (!value) return;
    if ((book.meta.tags || []).includes(value)) {
      tagInput.value = '';
      return;
    }
    const tags = [...(book.meta.tags || []), value];
    tagInput.value = '';
    try {
      await patchBook(book.id, { tags }, { silent: true });
      renderTags(book, dialog);
      setSaveState(`已保存 ${fmtTime()}`);
    } catch (err) {
      toast(err.message, true);
    }
  };
  tagInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitTag();
    }
  });
  $$('[data-remove-tag]', dialog).forEach((btn) => {
    btn.addEventListener('click', async () => {
      const tags = (book.meta.tags || []).filter((t) => t !== btn.dataset.removeTag);
      try {
        await patchBook(book.id, { tags }, { silent: true });
        renderTags(book, dialog);
        setSaveState(`已保存 ${fmtTime()}`);
      } catch (err) {
        toast(err.message, true);
      }
    });
  });

  const notes = $('#notes', dialog);
  notes.addEventListener('input', () => {
    setSaveState('正在保存…');
    clearTimeout(state.saveTimer);
    state.saveTimer = setTimeout(async () => {
      try {
        await patchBook(book.id, { notes: notes.value }, { silent: true });
        setSaveState(`已保存 ${fmtTime()}`);
      } catch (err) {
        setSaveState('保存失败');
        toast(err.message, true);
      }
    }, 700);
  });

  const favToggle = $('#fav-toggle', dialog);
  favToggle.addEventListener('click', async () => {
    try {
      await patchBook(book.id, { favorite: !book.meta.favorite }, { silent: true });
      favToggle.classList.toggle('is-on', book.meta.favorite);
      favToggle.textContent = book.meta.favorite ? '♥ 已收藏' : '♡ 收藏';
      setSaveState(`已保存 ${fmtTime()}`);
    } catch (err) {
      toast(err.message, true);
    }
  });

  const del = $('#delete-book', dialog);
  if (del) {
    del.addEventListener('click', async () => {
      if (!window.confirm(`确定删除「${book.title}」吗？该操作不可撤销。`)) return;
      try {
        const res = await fetch(`/api/books/${encodeURIComponent(book.id)}`, { method: 'DELETE' });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || '删除失败');
        }
        dialog.close();
        state.selectedId = null;
        await loadLibrary();
        toast('已删除');
      } catch (err) {
        toast(err.message, true);
      }
    });
  }
}

function renderTags(book, dialog) {
  const editor = $('#tag-editor', dialog);
  if (!editor) return;
  const input = $('#tag-input', dialog);
  editor.innerHTML = '';
  (book.meta.tags || []).forEach((t) => {
    const span = document.createElement('span');
    span.className = 'tag';
    span.textContent = t;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.removeTag = t;
    btn.setAttribute('aria-label', '移除标签');
    btn.textContent = '×';
    btn.addEventListener('click', async () => {
      const tags = (book.meta.tags || []).filter((x) => x !== t);
      try {
        await patchBook(book.id, { tags }, { silent: true });
        renderTags(book, dialog);
        setSaveState(`已保存 ${fmtTime()}`);
      } catch (err) {
        toast(err.message, true);
      }
    });
    span.appendChild(btn);
    editor.appendChild(span);
  });
  editor.appendChild(input);
  input.value = '';
  input.focus();
}

/* ---------------------------- 添加书籍 ---------------------------- */

function openAddDialog() {
  const dialog = $('#add');
  const categories = [...new Set((state.library ? state.library.books : []).map((b) => b.category))];
  dialog.innerHTML = `
    <div class="add-card">
      <button class="modal-close" data-close aria-label="关闭">✕</button>
      <h2>添加书籍</h2>
      <p class="sub">用于记录暂存在别处、或尚未放入书库目录的书。</p>
      <form id="add-form" novalidate>
        <div class="field">
          <label for="f-title">书名 *</label>
          <input id="f-title" name="title" maxlength="120" required placeholder="例如：万历十五年" autocomplete="off">
        </div>
        <div class="field-row">
          <div class="field">
            <label for="f-author">作者</label>
            <input id="f-author" name="author" maxlength="80" placeholder="黄仁宇" autocomplete="off">
          </div>
          <div class="field">
            <label for="f-category">分类</label>
            <input id="f-category" name="category" maxlength="40" list="cat-list" placeholder="史学典籍" autocomplete="off">
            <datalist id="cat-list">${categories.map((c) => `<option value="${esc(c)}"></option>`).join('')}</datalist>
          </div>
        </div>
        <div class="field">
          <label for="f-tags">标签</label>
          <input id="f-tags" name="tags" maxlength="120" placeholder="多个标签用逗号分隔，例如：明史, 通识" autocomplete="off">
        </div>
        <div class="field">
          <label for="f-desc">简介</label>
          <textarea id="f-desc" name="description" maxlength="2000" placeholder="一句话描述这本书…"></textarea>
        </div>
        <p class="form-error" id="form-error"></p>
        <div class="form-foot">
          <button type="button" class="btn ghost" data-close>取消</button>
          <button type="submit" class="btn primary">加入书架</button>
        </div>
      </form>
    </div>`;
  $$('[data-close]', dialog).forEach((b) => b.addEventListener('click', () => dialog.close()));
  dialog.onclick = (e) => {
    if (e.target === dialog) dialog.close();
  };

  const form = $('#add-form', dialog);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const title = String(fd.get('title') || '').trim();
    const error = $('#form-error', dialog);
    if (!title) {
      error.textContent = '请填写书名。';
      $('#f-title', dialog).focus();
      return;
    }
    const tags = String(fd.get('tags') || '')
      .split(/[,，、]/)
      .map((t) => t.trim())
      .filter(Boolean);
    const submit = $('button[type="submit"]', dialog);
    submit.disabled = true;
    submit.textContent = '正在添加…';
    try {
      const res = await fetch('/api/books', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          author: fd.get('author'),
          category: fd.get('category'),
          description: fd.get('description'),
          tags,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || '添加失败');
      }
      dialog.close();
      await loadLibrary();
      toast('已加入书架');
    } catch (err) {
      error.textContent = err.message;
      submit.disabled = false;
      submit.textContent = '加入书架';
    }
  });

  if (!dialog.open) dialog.showModal();
  setTimeout(() => $('#f-title', dialog).focus(), 40);
}

/* ---------------------------- 交互 ---------------------------- */

function bindNavigation() {
  $$('.nav-item[data-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.filter = btn.dataset.filter;
      if (location.search) history.replaceState(null, '', location.pathname + location.hash);
      renderSidebar();
      renderContent();
      if (window.innerWidth < 980) window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });
  // 分类按钮为动态渲染，使用委托
  $('#categories').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-filter]');
    if (!btn) return;
    state.filter = btn.dataset.filter;
    if (location.search) history.replaceState(null, '', location.pathname + location.hash);
    renderSidebar();
    renderContent();
  });
}

function bindToolbar() {
  const search = $('#search');
  let timer = null;
  search.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      state.query = search.value;
      renderContent();
    }, 120);
  });

  $('#sort').value = state.sort;
  $('#sort').addEventListener('change', (e) => {
    state.sort = e.target.value;
    localStorage.setItem('moge.sort', state.sort);
    renderContent();
  });

  $$('.view-toggle button').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.view === state.view);
    btn.addEventListener('click', () => {
      state.view = btn.dataset.view;
      localStorage.setItem('moge.view', state.view);
      $$('.view-toggle button').forEach((b) => b.classList.toggle('is-active', b === btn));
      renderContent();
    });
  });

  $('#rescan').addEventListener('click', async () => {
    const btn = $('#rescan');
    const original = btn.textContent;
    btn.disabled = true;
    btn.textContent = '扫描中…';
    try {
      const res = await fetch('/api/scan', { method: 'POST' });
      if (!res.ok) throw new Error('扫描失败');
      state.library = await res.json();
      renderAll();
      toast(`已重新扫描，共 ${state.library.books.length} 本书`);
    } catch (err) {
      toast(err.message, true);
    } finally {
      btn.disabled = false;
      btn.textContent = original;
    }
  });

  $('#add-btn').addEventListener('click', openAddDialog);
}

function bindContent() {
  const content = $('#content');

  content.addEventListener('click', async (e) => {
    const logOpen = e.target.closest('[data-log-open]');
    if (logOpen) {
      openDetail(logOpen.dataset.logOpen);
      return;
    }

    const logStatus = e.target.closest('[data-log-status]');
    if (logStatus) {
      const book = bookById(logStatus.dataset.id);
      if (!book) return;
      const status = logStatus.dataset.logStatus;
      const patch = { status };
      if (status === 'finished') patch.progress = 100;
      try {
        await patchBook(book.id, patch, { silent: true, render: false });
        updateLogRow(book);
        updateLogHint();
      } catch (err) {
        toast(err.message, true);
      }
      return;
    }

    const fav = e.target.closest('[data-fav]');
    if (fav) {
      e.stopPropagation();
      const book = bookById(fav.dataset.fav);
      if (!book) return;
      const next = !book.meta.favorite;
      try {
        await patchBook(book.id, { favorite: next }, { silent: true });
        toast(next ? '已加入收藏' : '已取消收藏');
      } catch (err) {
        toast(err.message, true);
      }
      return;
    }

    const reset = e.target.closest('[data-action="reset"]');
    if (reset) {
      state.filter = 'all';
      state.query = '';
      $('#search').value = '';
      renderSidebar();
      renderContent();
      return;
    }

    const reload = e.target.closest('[data-action="reload"]');
    if (reload) {
      loadLibrary();
      return;
    }

    const card = e.target.closest('.book, .list-row');
    if (card) openDetail(card.dataset.id);
  });

  content.addEventListener('input', (e) => {
    const range = e.target.closest('[data-log-progress]');
    if (range) {
      const label = range.closest('.log-progress').querySelector('[data-log-label]');
      if (label) label.textContent = `${range.value}%`;
      return;
    }

    const notes = e.target.closest('[data-log-notes]');
    if (notes) {
      const id = notes.dataset.logNotes;
      const saved = $(`[data-log-save="${id}"]`);
      if (saved) saved.textContent = '正在保存…';
      clearTimeout(logNoteTimers.get(id));
      logNoteTimers.set(
        id,
        setTimeout(() => {
          logNoteTimers.delete(id);
          flushLogNote(id);
        }, 800)
      );
    }
  });

  content.addEventListener('change', async (e) => {
    const range = e.target.closest('[data-log-progress]');
    if (range) {
      const book = bookById(range.dataset.logProgress);
      if (!book) return;
      const value = Number(range.value);
      const patch = { progress: value };
      if (value >= 100) patch.status = 'finished';
      else if (value > 0 && book.meta.status === 'wishlist') patch.status = 'reading';
      try {
        await patchBook(book.id, patch, { silent: true, render: false });
        updateLogRow(book);
        updateLogHint();
      } catch (err) {
        toast(err.message, true);
      }
      return;
    }

    const notes = e.target.closest('[data-log-notes]');
    if (notes) {
      const id = notes.dataset.logNotes;
      clearTimeout(logNoteTimers.get(id));
      logNoteTimers.delete(id);
      flushLogNote(id);
    }
  });

  content.addEventListener('keydown', (e) => {
    const card = e.target.closest('.book, .list-row');
    if (card && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      openDetail(card.dataset.id);
    }
  });
}

function bindKeyboard() {
  document.addEventListener('keydown', (e) => {
    if (e.key !== '/') return;
    const tag = (document.activeElement && document.activeElement.tagName) || '';
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return;
    if (document.querySelector('dialog[open]')) return;
    e.preventDefault();
    $('#search').focus();
  });
}

let toastTimer = null;
function toast(message, isError = false) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.toggle('error', Boolean(isError));
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

/* ---------------------------- 启动 ---------------------------- */

function renderAll() {
  renderStats();
  renderSidebar();
  renderContent();
  const scanned = state.library && state.library.scannedAt ? new Date(state.library.scannedAt) : null;
  $('#scanned-at').textContent = scanned
    ? `上次扫描 ${scanned.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}`
    : '';
}

$('#sort').value = state.sort;

const initialView = new URLSearchParams(location.search).get('view');
if (['log', 'reading', 'finished', 'wishlist', 'favorite', 'loose'].includes(initialView)) {
  state.filter = initialView;
}

$('#detail').addEventListener('close', () => {
  state.selectedId = null;
  clearTimeout(state.saveTimer);
  if (location.hash.startsWith('#book=')) {
    history.replaceState(null, '', location.pathname + location.search);
  }
});

window.addEventListener('hashchange', () => {
  const id = new URLSearchParams(location.hash.slice(1)).get('book');
  const dialog = $('#detail');
  if (id) {
    if (bookById(id)) openDetail(id);
  } else if (dialog.open) {
    dialog.close();
  }
});

bindNavigation();
bindToolbar();
bindContent();
bindKeyboard();
loadLibrary();

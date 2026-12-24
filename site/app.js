'use strict';

/* 墨阁 · 公开书目站（纯静态，无电子书文件） */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const CATEGORY_ORDER = ['古典名著', '奇幻史诗', '悬疑冒险', '史学典籍', '思想科普', '哲学', '经济理财', '心理成长', '商业智慧'];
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
  catalog: null,
  filter: 'all',
  query: '',
  sort: localStorage.getItem('moge.catalog.sort') || 'title',
  view: localStorage.getItem('moge.catalog.view') || 'grid',
  loading: true,
  error: null,
};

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

function hashString(str) {
  let h = 0;
  for (let i = 0; i < str.length; i += 1) h = (h * 31 + str.charCodeAt(i)) >>> 0;
  return h;
}

function paletteFor(id) {
  return COVER_PALETTE[hashString(id) % COVER_PALETTE.length];
}

function categoryColor(name) {
  return CATEGORY_COLORS[hashString(name || '') % CATEGORY_COLORS.length];
}

function shortCoverTitle(title) {
  if ([...title].length <= 6) return title;
  return title.replace(/（[^）]*）|\([^)]*\)/g, '').trim() || title;
}

function coverTitleClass(title) {
  const len = [...title].length;
  return Math.min(6, Math.max(1, len));
}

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

function bookById(id) {
  return state.catalog ? state.catalog.books.find((b) => b.id === id) || null : null;
}

function categories() {
  const present = [...new Set(state.catalog.books.map((b) => b.category))];
  return present.sort((a, b) => {
    const ia = CATEGORY_ORDER.indexOf(a);
    const ib = CATEGORY_ORDER.indexOf(b);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });
}

function filteredBooks() {
  if (!state.catalog) return [];
  let books = state.catalog.books.slice();
  if (state.filter.startsWith('cat:')) {
    const cat = state.filter.slice(4);
    books = books.filter((b) => b.category === cat);
  }
  const q = state.query.trim().toLowerCase();
  if (q) {
    books = books.filter((b) => {
      const hay = [b.title, b.author, b.category, b.description, ...(b.tags || [])].join('\n').toLowerCase();
      return hay.includes(q);
    });
  }
  const byTitle = (a, b) => a.title.localeCompare(b.title, 'zh');
  if (state.sort === 'category') {
    books.sort((a, b) => {
      const ia = CATEGORY_ORDER.indexOf(a.category);
      const ib = CATEGORY_ORDER.indexOf(b.category);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || byTitle(a, b);
    });
  } else if (state.sort === 'size') {
    books.sort((a, b) => b.size - a.size || byTitle(a, b));
  } else {
    books.sort(byTitle);
  }
  return books;
}

function statsOf(books) {
  const formats = [...new Set(books.flatMap((b) => b.formats || []))].sort();
  return {
    total: books.length,
    categories: [...new Set(books.map((b) => b.category))].length,
    formats,
    size: books.reduce((s, b) => s + (b.size || 0), 0),
    files: books.reduce((s, b) => s + (b.fileCount || 0), 0),
  };
}

/* ---------------------------- 渲染 ---------------------------- */

function renderSidebar() {
  const books = state.catalog.books;
  const stats = statsOf(books);
  $('#c-all').textContent = stats.total;
  $('#foot-size').textContent = fmtSize(stats.size);
  $('#foot-files').textContent = stats.files;

  $('#categories').innerHTML = categories()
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

function renderStats() {
  const books = state.catalog.books;
  const stats = statsOf(books);
  const sizeText = fmtSize(stats.size).split(' ');
  const cards = [
    { label: '藏书', value: stats.total, unit: '册', sub: '全部书目' },
    { label: '分类', value: stats.categories, unit: '类', sub: categories().join(' · ') },
    { label: '格式', value: stats.formats.length, unit: '种', sub: stats.formats.join(' · ') },
    { label: '电子书容量', value: sizeText[0], unit: sizeText[1] || '', sub: '仅统计电子书文件' },
    { label: '文件', value: stats.files, unit: '个', sub: '不含零散资料' },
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

function renderContent() {
  const content = $('#content');
  const titleEl = $('#view-title');
  const subEl = $('#view-sub');

  if (state.loading) {
    titleEl.textContent = '全部藏书';
    subEl.textContent = '正在载入书目…';
    content.innerHTML = `<div class="empty"><div class="seal">阁</div><h3>正在展开书目</h3><p>请稍候。</p></div>`;
    return;
  }

  if (state.error) {
    titleEl.textContent = '书目载入失败';
    subEl.textContent = state.error;
    content.innerHTML = `<div class="empty"><div class="seal">!</div><h3>无法读取书目</h3><p>${esc(state.error)}</p></div>`;
    return;
  }

  const books = filteredBooks();
  let title = '全部藏书';
  if (state.filter.startsWith('cat:')) title = state.filter.slice(4);
  titleEl.textContent = title;
  subEl.textContent = `共 ${books.length} 册 · 公开书目，不含电子书文件`;

  if (!books.length) {
    content.innerHTML = `
      <div class="empty">
        <div class="seal">空</div>
        <h3>没有找到匹配的书目</h3>
        <p>换个关键词试试。</p>
        <p style="margin-top:16px"><button class="btn ghost" data-reset>看看全部藏书</button></p>
      </div>`;
    return;
  }

  content.innerHTML = state.view === 'list' ? renderList(books) : renderGrid(books);
}

function formatBadges(book) {
  const formats = (book.formats || []).slice(0, 2);
  const extra = (book.formats || []).length - formats.length;
  if (!formats.length) return '<span class="badge">仅书目</span>';
  return (
    formats.map((f) => `<span class="badge">${esc(f)}</span>`).join('') +
    (extra > 0 ? `<span class="badge more">+${extra}</span>` : '')
  );
}

function renderGrid(books) {
  return `<div class="grid">${books
    .map(
      (book) => `
      <article class="book" data-id="${esc(book.id)}" tabindex="0" role="button" aria-label="${esc(book.title)}，${esc(book.author)}">
        <div class="cover">${generatedCover(book)}</div>
        <div class="book-info">
          <h3 class="book-title">${esc(book.title)}</h3>
          <p class="book-author">${esc(book.author)}</p>
          <div class="book-meta">
            <div class="badges">${formatBadges(book)}</div>
            <span class="file-count">${book.fileCount || 0} 个文件</span>
          </div>
        </div>
      </article>`
    )
    .join('')}</div>`;
}

function renderList(books) {
  return `
    <div class="list">
      <div class="list-head">
        <span>书名 / 作者</span><span>分类</span><span>格式</span><span>文件</span><span style="text-align:right">容量</span>
      </div>
      ${books
        .map(
          (book) => `
          <div class="list-row" data-id="${esc(book.id)}" tabindex="0" role="button" aria-label="${esc(book.title)}">
            <div class="row-book">
              <div class="thumb" style="--a:${paletteFor(book.id)[0]};--b:${paletteFor(book.id)[1]}">
                <span>${esc([...book.title][0] || '书')}</span>
              </div>
              <div class="row-title">
                <strong>${esc(book.title)}</strong>
                <span>${esc(book.author)}</span>
              </div>
            </div>
            <div class="row-cat">${esc(book.category)}</div>
            <div class="row-formats">${(book.formats || []).join(' / ') || '—'}</div>
            <div class="row-count">${book.fileCount || 0} 个</div>
            <div class="row-size">${fmtSize(book.size)}</div>
          </div>`
        )
        .join('')}
    </div>`;
}

/* ---------------------------- 详情 ---------------------------- */

function detailMarkup(book) {
  const tags = book.tags || [];
  return `
    <button class="modal-close" data-close aria-label="关闭">✕</button>
    <div class="detail">
      <aside class="detail-side">
        <div class="cover">${generatedCover(book)}</div>
        <div class="side-tags">${tags.map((t) => `<span>${esc(t)}</span>`).join('')}</div>
        <div class="side-fileline">
          <div><span>分类</span><b>${esc(book.category)}</b></div>
          <div><span>格式</span><b>${esc((book.formats || []).join(' / ') || '仅书目')}</b></div>
          <div><span>文件</span><b>${book.fileCount || 0} 个</b></div>
          <div><span>容量</span><b>${fmtSize(book.size)}</b></div>
        </div>
      </aside>
      <div class="detail-body">
        <p class="detail-cat">${esc(book.category)}</p>
        <h2>${esc(book.title)}</h2>
        <p class="detail-author">${esc(book.author)}</p>
        <p class="detail-desc">${esc(book.description || '暂无简介。')}</p>

        <div class="block">
          <div class="block-head"><h3 class="block-title">标签</h3><span class="block-note">来自私人书库</span></div>
          <div class="tag-editor">
            ${tags.length ? tags.map((t) => `<span class="tag">${esc(t)}</span>`).join('') : '<span class="block-note">暂无标签</span>'}
          </div>
        </div>

        <div class="block">
          <div class="block-head"><h3 class="block-title">文件构成</h3><span class="block-note">共 ${book.fileCount || 0} 个文件</span></div>
          <div class="tag-editor">
            ${(book.formats || []).length
              ? book.formats.map((f) => `<span class="tag">${esc(f)}</span>`).join('')
              : '<span class="block-note">无电子书文件</span>'}
          </div>
        </div>

        <p class="detail-tip">
          <b>公开书目站</b>：这里只展示书名、作者、简介与格式信息，电子书原文没有上传。
          也不提供下载；完整阅读请使用本地书库。
        </p>
      </div>
    </div>`;
}

function openDetail(id) {
  const book = bookById(id);
  if (!book) return;
  const dialog = $('#detail');
  dialog.innerHTML = detailMarkup(book);
  if (!dialog.open) dialog.showModal();
  $('.detail-body', dialog).scrollTop = 0;
  $('[data-close]', dialog).addEventListener('click', () => dialog.close());
  dialog.onclick = (e) => {
    if (e.target === dialog) dialog.close();
  };
  if (location.hash !== `#book=${encodeURIComponent(id)}`) {
    history.replaceState(null, '', `#book=${encodeURIComponent(id)}`);
  }
}

function openFromHash() {
  const id = new URLSearchParams(location.hash.slice(1)).get('book');
  if (id && bookById(id)) openDetail(id);
}

/* ---------------------------- 交互 ---------------------------- */

function bind() {
  $('#content').addEventListener('click', (e) => {
    if (e.target.closest('[data-reset]')) {
      state.filter = 'all';
      state.query = '';
      $('#search').value = '';
      renderSidebar();
      renderContent();
      return;
    }
    const card = e.target.closest('.book, .list-row');
    if (card) openDetail(card.dataset.id);
  });

  $('#content').addEventListener('keydown', (e) => {
    const card = e.target.closest('.book, .list-row');
    if (card && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      openDetail(card.dataset.id);
    }
  });

  $('#categories').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-filter]');
    if (!btn) return;
    state.filter = btn.dataset.filter;
    renderSidebar();
    renderContent();
  });

  $$('.nav-item[data-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.filter = btn.dataset.filter;
      renderSidebar();
      renderContent();
    });
  });

  let timer = null;
  $('#search').addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      state.query = $('#search').value;
      renderContent();
    }, 120);
  });

  $('#sort').value = state.sort;
  $('#sort').addEventListener('change', (e) => {
    state.sort = e.target.value;
    localStorage.setItem('moge.catalog.sort', state.sort);
    renderContent();
  });

  $$('.view-toggle button').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.view === state.view);
    btn.addEventListener('click', () => {
      state.view = btn.dataset.view;
      localStorage.setItem('moge.catalog.view', state.view);
      $$('.view-toggle button').forEach((b) => b.classList.toggle('is-active', b === btn));
      renderContent();
    });
  });

  document.addEventListener('keydown', (e) => {
    if (e.key !== '/') return;
    const tag = (document.activeElement && document.activeElement.tagName) || '';
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return;
    if (document.querySelector('dialog[open]')) return;
    e.preventDefault();
    $('#search').focus();
  });

  $('#detail').addEventListener('close', () => {
    if (location.hash.startsWith('#book=')) {
      history.replaceState(null, '', location.pathname + location.search);
    }
  });

  window.addEventListener('hashchange', () => {
    const id = new URLSearchParams(location.hash.slice(1)).get('book');
    if (id) {
      if (bookById(id)) openDetail(id);
    } else {
      const dialog = $('#detail');
      if (dialog.open) dialog.close();
    }
  });
}

async function load() {
  try {
    const res = await fetch('data/catalog.json', { cache: 'no-store' });
    if (!res.ok) throw new Error(`catalog ${res.status}`);
    state.catalog = await res.json();
    state.loading = false;
    renderStats();
    renderSidebar();
    renderContent();
    $('#generated-at').textContent = state.catalog.generatedAt ? `书目更新于 ${state.catalog.generatedAt}` : '';
    openFromHash();
  } catch (err) {
    state.loading = false;
    state.error = err.message || '无法载入书目';
    renderContent();
  }
}

bind();
load();

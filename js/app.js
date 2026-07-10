/* js/app.js — Expense & Budget Visualizer
   Covers all tasks 2–14 + optional challenges:
     - Custom categories
     - Monthly summary view
     - Sort by amount / category
     - Highlight spending over limit
     - Dark / light mode toggle
*/

'use strict';

// ─── crypto.randomUUID() polyfill ────────────────────────────────────────────
if (typeof crypto === 'undefined' || typeof crypto.randomUUID !== 'function') {
  const _crypto = typeof crypto !== 'undefined' ? crypto : {};
  _crypto.randomUUID = function () {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  };
  if (typeof window !== 'undefined' && typeof window.crypto === 'undefined') {
    window.crypto = _crypto;
  }
}

// ─── StorageWriteError ───────────────────────────────────────────────────────
class StorageWriteError extends Error {
  constructor(message, cause) {
    super(message);
    this.name = 'StorageWriteError';
    if (cause !== undefined) this.cause = cause;
  }
}

// ─── StorageManager ──────────────────────────────────────────────────────────
const StorageManager = (function () {
  const STORAGE_KEY = 'expense_transactions';
  let _transactions = [];

  function _isValidTransaction(t) {
    if (t === null || typeof t !== 'object' || Array.isArray(t)) return false;
    if (typeof t.id !== 'string' || t.id.trim() === '') return false;
    if (typeof t.itemName !== 'string' || t.itemName.trim() === '') return false;
    if (typeof t.amount !== 'number' || !isFinite(t.amount) || t.amount < 0) return false;
    if (typeof t.category !== 'string' || t.category === '') return false;
    if (typeof t.createdAt !== 'string' || t.createdAt === '') return false;
    return true;
  }

  return {
    STORAGE_KEY,

    load() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw === null) { _transactions = []; return _transactions; }
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) { _transactions = []; return _transactions; }
        for (const item of parsed) {
          if (!_isValidTransaction(item)) { _transactions = []; return _transactions; }
        }
        _transactions = parsed;
        return _transactions;
      } catch (_err) {
        _transactions = [];
        return _transactions;
      }
    },

    _persist(transactions) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(transactions));
      } catch (err) {
        throw new StorageWriteError('Failed to write transactions to localStorage.', err);
      }
    },

    add(transaction) {
      const next = [..._transactions, transaction];
      this._persist(next);
      _transactions = next;
      return _transactions;
    },

    remove(id) {
      const next = _transactions.filter((t) => t.id !== id);
      this._persist(next);
      _transactions = next;
      return _transactions;
    },

    getAll() {
      return _transactions;
    },
  };
})();

// ─── Custom Categories ────────────────────────────────────────────────────────
const CUSTOM_CAT_KEY = 'expense_custom_categories';

function loadCustomCategories() {
  try {
    const raw = localStorage.getItem(CUSTOM_CAT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(c => typeof c === 'string' && c.trim()) : [];
  } catch (_) { return []; }
}

function saveCustomCategories(cats) {
  try { localStorage.setItem(CUSTOM_CAT_KEY, JSON.stringify(cats)); } catch (_) {}
}

let customCategories = loadCustomCategories();

// ─── Validator ───────────────────────────────────────────────────────────────
const Validator = (function () {
  const AMOUNT_MAX = 999_999_999.99;
  const AMOUNT_MIN = 0.01;

  function isValidItemName(raw) {
    if (typeof raw !== 'string') return false;
    const trimmed = raw.trim();
    return trimmed.length > 0 && trimmed.length <= 100;
  }

  function isValidAmount(raw) {
    if (typeof raw !== 'string') return false;
    const trimmed = raw.trim();
    if (trimmed === '') return false;
    const value = Number(trimmed);
    if (!isFinite(value) || isNaN(value)) return false;
    return value >= AMOUNT_MIN && value <= AMOUNT_MAX;
  }

  function isValidCategory(raw) {
    if (typeof raw !== 'string') return false;
    return raw.trim().length > 0;
  }

  return {
    isValidItemName,
    isValidAmount,
    isValidCategory,

    validate(fields) {
      const errors = {};

      if (!isValidItemName(fields.itemName)) {
        errors.itemName = (fields.itemName == null || fields.itemName.trim() === '')
          ? 'Item name is required.'
          : 'Item name must be 100 characters or fewer.';
      }

      if (!isValidAmount(fields.amount)) {
        const trimmed = typeof fields.amount === 'string' ? fields.amount.trim() : '';
        if (trimmed === '') {
          errors.amount = 'Amount is required.';
        } else if (isNaN(Number(trimmed)) || !isFinite(Number(trimmed))) {
          errors.amount = 'Amount must be a valid number.';
        } else {
          errors.amount = `Amount must be between ${AMOUNT_MIN} and ${AMOUNT_MAX.toLocaleString()}.`;
        }
      }

      if (!isValidCategory(fields.category)) {
        errors.category = 'Category is required.';
      }

      if (Object.keys(errors).length > 0) return { valid: false, errors };

      const transaction = {
        id: crypto.randomUUID(),
        itemName: fields.itemName.trim(),
        amount: parseFloat(fields.amount),
        category: fields.category,
        createdAt: new Date().toISOString(),
      };

      return { valid: true, transaction };
    },
  };
})();

// ─── calculateBalance ────────────────────────────────────────────────────────
function calculateBalance(transactions) {
  if (!Array.isArray(transactions) || transactions.length === 0) return 0;
  const sum = transactions.reduce((acc, t) => acc + t.amount, 0);
  return Math.round(sum * 100) / 100;
}

// ─── Chart helpers ───────────────────────────────────────────────────────────
const CATEGORY_COLORS = [
  '#6366f1', '#8b5cf6', '#ec4899', '#f59e0b',
  '#10b981', '#3b82f6', '#ef4444', '#14b8a6',
  '#f97316', '#a855f7'
];
const CATEGORY_EMOJIS = {
  Food: '🍔', Transport: '🚌', Fun: '🎉',
  Uncategorized: '❓'
};
const categoryColorMap = new Map();
let colorIndex = 0;

function getColor(category) {
  if (!categoryColorMap.has(category)) {
    categoryColorMap.set(category, CATEGORY_COLORS[colorIndex % CATEGORY_COLORS.length]);
    colorIndex++;
  }
  return categoryColorMap.get(category);
}

function getCategoryEmoji(cat) {
  return CATEGORY_EMOJIS[cat] || '📦';
}

function aggregateByCategory(transactions) {
  const map = {};
  for (const t of transactions) {
    const key = t.category || 'Uncategorized';
    map[key] = (map[key] || 0) + t.amount;
  }
  const labels = Object.keys(map);
  const data   = labels.map(l => Math.round(map[l] * 100) / 100);
  const colors = labels.map(l => getColor(l));
  return { labels, data, colors };
}

// ─── Chart.js integration ────────────────────────────────────────────────────
let chartInstance = null;

function initChart() {
  const canvas = document.getElementById('spending-chart');
  if (!canvas) return;
  try {
    chartInstance = new Chart(canvas, {
      type: 'pie',
      data: {
        labels: [],
        datasets: [{
          data: [],
          backgroundColor: [],
          borderColor: 'transparent',
          hoverOffset: 8,
        }]
      },
      options: {
        animation: { duration: 400 },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: function (ctx) {
                const total = ctx.dataset.data.reduce((a, b) => a + b, 0);
                const pct   = total > 0 ? ((ctx.parsed / total) * 100).toFixed(1) : 0;
                return ` ${ctx.label}: Rp ${ctx.parsed.toLocaleString('id-ID', { minimumFractionDigits: 2 })} (${pct}%)`;
              }
            }
          }
        },
        responsive: true,
        maintainAspectRatio: true,
      }
    });
  } catch (err) {
    chartInstance = null;
  }
}

// ─── Renderer ────────────────────────────────────────────────────────────────
const Renderer = {

  renderBalance(transactions) {
    const el     = document.getElementById('balance-amount');
    const countEl = document.getElementById('balance-count');
    if (!el) return;
    const balance = calculateBalance(transactions);
    el.textContent = balance.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    el.classList.remove('balance-pop');
    void el.offsetWidth; // reflow to restart animation
    el.classList.add('balance-pop');
    if (countEl) {
      const n = transactions.length;
      countEl.textContent = `${n} transaction${n !== 1 ? 's' : ''}`;
    }
    this._renderLimitIndicator(balance);
  },

  _renderLimitIndicator(balance) {
    const limitEl = document.getElementById('limit-indicator');
    const limitInput = document.getElementById('spending-limit');
    if (!limitEl || !limitInput) return;
    const limit = parseFloat(limitInput.value);
    if (!limit || isNaN(limit) || limit <= 0) { limitEl.hidden = true; return; }
    limitEl.hidden = false;
    const over = balance > limit;
    limitEl.classList.toggle('over-limit', over);
    limitEl.textContent = over
      ? `⚠️ Over limit by Rp ${(balance - limit).toLocaleString('id-ID', { minimumFractionDigits: 2 })}`
      : `✅ Rp ${(limit - balance).toLocaleString('id-ID', { minimumFractionDigits: 2 })} remaining`;
  },

  renderList(transactions, sortOrder) {
    const ul      = document.getElementById('transaction-list');
    const emptyLi = document.getElementById('empty-state');
    if (!ul) return;

    // Remove all real items (keep #empty-state)
    ul.querySelectorAll('.transaction-item').forEach(el => el.remove());

    if (transactions.length === 0) {
      if (emptyLi) emptyLi.hidden = false;
      return;
    }
    if (emptyLi) emptyLi.hidden = true;

    const sorted = this._sort([...transactions], sortOrder || 'newest');
    const limit  = parseFloat((document.getElementById('spending-limit') || {}).value || 0);

    for (const t of sorted) {
      const li = document.createElement('li');
      li.className = 'transaction-item';
      li.setAttribute('data-id', t.id);

      const date = new Date(t.createdAt);
      const dateStr = date.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
      const timeStr = date.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
      const color   = getColor(t.category);
      const emoji   = getCategoryEmoji(t.category);
      const overLimit = limit > 0 && t.amount > limit;
      if (overLimit) li.classList.add('over-limit-item');

      li.innerHTML = `
        <div class="cat-badge" style="background:${color}22;color:${color};" title="${t.category}">
          ${emoji}
        </div>
        <div class="transaction-info">
          <div class="transaction-name" title="${escapeHTML(t.itemName)}">${escapeHTML(t.itemName)}</div>
          <div class="transaction-meta">${escapeHTML(t.category)} &bull; ${dateStr} ${timeStr}</div>
        </div>
        <div class="transaction-amount">
          Rp ${t.amount.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        </div>
        <button
          class="delete-btn"
          data-delete-id="${t.id}"
          aria-label="Delete ${escapeHTML(t.itemName)}"
          title="Delete transaction"
        >✕</button>
      `;
      ul.appendChild(li);
    }
  },

  _sort(arr, order) {
    switch (order) {
      case 'newest':      return arr.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      case 'oldest':      return arr.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
      case 'amount-desc': return arr.sort((a, b) => b.amount - a.amount);
      case 'amount-asc':  return arr.sort((a, b) => a.amount - b.amount);
      case 'category':    return arr.sort((a, b) => a.category.localeCompare(b.category));
      default:            return arr;
    }
  },

  renderChart(transactions) {
    const emptyMsg = document.getElementById('chart-empty');
    const fallback = document.getElementById('chart-fallback');

    if (transactions.length === 0) {
      if (emptyMsg) emptyMsg.style.display = 'flex';
      if (chartInstance) {
        chartInstance.data.labels = [];
        chartInstance.data.datasets[0].data = [];
        chartInstance.data.datasets[0].backgroundColor = [];
        chartInstance.update();
      }
      this._renderLegend([]);
      return;
    }

    if (emptyMsg) emptyMsg.style.display = 'none';

    const { labels, data, colors } = aggregateByCategory(transactions);

    if (!chartInstance) {
      // Show text fallback
      if (fallback) {
        fallback.hidden = false;
        const list = document.getElementById('chart-fallback-list');
        if (list) {
          list.innerHTML = labels.map((l, i) =>
            `<li><span>${escapeHTML(l)}</span><strong>Rp ${data[i].toLocaleString('id-ID', { minimumFractionDigits: 2 })}</strong></li>`
          ).join('');
        }
      }
      return;
    }

    if (fallback) fallback.hidden = true;

    chartInstance.data.labels = labels;
    chartInstance.data.datasets[0].data   = data;
    chartInstance.data.datasets[0].backgroundColor = colors;
    chartInstance.update();

    this._renderLegend(labels);
  },

  _renderLegend(labels) {
    const legendEl = document.getElementById('chart-legend');
    if (!legendEl) return;
    legendEl.innerHTML = labels.map(l =>
      `<div class="legend-item">
        <span class="legend-dot" style="background:${getColor(l)}"></span>
        <span>${escapeHTML(l)}</span>
      </div>`
    ).join('');
  },

  showValidationErrors(errors) {
    const nameInput = document.getElementById('item-name');
    const amtInput  = document.getElementById('amount');
    const catInput  = document.getElementById('category');

    if (errors.itemName) {
      document.getElementById('item-name-error').textContent = errors.itemName;
      if (nameInput) nameInput.classList.add('input-error');
    }
    if (errors.amount) {
      document.getElementById('amount-error').textContent = errors.amount;
      if (amtInput) amtInput.classList.add('input-error');
    }
    if (errors.category) {
      document.getElementById('category-error').textContent = errors.category;
      if (catInput) catInput.classList.add('input-error');
    }
  },

  clearValidationErrors() {
    ['item-name-error', 'amount-error', 'category-error'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.textContent = '';
    });
    ['item-name', 'amount', 'category'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.classList.remove('input-error');
    });
  },

  clearForm() {
    const form = document.getElementById('transaction-form');
    if (form) form.reset();
    this.clearValidationErrors();
    const counter = document.getElementById('char-counter');
    if (counter) { counter.textContent = '0 / 100'; counter.hidden = true; }
  },

  showError(message) {
    const banner = document.getElementById('error-banner');
    const msgEl  = document.getElementById('error-message');
    if (!banner || !msgEl) return;
    msgEl.textContent = message;
    banner.hidden = false;
  },

  clearError() {
    const banner = document.getElementById('error-banner');
    if (banner) banner.hidden = true;
  },

  render(transactions, sortOrder) {
    this.renderBalance(transactions);
    this.renderList(transactions, sortOrder);
    this.renderChart(transactions);
  },

  // ── Optional: Monthly Summary ──────────────────────────────────────────────
  renderMonthlySummary(transactions) {
    const grid = document.getElementById('monthly-summary-grid');
    if (!grid) return;

    const monthMap = {};
    for (const t of transactions) {
      const d   = new Date(t.createdAt);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      if (!monthMap[key]) monthMap[key] = { total: 0, count: 0 };
      monthMap[key].total += t.amount;
      monthMap[key].count++;
    }

    const keys = Object.keys(monthMap).sort((a, b) => b.localeCompare(a));
    if (keys.length === 0) {
      grid.innerHTML = '<p style="color:var(--text-muted);font-size:0.9rem">No transactions yet.</p>';
      return;
    }

    grid.innerHTML = keys.map(key => {
      const [year, month] = key.split('-');
      const label = new Date(parseInt(year), parseInt(month) - 1, 1)
        .toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
      const { total, count } = monthMap[key];
      return `
        <div class="month-card">
          <div class="month-name">${label}</div>
          <div class="month-total">Rp ${total.toLocaleString('id-ID', { minimumFractionDigits: 2 })}</div>
          <div class="month-count">${count} transaction${count !== 1 ? 's' : ''}</div>
        </div>
      `;
    }).join('');
  },

  // ── Populate category <select> with custom categories ─────────────────────
  populateCategorySelect() {
    const sel = document.getElementById('category');
    if (!sel) return;
    // Remove any previously added custom options (after index 4)
    while (sel.options.length > 4) sel.remove(4);
    for (const cat of customCategories) {
      const opt = document.createElement('option');
      opt.value = cat;
      opt.textContent = `📦 ${cat}`;
      sel.appendChild(opt);
    }
  },
};

// ─── Helpers ─────────────────────────────────────────────────────────────────
function escapeHTML(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isLocalStorageAvailable() {
  try {
    const key = '__test__';
    localStorage.setItem(key, '1');
    localStorage.removeItem(key);
    return true;
  } catch (_) { return false; }
}

// ─── Coordination IIFE ───────────────────────────────────────────────────────
(function () {

  // ── 1. Browser compatibility check ────────────────────────────────────────
  if (!isLocalStorageAvailable()) {
    Renderer.showError(
      'Your browser does not support localStorage. ' +
      'Please switch to a modern browser (Chrome, Firefox, Edge, or Safari) to use this app.'
    );
  }

  // ── 2. Init Chart ─────────────────────────────────────────────────────────
  if (typeof Chart !== 'undefined') {
    initChart();
  } else {
    const fallback = document.getElementById('chart-fallback');
    if (fallback) fallback.hidden = false;
  }

  // ── 3. Load data & render ─────────────────────────────────────────────────
  let transactions = StorageManager.load();
  let currentSort  = 'newest';
  Renderer.populateCategorySelect();
  Renderer.render(transactions, currentSort);

  // ── 4. Theme toggle ───────────────────────────────────────────────────────
  const savedTheme = localStorage.getItem('expense_theme') || 'dark';
  document.documentElement.setAttribute('data-theme', savedTheme);
  const themeIcon = document.getElementById('theme-icon');
  if (themeIcon) themeIcon.textContent = savedTheme === 'dark' ? '🌙' : '☀️';

  const themeBtn = document.getElementById('theme-toggle');
  if (themeBtn) {
    themeBtn.addEventListener('click', () => {
      const cur  = document.documentElement.getAttribute('data-theme');
      const next = cur === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      if (themeIcon) themeIcon.textContent = next === 'dark' ? '🌙' : '☀️';
      try { localStorage.setItem('expense_theme', next); } catch (_) {}
    });
  }

  // ── 5. Char counter on item-name ──────────────────────────────────────────
  const nameInput = document.getElementById('item-name');
  const counter   = document.getElementById('char-counter');
  if (nameInput && counter) {
    nameInput.addEventListener('focus', () => { counter.hidden = false; });
    nameInput.addEventListener('blur',  () => { counter.hidden = true;  });
    nameInput.addEventListener('input', () => {
      const len = nameInput.value.length;
      counter.textContent = `${len} / 100`;
      counter.classList.toggle('near-limit', len >= 80 && len < 100);
      counter.classList.toggle('at-limit',   len >= 100);
    });
  }

  // ── 6. Form submit ────────────────────────────────────────────────────────
  const form = document.getElementById('transaction-form');
  if (form) {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      Renderer.clearValidationErrors();

      const fields = {
        itemName: (document.getElementById('item-name') || {}).value || '',
        amount:   (document.getElementById('amount')    || {}).value || '',
        category: (document.getElementById('category')  || {}).value || '',
      };

      const result = Validator.validate(fields);
      if (!result.valid) {
        Renderer.showValidationErrors(result.errors);
        return;
      }

      Renderer.clearForm();
      try {
        transactions = StorageManager.add(result.transaction);
        Renderer.render(transactions, currentSort);
        Renderer.clearError();
      } catch (err) {
        Renderer.showError('Could not save transaction. Storage may be full.');
      }
    });
  }

  // ── 7. Delete (event delegation) ─────────────────────────────────────────
  const list = document.getElementById('transaction-list');
  if (list) {
    list.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-delete-id]');
      if (!btn) return;
      if (!confirm('Delete this transaction?')) return;
      const id = btn.dataset.deleteId;
      try {
        transactions = StorageManager.remove(id);
        Renderer.render(transactions, currentSort);
        Renderer.clearError();
      } catch (err) {
        Renderer.showError('Could not delete transaction. Please try again.');
      }
    });
  }

  // ── 8. Error banner close button ──────────────────────────────────────────
  const errClose = document.getElementById('error-close');
  if (errClose) errClose.addEventListener('click', () => Renderer.clearError());

  // ── 9. Sort select ────────────────────────────────────────────────────────
  const sortSel = document.getElementById('sort-select');
  if (sortSel) {
    sortSel.addEventListener('change', () => {
      currentSort = sortSel.value;
      Renderer.render(transactions, currentSort);
    });
  }

  // ── 10. Spending limit input ──────────────────────────────────────────────
  const limitInput = document.getElementById('spending-limit');
  if (limitInput) {
    // Persist limit
    const savedLimit = localStorage.getItem('expense_limit');
    if (savedLimit) limitInput.value = savedLimit;

    limitInput.addEventListener('input', () => {
      try { localStorage.setItem('expense_limit', limitInput.value); } catch (_) {}
      Renderer.renderBalance(transactions);
      Renderer.renderList(transactions, currentSort);
    });
  }

  // ── 11. Monthly summary ───────────────────────────────────────────────────
  const showMonthly  = document.getElementById('show-monthly-btn');
  const monthSection = document.getElementById('monthly-summary-section');
  const closeMonthly = document.getElementById('close-monthly');

  if (showMonthly && monthSection) {
    showMonthly.addEventListener('click', () => {
      monthSection.hidden = false;
      Renderer.renderMonthlySummary(transactions);
      monthSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }
  if (closeMonthly && monthSection) {
    closeMonthly.addEventListener('click', () => { monthSection.hidden = true; });
  }

  // ── 12. Custom category ───────────────────────────────────────────────────
  const addCatBtn     = document.getElementById('add-category-btn');
  const customCatGrp  = document.getElementById('custom-category-group');
  const saveCatBtn    = document.getElementById('save-category-btn');
  const customCatInput = document.getElementById('custom-category-input');

  if (addCatBtn && customCatGrp) {
    addCatBtn.addEventListener('click', () => {
      customCatGrp.hidden = !customCatGrp.hidden;
      if (!customCatGrp.hidden && customCatInput) customCatInput.focus();
    });
  }

  if (saveCatBtn && customCatInput) {
    saveCatBtn.addEventListener('click', () => {
      const name = customCatInput.value.trim();
      if (!name) { customCatInput.focus(); return; }

      const allCats = ['Food', 'Transport', 'Fun', ...customCategories];
      if (allCats.some(c => c.toLowerCase() === name.toLowerCase())) {
        alert(`Category "${name}" already exists.`);
        return;
      }

      customCategories.push(name);
      saveCustomCategories(customCategories);
      Renderer.populateCategorySelect();

      // Pre-select the new category
      const sel = document.getElementById('category');
      if (sel) sel.value = name;

      customCatInput.value = '';
      if (customCatGrp) customCatGrp.hidden = true;
    });

    // Save on Enter
    customCatInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); saveCatBtn.click(); }
    });
  }

})();

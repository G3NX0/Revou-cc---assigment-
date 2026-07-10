# Design Document: Expense & Budget Visualizer

## Overview

The Expense & Budget Visualizer is a single-page, client-side web application delivered as three static files: `index.html`, `css/style.css`, and `js/app.js`. There is no build step, no server, and no framework — the app opens directly in a browser.

The application lets users log spending transactions (item name, amount, category), review a scrollable history list, see a running total balance, and understand spending patterns through a Chart.js pie chart. All data persists in `localStorage` so sessions survive page refreshes and browser restarts.

The design centres on three cohesive JavaScript modules — `StorageManager`, `Validator`, and `Renderer` — that collaborate through a thin coordination layer. Each module has a single well-defined responsibility, making the system easy to test and extend.

### Key Design Decisions

- **No framework**: Vanilla JS keeps the dependency surface minimal and avoids transpilation. The application fits well within the complexity ceiling where frameworks add overhead without benefit.
- **Module pattern via IIFE / ES module objects**: Encapsulation without bundlers. Each module is a plain object exported from a top-level `const`.
- **Immutable-in-place state**: The in-memory transaction array is the single source of truth. All mutations go through `StorageManager`, which syncs to `localStorage` after every change.
- **Chart.js update, not re-create**: The Chart instance is created once on load and updated with new data on each mutation, avoiding expensive teardown/rebuild cycles.
- **Virtual scroll not required up to 10,000 transactions**: DOM rendering of 10,000 `<li>` elements fits within the 2-second budget on modern hardware. A CSS `overflow-y: auto` list with `contain: strict` provides adequate performance.

---

## Architecture

```mermaid
graph TD
    subgraph Browser
        HTML[index.html]
        CSS[css/style.css]
        JS[js/app.js]
        LS[(localStorage)]
        ChartJS[Chart.js CDN / local]
    end

    HTML -->|loads| CSS
    HTML -->|loads| JS
    HTML -->|loads| ChartJS

    subgraph app.js
        Init[Initialisation]
        SM[StorageManager]
        V[Validator]
        R[Renderer]
        State[In-Memory State\ntransactions: Transaction[]]
    end

    Init -->|reads| SM
    SM -->|reads / writes| LS
    SM -->|returns transactions| State
    Init -->|passes transactions| R
    R -->|renders DOM| HTML
    HTML -->|form submit event| V
    V -->|valid transaction| SM
    SM -->|updates| State
    State -->|triggers| R
    HTML -->|delete event| SM
    SM -->|updates| State
```

### Data Flow

1. **Page load** → `Init` calls `StorageManager.load()` → populates `State` → `Renderer.render(State)` draws all UI elements.
2. **Add transaction** → form `submit` event → `Validator.validate(formData)` → on success: `StorageManager.add(transaction)` mutates `State` + writes `localStorage` → `Renderer.render(State)` updates DOM.
3. **Delete transaction** → delete button click → confirmation prompt → `StorageManager.remove(id)` mutates `State` + writes `localStorage` → `Renderer.render(State)` updates DOM.

All three UI update paths converge on a single `Renderer.render(State)` call, ensuring the balance, list, and chart are always in sync.

---

## Components and Interfaces

### StorageManager

Owns all `localStorage` I/O and maintains the canonical in-memory array.

```js
const StorageManager = {
  STORAGE_KEY: 'expense_transactions',

  /** Load transactions from localStorage. Returns [] on any failure. */
  load(): Transaction[],

  /** Append a transaction; persist; return updated array. Throws StorageWriteError on failure. */
  add(transaction: Transaction): Transaction[],

  /** Remove transaction by id; persist; return updated array. Throws StorageWriteError on failure. */
  remove(id: string): Transaction[],

  /** Internal: serialise and write to localStorage. */
  _persist(transactions: Transaction[]): void,
}
```

**Error contract**: `load()` never throws — it catches all errors and returns `[]`. `add()` and `remove()` throw a `StorageWriteError` that the coordination layer catches and surfaces via `Renderer.showError()`.

### Validator

Pure validation logic with no DOM side-effects. Returns a structured result object.

```js
const Validator = {
  /**
   * Validates raw form field values.
   * Returns { valid: true, transaction: Transaction }
   *      or { valid: false, errors: { itemName?, amount?, category? } }
   */
  validate(fields: { itemName: string, amount: string, category: string }): ValidationResult,

  /** True if amount string represents a number in [0.01, 999_999_999.99]. */
  isValidAmount(raw: string): boolean,

  /** True if itemName is non-empty after trim and ≤ 100 characters. */
  isValidItemName(raw: string): boolean,

  /** True if category is one of the allowed values (or non-empty string for extensibility). */
  isValidCategory(raw: string): boolean,
}
```

`Validator` produces no DOM mutations — error display is the Renderer's responsibility.

### Renderer

Owns all DOM reads and writes. Accepts the current state and rebuilds the relevant portions of the page.

```js
const Renderer = {
  /**
   * Full re-render: list, balance, chart.
   * Called after every state mutation.
   */
  render(transactions: Transaction[]): void,

  /** Update only the transaction list <ul>. */
  renderList(transactions: Transaction[]): void,

  /** Recalculate and update the balance display. */
  renderBalance(transactions: Transaction[]): void,

  /** Update Chart.js dataset or show fallback. */
  renderChart(transactions: Transaction[]): void,

  /** Show inline field-level validation errors. */
  showValidationErrors(errors: ValidationErrors): void,

  /** Clear all inline validation errors and reset form. */
  clearForm(): void,

  /** Show a global error banner (storage failure, Chart.js failure). */
  showError(message: string): void,

  /** Dismiss the global error banner. */
  clearError(): void,
}
```

### Coordination Layer (top-level IIFE in app.js)

Wires events to modules. Contains no business logic.

```js
(function () {
  // 1. Initialise
  const transactions = StorageManager.load();
  Renderer.render(transactions);

  // 2. Form submit
  document.getElementById('transaction-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const result = Validator.validate(getFormValues());
    if (!result.valid) {
      Renderer.showValidationErrors(result.errors);
      return;
    }
    Renderer.clearForm();
    try {
      const updated = StorageManager.add(result.transaction);
      Renderer.render(updated);
    } catch (err) {
      Renderer.showError('Could not save transaction. Storage may be full.');
    }
  });

  // 3. Delete (event delegation on list container)
  document.getElementById('transaction-list').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-delete-id]');
    if (!btn) return;
    if (!confirm('Delete this transaction?')) return;
    const id = btn.dataset.deleteId;
    try {
      const updated = StorageManager.remove(id);
      Renderer.render(updated);
    } catch (err) {
      Renderer.showError('Could not delete transaction. Please try again.');
    }
  });
})();
```

### Chart.js Integration

The Chart instance is created once at page load and stored in a module-level variable. On every `renderChart()` call the data arrays are replaced and `chart.update()` is called — this avoids the cost of destroying and recreating the canvas context.

```js
// Created once
let chartInstance = null;

function initChart(canvas) {
  chartInstance = new Chart(canvas, {
    type: 'pie',
    data: { labels: [], datasets: [{ data: [], backgroundColor: [] }] },
    options: { animation: { duration: 300 } },
  });
}

function renderChart(transactions) {
  if (!chartInstance) return renderChartFallback(transactions);
  const { labels, data, colors } = aggregateByCategory(transactions);
  chartInstance.data.labels = labels;
  chartInstance.data.datasets[0].data = data;
  chartInstance.data.datasets[0].backgroundColor = colors;
  chartInstance.update();
}
```

**Color stability**: Category-to-color mapping is maintained in a `Map<string, string>` that is populated lazily as new categories are first seen. Colors are drawn from a fixed palette array by index; the map persists for the lifetime of the page session.

```js
const CATEGORY_COLORS = ['#FF6384', '#36A2EB', '#FFCE56', '#4BC0C0', '#9966FF', '#FF9F40'];
const categoryColorMap = new Map(); // category → hex color
let colorIndex = 0;

function getColor(category) {
  if (!categoryColorMap.has(category)) {
    categoryColorMap.set(category, CATEGORY_COLORS[colorIndex % CATEGORY_COLORS.length]);
    colorIndex++;
  }
  return categoryColorMap.get(category);
}
```

---

## Data Models

### Transaction Object

```js
/**
 * @typedef {Object} Transaction
 * @property {string}  id        - UUID v4 generated at creation time (crypto.randomUUID())
 * @property {string}  itemName  - Non-empty, max 100 characters
 * @property {number}  amount    - Float, range [0.01, 999_999_999.99]
 * @property {string}  category  - 'Food' | 'Transport' | 'Fun' | 'Uncategorized'
 * @property {string}  createdAt - ISO 8601 timestamp (new Date().toISOString())
 */
```

**Example**:
```json
{
  "id": "a3f1c2d4-5678-4abc-bdef-0123456789ab",
  "itemName": "Coffee",
  "amount": 4.50,
  "category": "Food",
  "createdAt": "2024-11-15T09:30:00.000Z"
}
```

### localStorage Format

- **Key**: `expense_transactions`
- **Value**: JSON-serialised array of Transaction objects

```json
[
  { "id": "...", "itemName": "Coffee", "amount": 4.50, "category": "Food", "createdAt": "..." },
  { "id": "...", "itemName": "Bus ticket", "amount": 2.20, "category": "Transport", "createdAt": "..." }
]
```

**Parsing guard**: On `load()`, the parsed value is validated to be an array and each element is checked for the required `id`, `itemName`, `amount`, and `category` fields. Any malformed value causes `load()` to return `[]`.

### ValidationResult

```js
/**
 * @typedef {Object} ValidationResult
 * @property {boolean}     valid
 * @property {Transaction} [transaction]  - Present when valid === true
 * @property {Object}      [errors]       - Present when valid === false
 * @property {string}      [errors.itemName]
 * @property {string}      [errors.amount]
 * @property {string}      [errors.category]
 */
```

---

## UI Component Layout

### High-Level Layout

```
┌─────────────────────────────────────┐
│           TOTAL BALANCE             │  ← #balance-display (sticky top)
│              $0.00                  │
├─────────────────────────────────────┤
│         INPUT FORM                  │  ← #transaction-form
│  [Item Name        ] [Amount   ]    │
│  [Category ▼      ] [  ADD     ]    │
│  (inline errors if any)             │
├─────────────────────────────────────┤
│         PIE CHART                   │  ← #chart-container
│    (Chart.js canvas / fallback)     │
├─────────────────────────────────────┤
│       TRANSACTION LIST              │  ← #transaction-list (scrollable)
│  • Coffee     $4.50   Food   [×]    │
│  • Bus        $2.20   Transp [×]    │
│  …                                  │
└─────────────────────────────────────┘
```

### Responsive Behaviour

- **≥ 768px (tablet/desktop)**: Form and chart sit side-by-side in a two-column CSS Grid; transaction list spans full width below.
- **< 768px (mobile)**: Single-column stack — balance → form → chart → list.
- All elements use `box-sizing: border-box` and fluid widths (`max-width: 100%`).
- The `#transaction-list` container has a fixed `max-height` (e.g., `400px`) with `overflow-y: auto` and CSS `contain: strict` for scroll performance.

### Low-Level Component Details

#### Balance Display (`#balance-display`)
- `<div id="balance-display">` at the top of `<main>`
- Contains a `<span id="balance-amount">` updated via `textContent`
- Always shows 2 decimal places: `amount.toFixed(2)`

#### Input Form (`#transaction-form`)
- `<form id="transaction-form" novalidate>` — native validation suppressed; custom validation handles it
- `<input type="text" id="item-name" maxlength="100">` with associated `<span class="field-error" id="item-name-error">`
- `<input type="number" id="amount" min="0.01" max="999999999.99" step="0.01">` with `<span class="field-error" id="amount-error">`
- `<select id="category">` with `<option>` for Food, Transport, Fun
- `<button type="submit">Add</button>` with minimum 44×44px tap target
- Character counter `<span id="char-counter">` shown when `item-name` is focused

#### Transaction List (`#transaction-list`)
- `<ul id="transaction-list" role="list">` with `overflow-y: auto; max-height: 400px; contain: strict`
- Each item: `<li data-id="{id}">…<button data-delete-id="{id}" aria-label="Delete {itemName}">×</button></li>`
- Empty-state `<li id="empty-state">No transactions yet.</li>` toggled via CSS class

#### Chart Container (`#chart-container`)
- `<div id="chart-container">` with `<canvas id="spending-chart">` inside
- Fallback `<div id="chart-fallback" hidden>` shown when Chart.js fails

#### Error Banner (`#error-banner`)
- `<div id="error-banner" role="alert" hidden>` — screen-reader accessible via `role="alert"`
- Displayed for storage errors and Chart.js initialisation failures

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property Reflection

Before listing the final properties I reviewed the prework for redundancy:

- 6.1 (add persists to storage) and 6.2 (delete persists to storage) are both about localStorage round-trip correctness after mutation. They can be combined with 6.3 (load restores state) into a single **persistence round-trip** property that covers all mutation types.
- 1.2 (valid transaction created) and 3.3 (deleted transaction removed) are both about array membership changes. However, they test opposite directions and are not redundant — both are retained but phrased to complement each other.
- 5.1 (chart proportions) and 5.4 (color stability) are independent properties covering different invariants — both retained.
- 4.2 (balance sum) is a pure mathematical property independent from list membership — retained.
- 2.1 (render shows fields) and 3.1 (render shows delete control) are both rendering completeness checks. They can be combined into one **render completeness** property.
- 1.3 (empty fields rejected) and 1.4 (invalid amount rejected) both test the Validator rejection path. They can be combined into one **validator rejects invalid input** property.

After reflection, 8 candidate properties collapse to **6 non-redundant properties**.

---

### Property 1: Validator accepts any valid transaction input

*For any* non-empty item name (≤ 100 characters), any amount in the range [0.01, 999,999,999.99], and any valid category, the Validator SHALL return `{ valid: true }` and produce a Transaction whose `itemName`, `amount`, and `category` fields exactly match the supplied inputs.

**Validates: Requirements 1.2**

---

### Property 2: Validator rejects all invalid inputs

*For any* combination of form field values where at least one field is empty/blank, or where the amount is ≤ 0, > 999,999,999.99, or non-numeric, the Validator SHALL return `{ valid: false }` with at least one error field populated, and SHALL NOT produce a Transaction object.

**Validates: Requirements 1.3, 1.4**

---

### Property 3: Balance is the exact rounded sum of all transaction amounts

*For any* array of Transactions, `calculateBalance(transactions)` SHALL equal `Math.round(sum(t.amount for t in transactions) * 100) / 100` — that is, the arithmetic sum rounded to 2 decimal places. This property must hold for arrays of any length, including the empty array (which yields `0.00`).

**Validates: Requirements 4.2, 4.4**

---

### Property 4: Rendered list is complete and each item contains required fields

*For any* non-empty array of Transactions, after `Renderer.renderList(transactions)`:
- The list container contains exactly `transactions.length` rendered items.
- Each rendered item displays the transaction's `itemName`, the `amount` formatted to exactly 2 decimal places, and the `category`.
- Each rendered item contains a delete control element with a `data-delete-id` attribute matching the transaction's `id`.

**Validates: Requirements 2.1, 3.1**

---

### Property 5: Chart category proportions are correct for any transaction array

*For any* non-empty array of Transactions, the data passed to Chart.js for each category SHALL satisfy: `categoryTotal / totalBalance` equals the category's proportional share, and the sum of all category proportions SHALL equal `1.0` (within floating-point tolerance). The set of chart labels SHALL exactly equal the set of distinct categories present in the transaction array.

**Validates: Requirements 5.1**

---

### Property 6: Persistence round-trip preserves transaction data

*For any* array of Transactions, after `StorageManager._persist(transactions)` writes the array and `StorageManager.load()` reads it back, the returned array SHALL have the same length and each transaction SHALL have identical `id`, `itemName`, `amount`, `category`, and `createdAt` values as the original. This round-trip property must hold for arrays of any size, including the empty array.

**Validates: Requirements 6.1, 6.2, 6.3**

---

## Error Handling

### Error Categories and Responses

| Scenario | Detection Point | Response |
|---|---|---|
| Empty / invalid form field | `Validator.validate()` | Inline error beneath field; form not cleared |
| `localStorage` unavailable on load | `StorageManager.load()` try/catch | Empty state initialised; `#error-banner` shown |
| `localStorage` write failure (add) | `StorageManager.add()` throw | Transaction NOT added to in-memory state; `#error-banner` shown |
| `localStorage` write failure (delete) | `StorageManager.remove()` throw | Transaction NOT removed; UI unchanged; `#error-banner` shown |
| Chart.js unavailable / throws | try/catch in `Renderer.renderChart()` | `#chart-fallback` shown with text totals per category |
| CSS file fails to load | Browser handles silently | App remains fully functional with unstyled layout |
| `crypto.randomUUID()` unavailable | Polyfill with `Math.random()` UUID | No user-visible error |

### Error Handling Rules

1. **Never propagate silently**: every caught error either results in a user-visible message or a graceful fallback — no silent swallows.
2. **State consistency first**: state mutations (in-memory and localStorage) are atomic per operation — the in-memory array is only updated if `_persist()` succeeds; if `_persist()` throws, the array is not mutated.
3. **Error banner is dismissible**: the `#error-banner` has a close button so users are not blocked.
4. **Load errors are non-fatal**: a failure to read from `localStorage` on startup results in an empty state, not an unusable app.

### Pseudo-code: Atomic Add

```js
add(transaction) {
  const next = [...this._transactions, transaction];
  this._persist(next);          // throws StorageWriteError if it fails
  this._transactions = next;    // only reached if _persist succeeded
  return this._transactions;
}
```

---

## Testing Strategy

### Overview

The testing approach uses two complementary layers:

1. **Unit / Example tests** — verify specific scenarios, edge cases, and error paths using concrete inputs.
2. **Property-based tests** — verify universal properties across randomly generated inputs, providing broad coverage with fewer hand-written test cases.

The property-based testing library for this project is **[fast-check](https://fast-check.dev/)**, which runs in the browser and in Node.js (via Jest or Vitest). Each property test is configured to run a minimum of **100 iterations**.

### Test File Structure

```
tests/
  unit/
    validator.test.js    # Validator unit + property tests
    storage.test.js      # StorageManager unit + property tests
    renderer.test.js     # Renderer unit + property tests
    balance.test.js      # Balance calculation unit + property tests
    chart.test.js        # Chart aggregation unit + property tests
  integration/
    app.integration.js   # End-to-end flow tests (add → render → persist)
  performance/
    load.perf.js         # 10,000-transaction benchmark
```

### Property-Based Tests

Each of the six correctness properties maps to one property test:

**Property 1 — Validator accepts valid input**
```js
// Feature: expense-budget-visualizer, Property 1: validator accepts any valid transaction input
fc.assert(fc.property(
  fc.string({ minLength: 1, maxLength: 100 }).filter(s => s.trim().length > 0),
  fc.float({ min: 0.01, max: 999_999_999.99, noNaN: true }),
  fc.constantFrom('Food', 'Transport', 'Fun'),
  (itemName, amount, category) => {
    const result = Validator.validate({ itemName, amount: String(amount), category });
    return result.valid === true
      && result.transaction.itemName === itemName.trim()
      && Math.abs(result.transaction.amount - amount) < 0.001
      && result.transaction.category === category;
  }
), { numRuns: 100 });
```

**Property 2 — Validator rejects invalid input**
```js
// Feature: expense-budget-visualizer, Property 2: validator rejects all invalid inputs
// Generates inputs with at least one invalid field
fc.assert(fc.property(
  invalidFormArbitrary(), // custom arbitrary producing ≥1 invalid field
  (fields) => {
    const result = Validator.validate(fields);
    return result.valid === false && Object.keys(result.errors).length > 0;
  }
), { numRuns: 100 });
```

**Property 3 — Balance is the exact rounded sum**
```js
// Feature: expense-budget-visualizer, Property 3: balance is the exact rounded sum
fc.assert(fc.property(
  fc.array(transactionArbitrary(), { minLength: 0, maxLength: 500 }),
  (transactions) => {
    const expected = Math.round(transactions.reduce((s, t) => s + t.amount, 0) * 100) / 100;
    return Math.abs(calculateBalance(transactions) - expected) < Number.EPSILON;
  }
), { numRuns: 100 });
```

**Property 4 — Rendered list completeness**
```js
// Feature: expense-budget-visualizer, Property 4: rendered list is complete and each item contains required fields
fc.assert(fc.property(
  fc.array(transactionArbitrary(), { minLength: 1, maxLength: 200 }),
  (transactions) => {
    const container = renderListToDOM(transactions); // JSDOM helper
    const items = container.querySelectorAll('li[data-id]');
    if (items.length !== transactions.length) return false;
    return transactions.every((t, i) => {
      const item = items[i];
      return item.textContent.includes(t.itemName)
        && item.textContent.includes(t.amount.toFixed(2))
        && item.textContent.includes(t.category)
        && item.querySelector(`[data-delete-id="${t.id}"]`) !== null;
    });
  }
), { numRuns: 100 });
```

**Property 5 — Chart proportions are correct**
```js
// Feature: expense-budget-visualizer, Property 5: chart category proportions are correct
fc.assert(fc.property(
  fc.array(transactionArbitrary(), { minLength: 1, maxLength: 200 }),
  (transactions) => {
    const { labels, data } = aggregateByCategory(transactions);
    const total = data.reduce((s, v) => s + v, 0);
    const proportionSum = data.reduce((s, v) => s + v / total, 0);
    return Math.abs(proportionSum - 1.0) < 1e-9
      && new Set(labels).size === labels.length; // no duplicate labels
  }
), { numRuns: 100 });
```

**Property 6 — Persistence round-trip**
```js
// Feature: expense-budget-visualizer, Property 6: persistence round-trip preserves transaction data
fc.assert(fc.property(
  fc.array(transactionArbitrary(), { minLength: 0, maxLength: 200 }),
  (transactions) => {
    const store = createMockStorage(); // in-memory localStorage mock
    const sm = createStorageManager(store);
    sm._persist(transactions);
    const loaded = sm.load();
    if (loaded.length !== transactions.length) return false;
    return transactions.every((t, i) =>
      loaded[i].id === t.id
      && loaded[i].itemName === t.itemName
      && loaded[i].amount === t.amount
      && loaded[i].category === t.category
      && loaded[i].createdAt === t.createdAt
    );
  }
), { numRuns: 100 });
```

### Unit / Example Tests

In addition to the property tests, unit tests cover:

- **Validator**: empty string, whitespace-only string, amount = 0, amount = -1, amount = 1_000_000_000, non-numeric amount string, missing category.
- **StorageManager**: `load()` with `null` stored value, `load()` with malformed JSON, `load()` with array containing a non-Transaction entry, `add()` when `setItem` throws, `remove()` with non-existent id.
- **Renderer**: empty transaction list shows placeholder, balance displays "0.00" for empty list, chart fallback shown when `Chart` constructor throws.
- **Balance**: single transaction, two transactions that expose floating-point rounding (e.g., 0.1 + 0.2).

### Integration Tests

- Full add flow: form submit → validation → storage → DOM update → balance update → chart update.
- Full delete flow: delete button click → confirm → storage → DOM update.
- Page load with pre-populated `localStorage`: all transactions displayed, balance correct, chart rendered.
- Page load with corrupt `localStorage` value: empty state shown, error banner displayed, app still usable.

### Performance Tests

- Seed mock `localStorage` with 10,000 transactions. Measure time from `StorageManager.load()` call to `Renderer.render()` completion. Assert < 2,000ms.
- With 10,000 transactions loaded, measure add/delete DOM update time. Assert < 200ms.

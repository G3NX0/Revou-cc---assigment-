# Implementation Plan: Expense & Budget Visualizer

## Overview

Implement a three-file, client-side web app (`index.html`, `css/style.css`, `js/app.js`) using vanilla HTML, CSS, and JavaScript. No build step or framework. Chart.js handles the pie chart; `localStorage` handles persistence. The implementation follows the module pattern: `StorageManager`, `Validator`, `Renderer`, and a coordination IIFE. A `tests/` directory holds unit, property-based (fast-check), integration, and performance tests.

---

## Tasks

- [x] 1. Scaffold project files and HTML structure
  - Create `index.html` with the full semantic layout: `#balance-display`, `#transaction-form`, `#chart-container`, `#transaction-list`, and `#error-banner`
  - Add `<meta viewport>` and `<link>` to `css/style.css`
  - Add `<script>` tags for Chart.js (CDN + local fallback) and `js/app.js`
  - Add empty `css/style.css` and `js/app.js` placeholder files
  - Create `tests/unit/`, `tests/integration/`, and `tests/performance/` directories with empty index files
  - _Requirements: 9.1, 9.2, 9.3, 9.5, 8.3_

- [x] 2. Implement `StorageManager` module
  - [x] 2.1 Implement `StorageManager.load()`, `_persist()`, `add()`, and `remove()` in `js/app.js`
    - `load()` must parse and validate each stored transaction field (`id`, `itemName`, `amount`, `category`, `createdAt`); return `[]` on any failure
    - `add()` and `remove()` must be atomic: call `_persist()` first, mutate in-memory array only on success; throw `StorageWriteError` on failure
    - Polyfill `crypto.randomUUID()` with a `Math.random()`-based fallback if the API is unavailable
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5_

  - [x] 2.2 Write unit tests for `StorageManager` (`tests/unit/storage.test.js`)
    - Test `load()` with: `null` stored value, malformed JSON, array with a non-Transaction entry, valid array
    - Test `add()` when `setItem` throws (state must remain unchanged)
    - Test `remove()` with a non-existent id (state must remain unchanged)
    - _Requirements: 6.4, 6.5_

  - [x] 2.3 Write property test for `StorageManager` persistence round-trip (`tests/unit/storage.test.js`)
    - **Property 6: Persistence round-trip preserves transaction data**
    - For any array of Transactions, `_persist()` followed by `load()` must return an array with identical `id`, `itemName`, `amount`, `category`, and `createdAt` values
    - Use a mock `localStorage` so the test is self-contained
    - Run minimum 100 iterations with fast-check
    - **Validates: Requirements 6.1, 6.2, 6.3**

- [ ] 3. Implement `Validator` module
  - [x] 3.1 Implement `Validator.validate()`, `isValidAmount()`, `isValidItemName()`, and `isValidCategory()` in `js/app.js`
    - `isValidItemName`: non-empty after trim, ≤ 100 characters
    - `isValidAmount`: numeric string representing a value in [0.01, 999,999,999.99]
    - `isValidCategory`: one of `'Food'`, `'Transport'`, `'Fun'`, or any non-empty string
    - `validate()` returns `{ valid: true, transaction }` or `{ valid: false, errors: { itemName?, amount?, category? } }`
    - Assign `id` via `crypto.randomUUID()` (or polyfill) and `createdAt` via `new Date().toISOString()`
    - _Requirements: 1.1, 1.2, 1.3, 1.4_

  - [x] 3.2 Write unit tests for `Validator` (`tests/unit/validator.test.js`)
    - Test: empty string, whitespace-only string, amount = 0, amount = -1, amount = 1,000,000,000, non-numeric amount string, missing category
    - Test a fully valid submission returns `valid: true` with the correct transaction shape
    - _Requirements: 1.3, 1.4_

  - [-] 3.3 Write property test for valid input acceptance (`tests/unit/validator.test.js`)
    - **Property 1: Validator accepts any valid transaction input**
    - Generate random non-empty item names (≤ 100 chars), amounts in [0.01, 999,999,999.99], and categories from `['Food', 'Transport', 'Fun']`
    - Assert `result.valid === true` and that `transaction.itemName`, `transaction.amount`, and `transaction.category` match the inputs
    - Run minimum 100 iterations with fast-check
    - **Validates: Requirements 1.2**

  - [-] 3.4 Write property test for invalid input rejection (`tests/unit/validator.test.js`)
    - **Property 2: Validator rejects all invalid inputs**
    - Generate inputs where at least one field is empty/blank, or amount is ≤ 0, > 999,999,999.99, or non-numeric
    - Assert `result.valid === false` and `Object.keys(result.errors).length > 0`
    - Assert no `transaction` object is present in the result
    - Run minimum 100 iterations with fast-check
    - **Validates: Requirements 1.3, 1.4**

- [ ] 4. Implement balance calculation and `Renderer` core
  - [x] 4.1 Implement `calculateBalance()` helper and `Renderer.renderBalance()` in `js/app.js`
    - `calculateBalance(transactions)` returns `Math.round(sum * 100) / 100`; returns `0.00` for empty array
    - `renderBalance()` writes to `#balance-amount` using `toFixed(2)`; balance display sits at top of `<main>`
    - _Requirements: 4.1, 4.2, 4.3, 4.4_

  - [~] 4.2 Write unit tests for balance calculation (`tests/unit/balance.test.js`)
    - Test: empty array → `0.00`, single transaction, two transactions that trigger floating-point rounding (e.g., `0.1 + 0.2`)
    - _Requirements: 4.2, 4.4_

  - [~] 4.3 Write property test for balance sum (`tests/unit/balance.test.js`)
    - **Property 3: Balance is the exact rounded sum of all transaction amounts**
    - For any array of Transactions, assert `calculateBalance(transactions)` equals `Math.round(sum(amounts) * 100) / 100`
    - Must hold for arrays of any length, including empty
    - Run minimum 100 iterations with fast-check
    - **Validates: Requirements 4.2, 4.4**

  - [~] 4.4 Implement `Renderer.renderList()` in `js/app.js`
    - Render each transaction as `<li data-id="{id}">` containing `itemName`, `amount.toFixed(2)`, `category`, and a delete button `<button data-delete-id="{id}" aria-label="Delete {itemName}">×</button>`
    - Show `#empty-state` placeholder when the transaction array is empty; hide it otherwise
    - _Requirements: 2.1, 2.2, 2.3, 3.1_

  - [~] 4.5 Write unit tests for `Renderer.renderList()` (`tests/unit/renderer.test.js`)
    - Test: empty list shows placeholder, single item contains all required fields, delete button has correct `data-delete-id`
    - _Requirements: 2.1, 2.3, 3.1_

  - [~] 4.6 Write property test for rendered list completeness (`tests/unit/renderer.test.js`)
    - **Property 4: Rendered list is complete and each item contains required fields**
    - For any non-empty array of Transactions, after `renderList()`, assert list has exactly `transactions.length` items and each item contains `itemName`, `amount.toFixed(2)`, `category`, and a `[data-delete-id]` matching the transaction `id`
    - Use JSDOM or a lightweight DOM helper
    - Run minimum 100 iterations with fast-check
    - **Validates: Requirements 2.1, 3.1**

- [~] 5. Checkpoint — core modules complete
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 6. Implement Chart.js integration and `Renderer.renderChart()`
  - [~] 6.1 Implement `aggregateByCategory()`, `getColor()`, `initChart()`, and `Renderer.renderChart()` in `js/app.js`
    - `aggregateByCategory()` groups transaction amounts by category and returns `{ labels, data, colors }`
    - `getColor()` uses a lazy `Map<string, string>` drawing from `CATEGORY_COLORS` palette; colors are stable within a session
    - `initChart()` creates the Chart.js instance once on load; `renderChart()` replaces data arrays and calls `chart.update()` (no re-create)
    - Transactions with no category are grouped under `'Uncategorized'`
    - Show `#chart-fallback` with per-category text totals if Chart.js fails; hide fallback otherwise
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6_

  - [~] 6.2 Write unit tests for chart aggregation (`tests/unit/chart.test.js`)
    - Test: empty array produces no labels, single category produces correct proportion, two categories sum to total, `Uncategorized` grouping when category is absent
    - Test: `Renderer.renderChart()` shows fallback when Chart constructor throws
    - _Requirements: 5.3, 5.5, 5.6_

  - [~] 6.3 Write property test for chart proportions (`tests/unit/chart.test.js`)
    - **Property 5: Chart category proportions are correct for any transaction array**
    - For any non-empty array of Transactions, assert proportions sum to `1.0` (within `1e-9` tolerance) and that labels are distinct
    - Run minimum 100 iterations with fast-check
    - **Validates: Requirements 5.1**

- [~] 7. Implement `Renderer.showValidationErrors()`, `clearForm()`, `showError()`, and `clearError()`
  - Write error text into `#item-name-error`, `#amount-error` `<span>` elements; clear them on `clearForm()`
  - `clearForm()` also resets all form fields to default values
  - `showError()` sets `#error-banner` content and removes the `hidden` attribute; `clearError()` restores it
  - Add a close button inside `#error-banner` that calls `clearError()` on click
  - Show the character counter `#char-counter` when `#item-name` is focused; update it on every `input` event; enforce `maxlength="100"` in HTML
  - _Requirements: 1.3, 1.4, 1.5, 1.6, 2.5, 3.5, 6.5, 8.3_

- [ ] 8. Implement `Renderer.render()` and the coordination IIFE
  - [~] 8.1 Implement `Renderer.render(transactions)` as a single call to `renderBalance()`, `renderList()`, and `renderChart()`
    - _Requirements: 2.4, 3.4, 4.3, 5.2_

  - [~] 8.2 Implement the coordination IIFE at the bottom of `js/app.js`
    - On load: call `StorageManager.load()` and `Renderer.render(transactions)`; if `localStorage` is entirely unavailable, show `#error-banner`
    - Form `submit` handler: call `Validator.validate()`, on failure call `showValidationErrors()`, on success call `clearForm()`, `StorageManager.add()`, `Renderer.render()`; catch `StorageWriteError` and call `showError()`
    - Delete handler (event delegation on `#transaction-list`): read `data-delete-id`, show `confirm()`, call `StorageManager.remove()`, `Renderer.render()`; catch `StorageWriteError` and call `showError()`
    - Detect `localStorage` unavailability on startup; show unsupported-browser message if required Web APIs are missing
    - _Requirements: 1.2, 1.5, 3.2, 3.3, 6.1, 6.2, 6.3, 6.4, 8.3_

- [~] 9. Checkpoint — full app wired together
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 10. Write integration tests (`tests/integration/app.integration.js`)
  - [~] 10.1 Test full add flow: form submit → validation → `StorageManager.add()` → `Renderer.render()` → DOM reflects new transaction, updated balance, updated chart labels
    - _Requirements: 1.2, 2.4, 4.3, 5.2, 6.1_

  - [~] 10.2 Test full delete flow: delete button click → `confirm()` → `StorageManager.remove()` → `Renderer.render()` → DOM no longer contains deleted item, balance updated
    - _Requirements: 3.2, 3.3, 3.4, 4.3, 6.2_

  - [~] 10.3 Test page load with pre-populated `localStorage`: all stored transactions displayed, balance correct, chart rendered with correct labels
    - _Requirements: 6.3_

  - [~] 10.4 Test page load with corrupt `localStorage` value: empty state shown, `#error-banner` visible, app remains fully usable (can add and delete)
    - _Requirements: 6.4_

- [ ] 11. Write performance tests (`tests/performance/load.perf.js`)
  - [~] 11.1 Seed mock `localStorage` with 10,000 transactions; measure time from `StorageManager.load()` to `Renderer.render()` completion; assert < 2,000ms
    - _Requirements: 10.1_

  - [~] 11.2 With 10,000 transactions loaded, measure single add and delete DOM update time; assert each < 200ms
    - _Requirements: 10.2_

- [ ] 12. Style the application (`css/style.css`)
  - [~] 12.1 Implement base styles: CSS reset (`box-sizing: border-box`), typography, color palette, and component styles for `#balance-display`, `#transaction-form`, and `#error-banner`
    - Minimum tap target 44×44 CSS px for all interactive elements (inputs, buttons, select)
    - _Requirements: 7.3_

  - [~] 12.2 Implement responsive two-column layout for ≥768px (form + chart side-by-side, transaction list full-width below) and single-column stack for <768px
    - Use CSS Grid; add media query breakpoint at `768px`
    - Validate no overflow or clipping at 375px, 768px, and 1280px viewport widths
    - _Requirements: 7.1, 7.2_

  - [~] 12.3 Style `#transaction-list` with `max-height: 400px`, `overflow-y: auto`, and `contain: strict`; style empty-state placeholder; style delete buttons
    - _Requirements: 2.2, 2.3_

  - [~] 12.4 Style inline validation errors (`.field-error`) and the `#char-counter` indicator
    - _Requirements: 1.3, 1.4, 1.6_

- [ ] 13. Browser compatibility and final checks
  - [~] 13.1 Audit `js/app.js` and `index.html` to confirm only standard Web APIs are used (no vendor prefixes); add `localStorage` availability detection guard on startup
    - _Requirements: 8.1, 8.2, 8.3_

  - [~] 13.2 Verify Chart.js local fallback is configured: if CDN script fails to load, the app loads a local copy (or displays `#chart-fallback`); confirm no uncaught errors appear in the console when Chart.js is unavailable
    - _Requirements: 5.6, 9.5_

- [~] 14. Final checkpoint — all tests pass and feature is complete
  - Ensure all unit, property, integration, and performance tests pass. Ask the user if any questions arise before closing the task.

---

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP
- All test files use fast-check for property-based tests (minimum 100 iterations each) and a standard test runner (Jest or Vitest) for unit and integration tests
- Checkpoints at tasks 5 and 9 allow incremental validation before moving to integration and styling
- The Chart.js instance is created once (`initChart`) and updated on every `renderChart` call — never destroyed and re-created
- `StorageManager.add()` and `remove()` are atomic: `_persist()` is called before mutating the in-memory array; if `_persist()` throws, state is unchanged
- The coordination IIFE contains no business logic — it only wires DOM events to module calls

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2.1", "3.1", "4.1"] },
    { "id": 2, "tasks": ["2.2", "2.3", "3.2", "3.3", "3.4", "4.2", "4.3", "4.4"] },
    { "id": 3, "tasks": ["4.5", "4.6", "6.1", "7"] },
    { "id": 4, "tasks": ["6.2", "6.3", "8.1"] },
    { "id": 5, "tasks": ["8.2"] },
    { "id": 6, "tasks": ["10.1", "10.2", "10.3", "10.4", "11.1", "11.2", "12.1"] },
    { "id": 7, "tasks": ["12.2", "12.3", "12.4"] },
    { "id": 8, "tasks": ["13.1", "13.2"] }
  ]
}
```

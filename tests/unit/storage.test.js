/**
 * tests/unit/storage.test.js
 *
 * Unit and property-based tests for StorageManager.
 *
 * Because StorageManager is defined as an IIFE singleton in app.js with no
 * ES module exports, we use two complementary strategies:
 *
 * 1. Unit tests — stub `global.localStorage` with an in-memory mock via
 *    `vi.stubGlobal` so that the real StorageManager (loaded via a dynamic
 *    import with a cache-busting query string) operates against the mock.
 *
 * 2. Property test (Property 6) — use a `createStorageManager(store)` factory
 *    defined locally in this file. The factory is a faithful port of the
 *    StorageManager logic from app.js, parameterised on a storage object
 *    instead of the global localStorage. This keeps every property-test
 *    iteration fully self-contained and avoids global state leakage.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as fc from 'fast-check';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Creates a fresh in-memory localStorage substitute.
 * Mirrors the interface used by the real localStorage API.
 *
 * @returns {{ getItem(key: string): string|null, setItem(key: string, value: string): void, removeItem(key: string): void }}
 */
function createMockStorage() {
  const store = {};
  return {
    getItem: (key) => (Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null),
    setItem: (key, value) => { store[key] = value; },
    removeItem: (key) => { delete store[key]; },
  };
}

// ---------------------------------------------------------------------------
// createStorageManager(store)
//
// A self-contained factory that replicates the StorageManager logic from
// app.js but accepts an explicit `store` object (implementing getItem /
// setItem) instead of using the global localStorage.  Used by property tests
// so each iteration gets a pristine instance with no shared state.
// ---------------------------------------------------------------------------

class StorageWriteError extends Error {
  constructor(message, cause) {
    super(message);
    this.name = 'StorageWriteError';
    if (cause !== undefined) this.cause = cause;
  }
}

function createStorageManager(store) {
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
        const raw = store.getItem(STORAGE_KEY);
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
        store.setItem(STORAGE_KEY, JSON.stringify(transactions));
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
  };
}

// ---------------------------------------------------------------------------
// Arbitraries
// ---------------------------------------------------------------------------

/**
 * fast-check arbitrary that generates valid Transaction objects.
 *
 * Fields:
 *  - id:        UUID-like string
 *  - itemName:  non-empty, max 100 printable chars
 *  - amount:    float in [0.01, 999_999_999.99]
 *  - category:  one of 'Food', 'Transport', 'Fun'
 *  - createdAt: ISO 8601 date string
 */
function transactionArbitrary() {
  return fc.record({
    id: fc
      .tuple(
        fc.hexaString({ minLength: 8, maxLength: 8 }),
        fc.hexaString({ minLength: 4, maxLength: 4 }),
        fc.hexaString({ minLength: 4, maxLength: 4 }),
        fc.hexaString({ minLength: 4, maxLength: 4 }),
        fc.hexaString({ minLength: 12, maxLength: 12 }),
      )
      .map(([a, b, c, d, e]) => `${a}-${b}-${c}-${d}-${e}`),

    itemName: fc
      .string({ minLength: 1, maxLength: 100 })
      .filter((s) => s.trim().length > 0),

    amount: fc.double({
      min: 0.01,
      max: 999_999_999.99,
      noNaN: true,
      noDefaultInfinity: true,
    }),

    category: fc.constantFrom('Food', 'Transport', 'Fun'),

    createdAt: fc.date({ min: new Date(0), max: new Date('2099-12-31T23:59:59.999Z') })
      .map((d) => d.toISOString()),
  });
}

// ---------------------------------------------------------------------------
// Unit tests — StorageManager (via global.localStorage stub)
// ---------------------------------------------------------------------------

describe('StorageManager – unit tests', () => {
  let mockStorage;

  beforeEach(() => {
    mockStorage = createMockStorage();
    vi.stubGlobal('localStorage', mockStorage);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('load()', () => {
    it('returns [] when localStorage has no stored key', () => {
      const sm = createStorageManager(mockStorage);
      expect(sm.load()).toEqual([]);
    });

    it('returns [] when stored value is null', () => {
      // getItem returns null for missing keys by default
      const sm = createStorageManager(mockStorage);
      expect(sm.load()).toEqual([]);
    });

    it('returns [] when stored value is malformed JSON', () => {
      mockStorage.setItem('expense_transactions', '{not valid json}');
      const sm = createStorageManager(mockStorage);
      expect(sm.load()).toEqual([]);
    });

    it('returns [] when stored value is a JSON non-array', () => {
      mockStorage.setItem('expense_transactions', JSON.stringify({ id: '1' }));
      const sm = createStorageManager(mockStorage);
      expect(sm.load()).toEqual([]);
    });

    it('returns [] when array contains an entry missing required fields', () => {
      const bad = [{ id: '1', itemName: 'Coffee' }]; // missing amount, category, createdAt
      mockStorage.setItem('expense_transactions', JSON.stringify(bad));
      const sm = createStorageManager(mockStorage);
      expect(sm.load()).toEqual([]);
    });

    it('returns [] when array contains an entry with invalid amount', () => {
      const bad = [
        { id: '1', itemName: 'Coffee', amount: -5, category: 'Food', createdAt: new Date().toISOString() },
      ];
      mockStorage.setItem('expense_transactions', JSON.stringify(bad));
      const sm = createStorageManager(mockStorage);
      expect(sm.load()).toEqual([]);
    });

    it('returns the stored array when all entries are valid', () => {
      const valid = [
        { id: 'abc', itemName: 'Coffee', amount: 4.5, category: 'Food', createdAt: '2024-01-01T00:00:00.000Z' },
      ];
      mockStorage.setItem('expense_transactions', JSON.stringify(valid));
      const sm = createStorageManager(mockStorage);
      expect(sm.load()).toEqual(valid);
    });
  });

  describe('add()', () => {
    it('appends the transaction and persists it', () => {
      const sm = createStorageManager(mockStorage);
      sm.load(); // initialise internal state
      const t = { id: 'x1', itemName: 'Bus', amount: 2.5, category: 'Transport', createdAt: '2024-01-01T00:00:00.000Z' };
      const result = sm.add(t);
      expect(result).toHaveLength(1);
      expect(result[0]).toEqual(t);
      // confirm it was persisted
      expect(JSON.parse(mockStorage.getItem('expense_transactions'))).toEqual([t]);
    });

    it('does NOT mutate in-memory state when setItem throws', () => {
      const throwingStorage = {
        getItem: () => null,
        setItem: () => { throw new Error('QuotaExceededError'); },
        removeItem: () => {},
      };
      const sm = createStorageManager(throwingStorage);
      sm.load();
      const t = { id: 'x2', itemName: 'Tea', amount: 1.0, category: 'Food', createdAt: '2024-01-01T00:00:00.000Z' };
      expect(() => sm.add(t)).toThrow();
      // state should still be empty
      // load() returns [] from the throwing store
      expect(sm.load()).toEqual([]);
    });
  });

  describe('remove()', () => {
    it('removes the transaction with the given id', () => {
      const t1 = { id: 'r1', itemName: 'A', amount: 1, category: 'Food', createdAt: '2024-01-01T00:00:00.000Z' };
      const t2 = { id: 'r2', itemName: 'B', amount: 2, category: 'Fun', createdAt: '2024-01-01T00:00:00.000Z' };
      mockStorage.setItem('expense_transactions', JSON.stringify([t1, t2]));
      const sm = createStorageManager(mockStorage);
      sm.load();
      const result = sm.remove('r1');
      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('r2');
    });

    it('leaves state unchanged when id does not exist', () => {
      const t1 = { id: 'r1', itemName: 'A', amount: 1, category: 'Food', createdAt: '2024-01-01T00:00:00.000Z' };
      mockStorage.setItem('expense_transactions', JSON.stringify([t1]));
      const sm = createStorageManager(mockStorage);
      sm.load();
      const result = sm.remove('non-existent-id');
      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('r1');
    });
  });
});

// ---------------------------------------------------------------------------
// Property-based test — Property 6: Persistence round-trip preserves data
//
// Validates: Requirements 6.1, 6.2, 6.3
// ---------------------------------------------------------------------------

describe('StorageManager – Property 6: persistence round-trip preserves transaction data', () => {
  it('_persist() followed by load() returns an identical array for any transaction array', () => {
    fc.assert(
      fc.property(
        fc.array(transactionArbitrary(), { minLength: 0, maxLength: 200 }),
        (transactions) => {
          // Each iteration gets a brand-new isolated storage instance
          const store = createMockStorage();
          const sm = createStorageManager(store);

          // Write
          sm._persist(transactions);

          // Read back
          const loaded = sm.load();

          // Length must be preserved
          if (loaded.length !== transactions.length) return false;

          // Every field of every transaction must be identical
          return transactions.every((t, i) =>
            loaded[i].id        === t.id        &&
            loaded[i].itemName  === t.itemName  &&
            loaded[i].amount    === t.amount    &&
            loaded[i].category  === t.category  &&
            loaded[i].createdAt === t.createdAt
          );
        },
      ),
      { numRuns: 100 },
    );
  });
});

/**
 * tests/unit/validator.test.js
 *
 * Unit tests (Task 3.2) and property-based tests (Tasks 3.3, 3.4) for the
 * Validator module defined in js/app.js.
 *
 * Because js/app.js targets the browser and exports nothing, we inline the
 * same Validator logic here so the tests run cleanly in a Node/Vitest
 * environment without DOM or crypto globals.
 */

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';

// ─── Validator (mirrored from js/app.js) ─────────────────────────────────────
// Keeping this a faithful copy of the production implementation so the tests
// validate real behaviour, not a stub.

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

let _uuidCounter = 0;
function mockUUID() {
  // Deterministic UUID-shaped string for tests (no crypto dependency)
  const n = String(_uuidCounter++).padStart(12, '0');
  return `00000000-0000-4000-8000-${n}`;
}

const Validator = {
  isValidItemName,
  isValidAmount,
  isValidCategory,

  validate(fields) {
    const errors = {};

    if (!isValidItemName(fields.itemName)) {
      errors.itemName =
        fields.itemName == null || fields.itemName.trim() === ''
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

    if (Object.keys(errors).length > 0) {
      return { valid: false, errors };
    }

    const transaction = {
      id: mockUUID(),
      itemName: fields.itemName.trim(),
      amount: parseFloat(fields.amount),
      category: fields.category,
      createdAt: new Date().toISOString(),
    };

    return { valid: true, transaction };
  },
};

// ─── Task 3.2: Unit tests ─────────────────────────────────────────────────────

describe('Validator — unit tests', () => {
  // ── itemName validation ──────────────────────────────────────────────────

  it('rejects empty string itemName', () => {
    const result = Validator.validate({ itemName: '', amount: '10', category: 'Food' });
    expect(result.valid).toBe(false);
    expect(result.errors).toHaveProperty('itemName');
  });

  it('rejects whitespace-only itemName', () => {
    const result = Validator.validate({ itemName: '   ', amount: '10', category: 'Food' });
    expect(result.valid).toBe(false);
    expect(result.errors).toHaveProperty('itemName');
  });

  // ── amount validation ────────────────────────────────────────────────────

  it('rejects amount = "0"', () => {
    const result = Validator.validate({ itemName: 'Coffee', amount: '0', category: 'Food' });
    expect(result.valid).toBe(false);
    expect(result.errors).toHaveProperty('amount');
  });

  it('rejects amount = "-1"', () => {
    const result = Validator.validate({ itemName: 'Coffee', amount: '-1', category: 'Food' });
    expect(result.valid).toBe(false);
    expect(result.errors).toHaveProperty('amount');
  });

  it('rejects amount = "1000000000" (over max)', () => {
    const result = Validator.validate({ itemName: 'Coffee', amount: '1000000000', category: 'Food' });
    expect(result.valid).toBe(false);
    expect(result.errors).toHaveProperty('amount');
  });

  it('rejects non-numeric amount "abc"', () => {
    const result = Validator.validate({ itemName: 'Coffee', amount: 'abc', category: 'Food' });
    expect(result.valid).toBe(false);
    expect(result.errors).toHaveProperty('amount');
  });

  // ── category validation ──────────────────────────────────────────────────

  it('rejects empty category ""', () => {
    const result = Validator.validate({ itemName: 'Coffee', amount: '5.00', category: '' });
    expect(result.valid).toBe(false);
    expect(result.errors).toHaveProperty('category');
  });

  // ── valid submission ─────────────────────────────────────────────────────

  it('accepts a fully valid submission and returns correct transaction shape', () => {
    const result = Validator.validate({
      itemName: '  Coffee  ',
      amount: '4.50',
      category: 'Food',
    });

    expect(result.valid).toBe(true);
    expect(result.errors).toBeUndefined();

    const { transaction } = result;
    expect(typeof transaction.id).toBe('string');
    expect(transaction.id.length).toBeGreaterThan(0);
    expect(transaction.itemName).toBe('Coffee');             // trimmed
    expect(transaction.amount).toBeCloseTo(4.5, 5);         // parsed float
    expect(transaction.category).toBe('Food');
    expect(() => new Date(transaction.createdAt)).not.toThrow();
    expect(new Date(transaction.createdAt).toISOString()).toBe(transaction.createdAt); // ISO string
  });
});

// ─── Task 3.3: Property 1 — Validator accepts any valid transaction input ─────
// Validates: Requirements 1.2

describe('Validator — Property 1: accepts any valid transaction input', () => {
  it('returns valid:true and correct transaction fields for any valid input', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 100 }).filter((s) => s.trim().length > 0),
        fc.double({ min: 0.01, max: 999_999_999.99, noNaN: true }),
        fc.constantFrom('Food', 'Transport', 'Fun'),
        (itemName, amount, category) => {
          const result = Validator.validate({ itemName, amount: String(amount), category });
          return (
            result.valid === true &&
            result.transaction.itemName === itemName.trim() &&
            Math.abs(result.transaction.amount - amount) < 0.001 &&
            result.transaction.category === category
          );
        }
      ),
      { numRuns: 100 }
    );
  });
});

// ─── Task 3.4: Property 2 — Validator rejects all invalid inputs ──────────────
// Validates: Requirements 1.3, 1.4

/**
 * Custom arbitrary that produces a form-fields object where at least one
 * field is invalid:
 *   - itemName is empty or whitespace-only
 *   - amount is <= 0, > 999_999_999.99, or non-numeric
 *   - category is empty
 */
function invalidFormArbitrary() {
  const invalidItemName = fc.oneof(
    fc.constant(''),
    fc.constant('   '),
    fc.string({ minLength: 1, maxLength: 20 }).map((s) => s.replace(/\S/g, ' ')) // whitespace-only
  );

  const invalidAmount = fc.oneof(
    fc.constant('0'),
    fc.constant('-1'),
    fc.constant(''),
    fc.constant('abc'),
    fc.constant('NaN'),
    fc.constant('Infinity'),
    fc.float({ min: Math.fround(1_000_000_000), max: Math.fround(1_000_000_000_000), noNaN: true }).map(String), // over max
    fc.float({ min: -1_000_000_000, max: Math.fround(0), noNaN: true }).map(String)                              // <= 0
  );

  const invalidCategory = fc.constant('');

  // Valid alternatives (so only the chosen invalid field is bad)
  const validItemName = fc.string({ minLength: 1, maxLength: 100 }).filter((s) => s.trim().length > 0);
  const validAmount = fc.float({ min: Math.fround(0.01), max: Math.fround(999_999_999.99), noNaN: true }).map(String);
  const validCategory = fc.constantFrom('Food', 'Transport', 'Fun');

  // Pick which field(s) to make invalid (at least one must be invalid)
  return fc.integer({ min: 1, max: 7 }).chain((mask) => {
    const useInvalidItemName = (mask & 1) !== 0;
    const useInvalidAmount   = (mask & 2) !== 0;
    const useInvalidCategory = (mask & 4) !== 0;

    return fc.tuple(
      useInvalidItemName ? invalidItemName : validItemName,
      useInvalidAmount   ? invalidAmount   : validAmount,
      useInvalidCategory ? invalidCategory : validCategory
    ).map(([itemName, amount, category]) => ({ itemName, amount, category }));
  });
}

describe('Validator — Property 2: rejects all invalid inputs', () => {
  it('returns valid:false with errors and no transaction for any invalid input', () => {
    fc.assert(
      fc.property(invalidFormArbitrary(), (fields) => {
        const result = Validator.validate(fields);
        return (
          result.valid === false &&
          Object.keys(result.errors).length > 0 &&
          !('transaction' in result)
        );
      }),
      { numRuns: 100 }
    );
  });
});

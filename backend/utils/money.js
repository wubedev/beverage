'use strict';

const Decimal = require('decimal.js');

// Configure Decimal for financial math
Decimal.set({ precision: 20, rounding: Decimal.ROUND_HALF_UP });

/**
 * Create a Decimal from a value. Throws if not a valid number.
 */
function money(value) {
  return new Decimal(value);
}

/**
 * Format a Decimal to 2 decimal places string.
 */
function formatMoney(value) {
  return new Decimal(value).toFixed(2);
}

/**
 * Multiply and round to 2 decimal places.
 */
function multiply(a, b) {
  return new Decimal(a).times(new Decimal(b)).toDecimalPlaces(2);
}

/**
 * Sum an array of values.
 */
function sum(values) {
  return values.reduce((acc, v) => acc.plus(new Decimal(v)), new Decimal(0));
}

module.exports = { Decimal, money, formatMoney, multiply, sum };

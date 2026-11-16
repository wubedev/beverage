'use strict';

/**
 * generate-hash.js — Utility to generate a bcrypt hash.
 * Usage: node scripts/generate-hash.js <password>
 */

const bcrypt = require('bcrypt');

const password = process.argv[2];
if (!password) {
  console.error('Usage: node scripts/generate-hash.js <password>');
  process.exit(1);
}

bcrypt.hash(password, 12).then((hash) => {
  console.log(hash);
});

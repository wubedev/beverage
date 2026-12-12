'use strict';

/**
 * Normalize Ethiopian phone numbers to canonical local format (09xxxxxxxx / 07xxxxxxxx)
 * while preserving non-Ethiopian / special identifiers (like WALK-IN) trimmed.
 */
function normalizeEthiopianPhone(raw) {
  if (!raw || typeof raw !== 'string') return '';
  let cleaned = raw.trim().replace(/[\s\-().]/g, '');
  if (!cleaned) return '';
  if (cleaned.toUpperCase() === 'WALK-IN') return 'WALK-IN';

  if (cleaned.startsWith('+251')) {
    cleaned = '0' + cleaned.slice(4);
  } else if (cleaned.startsWith('00251')) {
    cleaned = '0' + cleaned.slice(5);
  } else if (cleaned.startsWith('251') && cleaned.length === 12) {
    cleaned = '0' + cleaned.slice(3);
  } else if (/^[79]\d{8}$/.test(cleaned)) {
    cleaned = '0' + cleaned;
  }

  return cleaned;
}

/**
 * Return common Ethiopian format variants for duplicate-safe DB lookup.
 */
function ethiopianPhoneVariants(raw) {
  const canonical = normalizeEthiopianPhone(raw);
  if (!canonical) return [];
  const variants = new Set([raw.trim(), canonical]);
  if (/^0[79]\d{8}$/.test(canonical)) {
    const core = canonical.slice(1); // 9xxxxxxxx or 7xxxxxxxx
    variants.add(`+251${core}`);
    variants.add(`251${core}`);
    variants.add(`00251${core}`);
    variants.add(core);
  }
  return [...variants];
}

module.exports = { normalizeEthiopianPhone, ethiopianPhoneVariants };

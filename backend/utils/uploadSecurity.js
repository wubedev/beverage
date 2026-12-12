'use strict';

const path = require('path');
const crypto = require('crypto');

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

const ALLOWED_MIME_SIGNATURES = {
  'image/jpeg': {
    extensions: ['.jpg', '.jpeg'],
    match: (buf) => buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff,
  },
  'image/png': {
    extensions: ['.png'],
    match: (buf) =>
      buf.length >= 8 &&
      buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
      buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a,
  },
  'image/webp': {
    extensions: ['.webp'],
    match: (buf) =>
      buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP',
  },
  'application/pdf': {
    extensions: ['.pdf'],
    match: (buf) => buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-',
  },
};

function sanitizeUploadFilename(originalName) {
  const raw = String(originalName || '').replace(/\0/g, '').trim();
  const base = path.basename(raw.replace(/\\/g, '/'));
  const ext = path.extname(base).toLowerCase().replace(/[^a-z0-9.]/g, '');
  const uuid = crypto.randomUUID();
  return ext ? `${uuid}${ext}` : uuid;
}

function resolveSafeUploadPath(uploadRootDir, targetFilename) {
  const root = path.resolve(uploadRootDir);
  const safeName = String(targetFilename || '');
  if (!safeName || safeName.includes('..') || safeName.includes('/') || safeName.includes('\\') || safeName.includes('\0')) {
    throw new Error('Unsafe upload filename or path traversal detected');
  }
  const resolved = path.resolve(root, safeName);
  const relative = path.relative(root, resolved);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error('Path traversal outside upload root rejected');
  }
  return resolved;
}

function validateUploadedFile({ buffer, declaredMime, originalName, maxBytes = MAX_UPLOAD_BYTES }) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return { valid: false, code: 'EMPTY_FILE', message: 'Uploaded file is empty' };
  }
  if (buffer.length > maxBytes) {
    return { valid: false, code: 'FILE_TOO_LARGE', message: `File exceeds maximum allowed size (${maxBytes} bytes)` };
  }

  const mime = String(declaredMime || '').trim().toLowerCase();
  const spec = ALLOWED_MIME_SIGNATURES[mime];
  if (!spec) {
    return { valid: false, code: 'UNSUPPORTED_FILE_TYPE', message: 'Unsupported MIME type' };
  }

  const cleanOrig = String(originalName || '').replace(/\0/g, '');
  if (cleanOrig.includes('..') || cleanOrig.includes('/') || cleanOrig.includes('\\')) {
    return { valid: false, code: 'INVALID_FILENAME', message: 'Unsafe filename path characters rejected' };
  }

  const ext = path.extname(cleanOrig).toLowerCase();
  if (!ext || !spec.extensions.includes(ext)) {
    return { valid: false, code: 'EXTENSION_MISMATCH', message: 'File extension does not match declared MIME type' };
  }

  if (!spec.match(buffer)) {
    return { valid: false, code: 'CONTENT_MISMATCH', message: 'File binary signature does not match declared file type' };
  }

  const storedName = sanitizeUploadFilename(cleanOrig);
  return { valid: true, mime, storedName, size: buffer.length };
}

function isBlockedPrivateHostname(hostname) {
  const h = String(hostname || '').trim().toLowerCase();
  return (
    h === '169.254.169.254' ||
    h === 'metadata.google.internal' ||
    h === '0.0.0.0' ||
    /^127\./.test(h) ||
    h === 'localhost' ||
    h === '::1'
  );
}

function validateSafeExternalUrl(rawUrl, { allowRelativeAssets = false, allowLocalhost = process.env.NODE_ENV !== 'production' } = {}) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return { valid: true, value: null };
  if (trimmed.length > 1000) {
    return { valid: false, message: 'URL exceeds 1000 character limit' };
  }
  if (allowRelativeAssets && /^\/assets\/[a-zA-Z0-9._/-]+$/.test(trimmed) && !trimmed.includes('..')) {
    return { valid: true, value: trimmed };
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, message: 'Must be a valid URL' };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { valid: false, message: 'URL must use https:// or http://' };
  }
  if (parsed.username || parsed.password) {
    return { valid: false, message: 'URL must not contain embedded credentials' };
  }
  if (!allowLocalhost && isBlockedPrivateHostname(parsed.hostname)) {
    return { valid: false, message: 'Private or loopback host URLs are not permitted' };
  }
  return { valid: true, value: trimmed };
}

module.exports = {
  MAX_UPLOAD_BYTES,
  ALLOWED_MIME_SIGNATURES,
  sanitizeUploadFilename,
  resolveSafeUploadPath,
  validateUploadedFile,
  validateSafeExternalUrl,
};

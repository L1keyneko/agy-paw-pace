import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { cloneJsonValue } from './constants.mjs';

const RETRYABLE_FS_CODES = new Set(['EPERM', 'EBUSY', 'EACCES']);

/**
 * 递归确保目录存在。
 */
export function ensureDirSync(dirPath) {
  if (!dirPath) return;
  fs.mkdirSync(dirPath, { recursive: true });
}

/**
 * 原子写入文件：同目录写临时文件再重命名，Windows 下遇瞬时锁轻量重试。
 */
export function writeFileAtomicSync(filePath, content, encoding = 'utf8') {
  const resolved = path.resolve(filePath);
  const dir = path.dirname(resolved);
  ensureDirSync(dir);

  const tmpName = `.${path.basename(resolved)}.tmp.${process.pid}.${crypto.randomBytes(4).toString('hex')}`;
  const tmpPath = path.join(dir, tmpName);

  try {
    fs.writeFileSync(tmpPath, content, { encoding });
    let lastErr = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        fs.renameSync(tmpPath, resolved);
        return;
      } catch (err) {
        lastErr = err;
        if (!RETRYABLE_FS_CODES.has(err && err.code) || attempt === 2) {
          throw err;
        }
        // 短暂同步退避，避免杀软/索引器瞬时占用导致 rename 失败
        const waitUntil = Date.now() + 20 * (attempt + 1);
        while (Date.now() < waitUntil) {
          // busy-wait <= 40ms
        }
      }
    }
    if (lastErr) throw lastErr;
  } finally {
    try {
      if (fs.existsSync(tmpPath)) {
        fs.unlinkSync(tmpPath);
      }
    } catch {
      // 忽略临时文件清理失败
    }
  }
}

/**
 * 安全读取 JSON（自动去 BOM，Windows 瞬时锁轻量重试）；仅在 JSON 语法损坏时可选备份原文件并返回克隆默认值。
 */
export function readJsonSafeSync(filePath, fallback, { backupCorrupt = false, retries = 4 } = {}) {
  const safeFallback = () => cloneJsonValue(fallback);
  if (!fs.existsSync(filePath)) {
    return safeFallback();
  }

  let rawText = '';
  const maxAttempts = Math.max(1, Number(retries) || 1);
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      rawText = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '').trim();
      break;
    } catch (err) {
      if (err && err.code === 'ENOENT') {
        return safeFallback();
      }
      if (!RETRYABLE_FS_CODES.has(err && err.code) || attempt === maxAttempts - 1) {
        return safeFallback();
      }
      const waitUntil = Date.now() + 20 * (attempt + 1);
      while (Date.now() < waitUntil) {
        // busy-wait <= 80ms
      }
    }
  }

  if (!rawText) {
    return safeFallback();
  }

  try {
    return JSON.parse(rawText);
  } catch {
    if (backupCorrupt) {
      try {
        if (fs.existsSync(filePath)) {
          const backupPath = `${filePath}.corrupt.${Date.now()}`;
          fs.renameSync(filePath, backupPath);
        }
      } catch {
        // 备份失败不影响回退默认值
      }
    }
    return safeFallback();
  }
}

/**
 * 脱敏敏感凭据、令牌、查询参数与邮箱地址。
 */
export function redactSecretText(input) {
  if (input === null || input === undefined) return '';
  let text = String(input);
  text = text.replace(/(https?:\/\/)[^/\s:@]+:[^/\s@]+@/gi, '$1***@');
  text = text.replace(/([?&](?:token|auth|signature|key|secret|csrf)=)[^&\s#"']+/gi, '$1<REDACTED>');
  text = text.replace(
    /((?:x-codeium-csrf-token|x-paw-pace-token|authorization|csrf[-_ ]?token)\s*[:=]\s*["']?)[^\s"',;]+/gi,
    '$1<REDACTED>'
  );
  text = text.replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '<REDACTED_EMAIL>');
  return text;
}

/**
 * 对账号标识或邮箱做不可逆短哈希，避免明文落盘。
 */
export function hashAccountId(rawEmailOrId) {
  const normalized = String(rawEmailOrId || '').trim().toLowerCase();
  if (!normalized) return 'default';
  const digest = crypto.createHash('sha256').update(normalized, 'utf8').digest('hex').slice(0, 12);
  return `acct_${digest}`;
}

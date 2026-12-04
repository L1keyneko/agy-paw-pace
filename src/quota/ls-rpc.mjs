import http from 'node:http';
import https from 'node:https';
import { redactSecretText } from '../shared/fs-safe.mjs';

/**
 * 创建 Antigravity Language Server Connect RPC 客户端。
 */
export function createLanguageServerClient({
  address,
  csrfToken,
  env = process.env,
  requestImpl,
  defaultTimeoutMs = 6000,
} = {}) {
  function resolveCredentials() {
    const rawAddr = String(address ?? env?.ANTIGRAVITY_LS_ADDRESS ?? '').trim();
    const rawCsrf = String(csrfToken ?? env?.ANTIGRAVITY_CSRF_TOKEN ?? '').trim();
    return { rawAddr, rawCsrf };
  }

  function isConfigured() {
    const { rawAddr, rawCsrf } = resolveCredentials();
    return Boolean(rawAddr && rawCsrf);
  }

  function call(method, payload = {}, timeoutMs = defaultTimeoutMs) {
    const { rawAddr, rawCsrf } = resolveCredentials();
    if (!rawAddr || !rawCsrf) {
      return Promise.resolve({
        ok: false,
        error: 'Missing ANTIGRAVITY_LS_ADDRESS or ANTIGRAVITY_CSRF_TOKEN',
        statusCode: 0,
      });
    }

    const baseUrl = /^https?:\/\//i.test(rawAddr) ? rawAddr : `http://${rawAddr}`;
    let urlObj;
    try {
      urlObj = new URL(`/exa.language_server_pb.LanguageServerService/${method}`, baseUrl);
    } catch (err) {
      return Promise.resolve({
        ok: false,
        error: redactSecretText(err && err.message ? err.message : 'Invalid LS address'),
        statusCode: 0,
      });
    }

    const isHttps = urlObj.protocol === 'https:';
    const transportFn = requestImpl || (isHttps ? https.request : http.request);
    const hostname = urlObj.hostname === 'localhost' ? '127.0.0.1' : urlObj.hostname;
    const port = urlObj.port ? Number(urlObj.port) : isHttps ? 443 : 80;
    const bodyBuf = Buffer.from(JSON.stringify(payload || {}), 'utf8');
    const effectiveTimeout = Math.max(500, Number(timeoutMs) || defaultTimeoutMs);

    return new Promise((resolve) => {
      let settled = false;
      const done = (result) => {
        if (settled) return;
        settled = true;
        resolve(result);
      };

      let req;
      try {
        req = transportFn(
          {
            hostname,
            port,
            path: urlObj.pathname,
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Connect-Protocol-Version': '1',
              'x-codeium-csrf-token': rawCsrf,
              'Content-Length': bodyBuf.length,
            },
            timeout: effectiveTimeout,
          },
          (res) => {
            const chunks = [];
            res.on('data', (chunk) => chunks.push(chunk));
            res.on('end', () => {
              const rawText = Buffer.concat(chunks).toString('utf8').trim();
              const statusCode = Number(res.statusCode || 0);
              if (statusCode < 200 || statusCode >= 300) {
                done({
                  ok: false,
                  statusCode,
                  error: redactSecretText(`HTTP ${statusCode}: ${rawText.slice(0, 300)}`),
                });
                return;
              }
              if (!rawText) {
                done({ ok: true, statusCode, data: {} });
                return;
              }
              try {
                done({ ok: true, statusCode, data: JSON.parse(rawText) });
              } catch {
                done({
                  ok: false,
                  statusCode,
                  error: 'Invalid JSON response from Language Server',
                });
              }
            });
          }
        );
      } catch (err) {
        done({
          ok: false,
          statusCode: 0,
          error: redactSecretText(err && err.message ? err.message : 'Request init failed'),
        });
        return;
      }

      req.on('timeout', () => {
        try {
          req.destroy();
        } catch {}
        done({
          ok: false,
          statusCode: 0,
          error: `Language Server RPC ${method} timed out`,
        });
      });

      req.on('error', (err) => {
        done({
          ok: false,
          statusCode: 0,
          error: redactSecretText(err && err.message ? err.message : 'RPC error'),
        });
      });

      try {
        req.write(bodyBuf);
        req.end();
      } catch (err) {
        done({
          ok: false,
          statusCode: 0,
          error: redactSecretText(err && err.message ? err.message : 'RPC write error'),
        });
      }
    });
  }

  function retrieveUserQuotaSummary({ forceRefresh = false, timeoutMs } = {}) {
    return call('RetrieveUserQuotaSummary', forceRefresh ? { forceRefresh: true } : {}, timeoutMs);
  }

  function getUserStatus({ timeoutMs } = {}) {
    return call(
      'GetUserStatus',
      {
        metadata: { ideName: 'antigravity', extensionName: 'antigravity', locale: 'en' },
      },
      timeoutMs
    );
  }

  return {
    isConfigured,
    call,
    retrieveUserQuotaSummary,
    getUserStatus,
  };
}

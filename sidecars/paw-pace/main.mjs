#!/usr/bin/env node
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPawPaceDaemon } from '../../src/daemon/paw-pace-daemon.mjs';
import { redactSecretText } from '../../src/shared/fs-safe.mjs';

export function parseCliArgs(argv = process.argv.slice(2), env = process.env) {
  const envPortRaw = Number.parseInt(String((env && env.ANTIGRAVITY_SIDECAR_WEB_PORT) || ''), 10);
  const defaultHttpPort = Number.isInteger(envPortRaw) && envPortRaw > 0 && envPortRaw <= 65535 ? envPortRaw : 0;
  const args = {
    status: false,
    once: false,
    help: false,
    enableCdp: true,
    enableHttp: true,
    httpPort: defaultHttpPort,
    cdpPort: null,
    dataDir: undefined,
  };

  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (flag === '--status') args.status = true;
    else if (flag === '--once') args.once = true;
    else if (flag === '--help' || flag === '-h') args.help = true;
    else if (flag === '--no-cdp') args.enableCdp = false;
    else if (flag === '--no-http') args.enableHttp = false;
    else if (flag === '--port' && argv[i + 1]) {
      args.httpPort = Number(argv[++i]) || 0;
    } else if (flag === '--cdp-port' && argv[i + 1]) {
      args.cdpPort = Number(argv[++i]) || null;
    } else if (flag === '--data-dir' && argv[i + 1]) {
      args.dataDir = path.resolve(argv[++i]);
    }
  }
  return args;
}

function printHelp() {
  console.log(
    [
      'agy-paw-pace sidecar daemon',
      'Usage: node sidecars/paw-pace/main.mjs [options]',
      '',
      'Options:',
      '  --status            Print sanitized status JSON and exit',
      '  --once              Run one collection/CDP scan cycle and exit',
      '  --no-cdp            Disable CDP scanner/injector',
      '  --no-http           Disable local HTTP server',
      '  --port <n>          Local HTTP port on 127.0.0.1 (default: 0)',
      '  --cdp-port <n>      Override Antigravity CDP port',
      '  --data-dir <dir>    Override plugin data directory',
      '  --help, -h          Show this help message',
    ].join('\n')
  );
}

async function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }

  const pluginRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const daemon = createPawPaceDaemon({
    pluginRoot,
    dataDir: opts.dataDir,
    httpPort: opts.httpPort,
    cdpPort: opts.cdpPort,
    enableCdp: opts.enableCdp,
    enableHttp: opts.enableHttp,
  });

  if (opts.status) {
    daemon.store.init();
    console.log(JSON.stringify(daemon.getStatus(), null, 2));
    return;
  }

  if (opts.once) {
    const status = await daemon.runOnce();
    console.log(JSON.stringify(status, null, 2));
    return;
  }

  await daemon.start({ registerSignals: true });
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  main().catch((err) => {
    console.error('[agy-paw-pace] Fatal error:', redactSecretText(err && err.stack ? err.stack : err));
    process.exit(1);
  });
}

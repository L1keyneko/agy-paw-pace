import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ENGINE_MODULE_ORDER = [
  'sleep-schedule.mjs',
  'calibration.mjs',
  'overtime.mjs',
  'pace-calculator.mjs',
  'reset-checkin.mjs',
  'md3-pill-palette.mjs',
  'burn-forecast.mjs',
  'index.mjs',
];

const RENDERER_MODULE_FILES = [
  'bubble-engine.js',
  'sound-engine.js',
  'pet-sprite.js',
  'overlay-styles.js',
  'settings-panel.js',
  'paw-pace-client.js',
];

const SOUND_ASSET_EXTS = new Set(['.opus', '.ogg', '.webm', '.mp3', '.wav']);

function resolveDefaultPluginRoot() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, '..', '..');
}

function makeModuleVar(fileName) {
  return `__mod_${fileName.replace(/\.mjs$/i, '').replace(/[^a-zA-Z0-9]+/g, '_')}`;
}

/**
 * 将单个纯 ESM 引擎模块转换为独立作用域 IIFE，避免跨文件命名冲突。
 */
export function transformEngineModule(source, fileName, modVarByFile) {
  const modVar = modVarByFile[fileName] || makeModuleVar(fileName);
  const reExports = [];
  const namedExports = [];

  let body = String(source || '');

  // 1. 转换 export * from './xxx.mjs';
  body = body.replace(/^export\s+\*\s+from\s+['"]\.\/([^'"]+)['"];?\s*$/gm, (_, relFile) => {
    const depVar = modVarByFile[relFile] || makeModuleVar(relFile);
    reExports.push(depVar);
    return '';
  });

  // 2. 转换 import { ... } from './xxx.mjs';（支持多行）
  body = body.replace(
    /^import\s+\{([\s\S]*?)\}\s+from\s+['"]\.\/([^'"]+)['"];?\s*$/gm,
    (_, specifiers, relFile) => {
      const depVar = modVarByFile[relFile] || makeModuleVar(relFile);
      const destructured = specifiers
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean)
        .map((part) => {
          const aliasMatch = /^([A-Za-z_$][\w$]*)\s+as\s+([A-Za-z_$][\w$]*)$/.exec(part);
          return aliasMatch ? `${aliasMatch[1]}: ${aliasMatch[2]}` : part;
        })
        .join(', ');
      return `const { ${destructured} } = ${depVar};`;
    }
  );

  // 3. 收集并剥离顶层 export 关键字
  body = body.replace(/^export\s+(?:const|let)\s+([A-Za-z_$][\w$]*)\b/gm, (m, name) => {
    namedExports.push(name);
    return m.replace(/^export\s+/, '');
  });

  body = body.replace(/^export\s+(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\b/gm, (m, name) => {
    namedExports.push(name);
    return m.replace(/^export\s+/, '');
  });

  const exportParts = [...reExports];
  if (namedExports.length > 0) {
    exportParts.push(`{ ${namedExports.join(', ')} }`);
  }
  const returnExpr = exportParts.length > 0 ? `Object.assign({}, ${exportParts.join(', ')})` : '{}';

  return `  const ${modVar} = (() => {\n${body}\n    return ${returnExpr};\n  })();`;
}

/**
 * 打包 src/engine/*.mjs 为自包含 IIFE，挂到 globalThis.__AGY_PAW_PACE_ENGINE__。
 */
export function bundleEngineSource(pluginRoot = resolveDefaultPluginRoot()) {
  const engineDir = path.join(path.resolve(pluginRoot), 'src', 'engine');
  const modVarByFile = {};
  for (const file of ENGINE_MODULE_ORDER) {
    modVarByFile[file] = makeModuleVar(file);
  }

  const blocks = [];
  for (const file of ENGINE_MODULE_ORDER) {
    const filePath = path.join(engineDir, file);
    const raw = fs.readFileSync(filePath, 'utf8');
    blocks.push(transformEngineModule(raw, file, modVarByFile));
  }

  const indexVar = modVarByFile['index.mjs'];
  return [
    '(function (root) {',
    "  'use strict';",
    '  const G = root || (typeof globalThis !== "undefined" ? globalThis : window);',
    ...blocks,
    `  G.__AGY_PAW_PACE_ENGINE__ = ${indexVar};`,
    '})(typeof window !== "undefined" ? window : globalThis);',
  ].join('\n');
}

/**
 * 打包 src/shared/i18n.mjs 为自包含 IIFE，挂到 globalThis.__AGY_PAW_PACE_I18N__ 与 __AGY_PAW_PACE_MODS__.i18n。
 */
export function bundleI18nSource(pluginRoot = resolveDefaultPluginRoot()) {
  const i18nPath = path.join(path.resolve(pluginRoot), 'src', 'shared', 'i18n.mjs');
  const raw = fs.readFileSync(i18nPath, 'utf8');
  const modVarByFile = { 'i18n.mjs': '__mod_i18n' };
  const block = transformEngineModule(raw, 'i18n.mjs', modVarByFile);
  return [
    '(function (root) {',
    "  'use strict';",
    '  const G = root || (typeof globalThis !== "undefined" ? globalThis : window);',
    block,
    '  G.__AGY_PAW_PACE_I18N__ = __mod_i18n;',
    '  const mods = (G.__AGY_PAW_PACE_MODS__ = G.__AGY_PAW_PACE_MODS__ || {});',
    '  mods.i18n = __mod_i18n;',
    '})(typeof window !== "undefined" ? window : globalThis);',
  ].join('\n');
}

/**
 * 打包 assets/sounds/ 中的音频文件为 Base64 映射，挂到 globalThis.__AGY_PAW_PACE_SOUND_ASSETS__。
 */
export function bundleSoundAssetsSource(pluginRoot = resolveDefaultPluginRoot()) {
  const soundsDir = path.join(path.resolve(pluginRoot), 'assets', 'sounds');
  const assetMap = {};
  const assetFiles = [];

  if (fs.existsSync(soundsDir)) {
    const entries = fs
      .readdirSync(soundsDir, { withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => entry.name)
      .sort();

    for (const fileName of entries) {
      const ext = path.extname(fileName).toLowerCase();
      if (!SOUND_ASSET_EXTS.has(ext)) continue;
      const soundName = path.basename(fileName, ext);
      if (!soundName) continue;
      const fullPath = path.join(soundsDir, fileName);
      assetMap[soundName] = fs.readFileSync(fullPath).toString('base64');
      assetFiles.push(fullPath);
    }
  }

  const source = [
    '(function (root) {',
    "  'use strict';",
    '  const G = root || (typeof globalThis !== "undefined" ? globalThis : window);',
    `  G.__AGY_PAW_PACE_SOUND_ASSETS__ = ${JSON.stringify(assetMap)};`,
    '})(typeof window !== "undefined" ? window : globalThis);',
  ].join('\n');

  return { source, files: assetFiles, names: Object.keys(assetMap) };
}

/**
 * 打包引擎与全部前端模块为单一可直接执行的注入脚本。
 */
export function bundleRendererSource({
  pluginRoot = resolveDefaultPluginRoot(),
  clientScriptPath,
} = {}) {
  const resolvedRoot = path.resolve(pluginRoot);
  const rendererDir = clientScriptPath
    ? path.dirname(path.resolve(clientScriptPath))
    : path.join(resolvedRoot, 'renderer');

  const soundAssets = bundleSoundAssetsSource(resolvedRoot);
  const files = [...soundAssets.files];
  const chunks = [
    bundleI18nSource(resolvedRoot),
    bundleEngineSource(resolvedRoot),
    soundAssets.source,
  ];

  for (const fileName of RENDERER_MODULE_FILES) {
    const fullPath =
      fileName === 'paw-pace-client.js' && clientScriptPath
        ? path.resolve(clientScriptPath)
        : path.join(rendererDir, fileName);
    if (!fs.existsSync(fullPath)) continue;
    files.push(fullPath);
    chunks.push(fs.readFileSync(fullPath, 'utf8'));
  }

  const source = chunks.join('\n\n');
  const bundleHash = crypto.createHash('sha256').update(source, 'utf8').digest('hex').slice(0, 12);
  return {
    source,
    bundleHash,
    files,
  };
}

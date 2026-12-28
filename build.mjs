import { build } from 'esbuild';
import { readFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'));

const header = `// ==UserScript==
// @name         Endstep 中文汉化
// @name:en      Endstep Chinese Localization
// @namespace    https://endstep.cc/
// @version      ${pkg.version}
// @description  将 endstep.cc 的主要界面与卡牌名称译为简体中文，卡牌规则文本实时取自 mtgch。
// @author       Endstep 中文汉化
// @match        https://endstep.cc/*
// @run-at       document-start
// @noframes
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        GM.xmlHttpRequest
// @grant        GM.getValue
// @grant        GM.setValue
// @grant        GM.registerMenuCommand
// @connect      mtgch.com
// ==/UserScript==
`;

await mkdir(resolve(root, 'dist'), { recursive: true });
await build({
  entryPoints: [resolve(root, 'src/main.js')],
  outfile: resolve(root, 'dist/endstep-zh.user.js'),
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['firefox115'],
  charset: 'utf8',
  legalComments: 'none',
  banner: { js: header },
  logLevel: 'info',
});

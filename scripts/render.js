#!/usr/bin/env node
// Programmatic Remotion render — bypasses the broken --props CLI on Windows.
// Reads inputProps from out/props.json and renders SocialPost to out/social.mp4.

const path = require('path');
const fs = require('fs');
const {bundle} = require('@remotion/bundler');
const {renderMedia, selectComposition} = require('@remotion/renderer');

const ROOT = path.resolve(__dirname, '..');

async function main() {
  const propsPath = path.join(ROOT, 'out', 'props.json');
  const inputProps = JSON.parse(fs.readFileSync(propsPath, 'utf8').replace(/^﻿/, ''));

  console.log('[render] bundling...');
  const serveUrl = await bundle({
    entryPoint: path.join(ROOT, 'src', 'index.ts'),
    webpackOverride: (c) => c,
  });

  console.log('[render] selecting composition');
  const composition = await selectComposition({
    serveUrl,
    id: 'SocialPost',
    inputProps,
  });

  const outputLocation = path.join(ROOT, 'out', 'social.mp4');
  console.log('[render] rendering -> ' + outputLocation);
  await renderMedia({
    composition,
    serveUrl,
    codec: 'h264',
    outputLocation,
    inputProps,
    onProgress: ({progress}) => {
      process.stdout.write(`\r[render] ${(progress * 100).toFixed(0)}%   `);
    },
  });
  process.stdout.write('\n');
  console.log('[render] done');
}

main().catch((e) => {
  console.error('[render] FAILED:', e);
  process.exit(1);
});

#!/usr/bin/env node
// Manage the Instagram long-lived access token for Graph API publishing.
//
// Modes:
//   exchange <short-lived-token>   Exchange a 1-hour short token for a 60-day
//                                  long-lived token, save to .ig_token.json
//   refresh                        Force-refresh the saved long-lived token
//   status                         Show expiry of the saved token
//
// The publisher (post_instagram.js) auto-refreshes when <7 days remain, so
// you typically only run `exchange` once.

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const TOKEN_FILE = path.join(ROOT, '.ig_token.json');
const ENV_FILE = path.join(ROOT, '.env');
const GRAPH = 'https://graph.instagram.com';

function loadEnv() {
  const env = {};
  if (!fs.existsSync(ENV_FILE)) throw new Error(`.env not found at ${ENV_FILE}`);
  for (const line of fs.readFileSync(ENV_FILE, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/);
    if (m) env[m[1]] = m[2].replace(/^['"]|['"]$/g, '').trim();
  }
  return env;
}

function saveToken(t) {
  fs.writeFileSync(TOKEN_FILE, JSON.stringify(t, null, 2));
  console.log(`[ig-token] saved to ${TOKEN_FILE}`);
  console.log(`[ig-token] expires_at: ${t.expires_at}`);
}

async function exchange(short) {
  const env = loadEnv();
  if (!env.IG_APP_SECRET) throw new Error('IG_APP_SECRET missing in .env');
  const url = `${GRAPH}/access_token?grant_type=ig_exchange_token&client_secret=${env.IG_APP_SECRET}&access_token=${short}`;
  const r = await fetch(url);
  const j = await r.json();
  if (!r.ok) throw new Error(`exchange failed: ${JSON.stringify(j)}`);
  saveToken({
    access_token: j.access_token,
    expires_at: new Date(Date.now() + j.expires_in * 1000).toISOString(),
  });
}

async function refresh() {
  if (!fs.existsSync(TOKEN_FILE)) {
    throw new Error('no .ig_token.json yet — run `exchange` first');
  }
  const t = JSON.parse(fs.readFileSync(TOKEN_FILE, 'utf8'));
  const url = `${GRAPH}/refresh_access_token?grant_type=ig_refresh_token&access_token=${t.access_token}`;
  const r = await fetch(url);
  const j = await r.json();
  if (!r.ok) throw new Error(`refresh failed: ${JSON.stringify(j)}`);
  saveToken({
    access_token: j.access_token,
    expires_at: new Date(Date.now() + j.expires_in * 1000).toISOString(),
  });
}

function status() {
  if (!fs.existsSync(TOKEN_FILE)) {
    console.log('no token saved yet');
    return;
  }
  const t = JSON.parse(fs.readFileSync(TOKEN_FILE, 'utf8'));
  const days = (new Date(t.expires_at).getTime() - Date.now()) / 86400000;
  console.log(`expires_at: ${t.expires_at}  (${days.toFixed(1)} days from now)`);
  console.log(`token (first 16 chars): ${t.access_token.slice(0, 16)}...`);
}

async function main() {
  const [mode, ...rest] = process.argv.slice(2);
  switch (mode) {
    case 'exchange':
      if (!rest[0]) {
        console.error('usage: node scripts/ig_token.js exchange <short-lived-token>');
        process.exit(1);
      }
      await exchange(rest[0]);
      break;
    case 'refresh':
      await refresh();
      break;
    case 'status':
      status();
      break;
    default:
      console.log('usage:');
      console.log('  node scripts/ig_token.js exchange <short-lived-token>');
      console.log('  node scripts/ig_token.js refresh');
      console.log('  node scripts/ig_token.js status');
      process.exit(1);
  }
}

main().catch((e) => {
  console.error('[ig-token] FAILED:', e.message);
  process.exit(2);
});

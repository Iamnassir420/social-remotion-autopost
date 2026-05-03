#!/usr/bin/env node
// One-time setup for IG posting via Facebook Graph API.
// Takes a short-lived FB user access token (EAA...), exchanges it for a
// long-lived one, finds the FB Page connected to the IG Business Account,
// extracts the page's long-lived access token + IG User ID, saves to
// .ig_token.json. After this, post_instagram.js can use the page token.
//
// Usage: node scripts/ig_setup.js [short-token]
//        (if omitted, reads from .ig_short_token.txt)

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const ENV_FILE = path.join(ROOT, '.env');
const TOKEN_FILE = path.join(ROOT, '.ig_token.json');
const SHORT_TOKEN_FILE = path.join(ROOT, '.ig_short_token.txt');
const FB = 'https://graph.facebook.com/v23.0';

function loadEnv() {
  if (!fs.existsSync(ENV_FILE)) throw new Error('.env not found');
  const env = {};
  for (const line of fs.readFileSync(ENV_FILE, 'utf8').replace(/^﻿/, '').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/);
    if (m) env[m[1]] = m[2].replace(/^['"]|['"]$/g, '').trim();
  }
  for (const k of ['IG_APP_ID', 'IG_APP_SECRET']) {
    if (!env[k]) throw new Error(`Missing ${k} in .env`);
  }
  return env;
}

async function fbGet(url) {
  const r = await fetch(url);
  const j = await r.json();
  if (!r.ok) throw new Error(`${r.status}: ${JSON.stringify(j)}`);
  return j;
}

async function main() {
  const env = loadEnv();
  let shortToken = process.argv[2];
  if (!shortToken) {
    if (!fs.existsSync(SHORT_TOKEN_FILE)) {
      throw new Error(`provide token as arg, or write to ${SHORT_TOKEN_FILE}`);
    }
    shortToken = fs.readFileSync(SHORT_TOKEN_FILE, 'utf8').trim().replace(/\s+/g, '');
  }
  if (!shortToken.startsWith('EAA')) {
    throw new Error(`expected EAA... token (Facebook Graph), got prefix "${shortToken.slice(0, 4)}..." — use ig_token.js exchange for IGAA tokens`);
  }

  console.log('[setup] exchanging short-lived → long-lived user token');
  const exch = await fbGet(
    `${FB}/oauth/access_token?grant_type=fb_exchange_token` +
      `&client_id=${env.IG_APP_ID}` +
      `&client_secret=${env.IG_APP_SECRET}` +
      `&fb_exchange_token=${shortToken}`
  );
  const longUserToken = exch.access_token;
  console.log(`[setup] long user token OK (~${exch.expires_in ? Math.round(exch.expires_in / 86400) + 'd' : 'never expires'})`);

  console.log('[setup] listing pages');
  const pages = await fbGet(
    `${FB}/me/accounts?fields=id,name,access_token,instagram_business_account&access_token=${longUserToken}`
  );
  if (!pages.data || pages.data.length === 0) {
    throw new Error('no pages returned — make sure you authorized pages_show_list and selected the page in the popup');
  }
  console.log(`[setup] found ${pages.data.length} page(s):`);
  for (const p of pages.data) {
    console.log(`  - ${p.name} (${p.id}) — IG: ${p.instagram_business_account?.id || 'NOT linked'}`);
  }

  const igPage = pages.data.find((p) => p.instagram_business_account);
  if (!igPage) {
    throw new Error('no page has instagram_business_account linked. In Meta dashboard, link your IG to a Facebook Page (Settings → Linked Accounts).');
  }

  const igUserId = igPage.instagram_business_account.id;
  const pageToken = igPage.access_token;

  // Page tokens derived from long-lived user tokens are also long-lived (no expiry).
  const tokenPayload = {
    access_token: pageToken,
    ig_user_id: igUserId,
    page_id: igPage.id,
    page_name: igPage.name,
    type: 'fb_page',
    expires_at: new Date(Date.now() + 365 * 86400000).toISOString(), // page tokens don't expire, mark 1y
  };
  fs.writeFileSync(TOKEN_FILE, JSON.stringify(tokenPayload, null, 2));
  console.log(`[setup] saved page token to ${TOKEN_FILE}`);
  console.log(`[setup] IG User ID: ${igUserId}`);
  console.log(`[setup] Page: ${igPage.name} (${igPage.id})`);

  // Update .env with the correct IG_USER_ID
  let envText = fs.readFileSync(ENV_FILE, 'utf8').replace(/^﻿/, '');
  if (envText.match(/^IG_USER_ID=(.*)$/m)) {
    envText = envText.replace(/^IG_USER_ID=.*$/m, `IG_USER_ID=${igUserId}`);
  } else {
    envText = `IG_USER_ID=${igUserId}\r\n` + envText;
  }
  fs.writeFileSync(ENV_FILE, envText);
  console.log(`[setup] updated IG_USER_ID in .env to ${igUserId}`);
  console.log('[setup] done — you can now run post_instagram.js');
}

main().catch((e) => {
  console.error('[setup] FAILED:', e.message);
  process.exit(1);
});

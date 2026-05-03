#!/usr/bin/env node
// Publish a video to Instagram via the Graph API using a resumable upload
// (no public hosting needed). Posts as a Reel; share_to_feed=true so it also
// appears on the main grid.
//
// Usage:
//   node scripts/post_instagram.js --video <path> --caption <text-or-@file>
//
// Examples:
//   node scripts/post_instagram.js --video out/social.mp4 --caption "Hello world #ai"
//   node scripts/post_instagram.js --video out/social.mp4 --caption @out/ig_caption.txt
//
// Reads .env (IG_USER_ID, IG_APP_ID, IG_APP_SECRET) and .ig_token.json
// (managed by scripts/ig_token.js). Auto-refreshes the long-lived token when
// it has < REFRESH_THRESHOLD_DAYS remaining.

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const TOKEN_FILE = path.join(ROOT, '.ig_token.json');
const ENV_FILE = path.join(ROOT, '.env');
const IG_GRAPH = 'https://graph.instagram.com/v23.0';
const FB_GRAPH = 'https://graph.facebook.com/v23.0';
const RUPLOAD = 'https://rupload.facebook.com/ig-api-upload/v23.0';
const REFRESH_THRESHOLD_DAYS = 7;
const POLL_INTERVAL_MS = 5000;
const POLL_TIMEOUT_MS = 5 * 60 * 1000;

function loadEnv() {
  if (!fs.existsSync(ENV_FILE)) {
    throw new Error(`.env not found at ${ENV_FILE} (copy .env.example and fill it in)`);
  }
  const env = {};
  for (const line of fs.readFileSync(ENV_FILE, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/);
    if (m) env[m[1]] = m[2].replace(/^['"]|['"]$/g, '').trim();
  }
  if (!env.IG_USER_ID) throw new Error('Missing IG_USER_ID in .env');
  return env;
}

function loadToken() {
  if (!fs.existsSync(TOKEN_FILE)) {
    throw new Error(
      `Token file not found: ${TOKEN_FILE}\n` +
        `Run once: node scripts/ig_token.js exchange <short-lived-token-from-meta-dashboard>`
    );
  }
  return JSON.parse(fs.readFileSync(TOKEN_FILE, 'utf8'));
}

function saveToken(t) {
  fs.writeFileSync(TOKEN_FILE, JSON.stringify(t, null, 2));
}

async function refreshIfNeeded(token) {
  // FB Page tokens (from ig_setup.js) don't expire, no refresh path needed.
  if (token.type === 'fb_page') return token;
  const now = Date.now();
  const exp = new Date(token.expires_at).getTime();
  const daysLeft = (exp - now) / 86400000;
  if (daysLeft > REFRESH_THRESHOLD_DAYS) return token;
  console.log(`[ig] token expires in ${daysLeft.toFixed(1)}d — refreshing`);
  const url = `${IG_GRAPH}/refresh_access_token?grant_type=ig_refresh_token&access_token=${token.access_token}`;
  const r = await fetch(url);
  const j = await r.json();
  if (!r.ok) throw new Error(`refresh failed: ${JSON.stringify(j)}`);
  const next = {
    access_token: j.access_token,
    expires_at: new Date(now + j.expires_in * 1000).toISOString(),
  };
  saveToken(next);
  console.log(`[ig] refreshed, new expiry ${next.expires_at}`);
  return next;
}

function pickGraph(token) {
  return token.type === 'fb_page' ? FB_GRAPH : IG_GRAPH;
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--video') out.video = argv[++i];
    else if (a === '--caption') out.caption = argv[++i];
    else if (a === '--no-share-to-feed') out.shareToFeed = false;
  }
  return out;
}

function readCaption(arg) {
  if (!arg) return '';
  if (arg.startsWith('@')) {
    const p = arg.slice(1);
    return fs.readFileSync(path.isAbsolute(p) ? p : path.join(ROOT, p), 'utf8').trim();
  }
  return arg;
}

async function createContainer({igUserId, accessToken, caption, shareToFeed, graph}) {
  const params = new URLSearchParams({
    media_type: 'REELS',
    upload_type: 'resumable',
    caption,
    share_to_feed: shareToFeed === false ? 'false' : 'true',
    access_token: accessToken,
  });
  const r = await fetch(`${graph}/${igUserId}/media`, {method: 'POST', body: params});
  const j = await r.json();
  if (!r.ok) throw new Error(`createContainer failed: ${JSON.stringify(j)}`);
  return j;
}

async function uploadFile({containerId, accessToken, videoPath}) {
  const stat = fs.statSync(videoPath);
  const buf = fs.readFileSync(videoPath);
  const r = await fetch(`${RUPLOAD}/${containerId}`, {
    method: 'POST',
    headers: {
      Authorization: `OAuth ${accessToken}`,
      offset: '0',
      file_size: String(stat.size),
      'Content-Type': 'application/octet-stream',
    },
    body: buf,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`upload failed (${r.status}): ${JSON.stringify(j)}`);
  return j;
}

async function pollUntilFinished({containerId, accessToken, graph}) {
  const start = Date.now();
  while (Date.now() - start < POLL_TIMEOUT_MS) {
    const r = await fetch(
      `${graph}/${containerId}?fields=status_code,status&access_token=${accessToken}`
    );
    const j = await r.json();
    if (!r.ok) throw new Error(`status check failed: ${JSON.stringify(j)}`);
    console.log(`[ig] status ${j.status_code}`);
    if (j.status_code === 'FINISHED') return j;
    if (j.status_code === 'ERROR' || j.status_code === 'EXPIRED') {
      throw new Error(`processing ${j.status_code}: ${JSON.stringify(j)}`);
    }
    await new Promise((res) => setTimeout(res, POLL_INTERVAL_MS));
  }
  throw new Error(`timed out after ${POLL_TIMEOUT_MS / 1000}s waiting for FINISHED`);
}

async function publish({igUserId, accessToken, containerId, graph}) {
  const params = new URLSearchParams({
    creation_id: containerId,
    access_token: accessToken,
  });
  const r = await fetch(`${graph}/${igUserId}/media_publish`, {method: 'POST', body: params});
  const j = await r.json();
  if (!r.ok) throw new Error(`publish failed: ${JSON.stringify(j)}`);
  return j;
}

async function fetchPermalink({mediaId, accessToken, graph}) {
  const r = await fetch(`${graph}/${mediaId}?fields=permalink&access_token=${accessToken}`);
  const j = await r.json();
  return r.ok ? j.permalink : null;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.video) {
    console.error('Usage: node scripts/post_instagram.js --video <path> --caption <text-or-@file>');
    process.exit(1);
  }
  const videoPath = path.isAbsolute(args.video) ? args.video : path.join(ROOT, args.video);
  if (!fs.existsSync(videoPath)) throw new Error(`video not found: ${videoPath}`);
  const sizeMB = (fs.statSync(videoPath).size / 1024 / 1024).toFixed(1);
  const caption = readCaption(args.caption);

  const env = loadEnv();
  let token = await refreshIfNeeded(loadToken());
  const graph = pickGraph(token);
  const igUserId = token.ig_user_id || env.IG_USER_ID;
  console.log(`[ig] using ${token.type === 'fb_page' ? 'FB Page' : 'IG-direct'} flow, IG user id ${igUserId}`);

  console.log(`[ig] creating container for ${path.basename(videoPath)} (${sizeMB} MB)`);
  const container = await createContainer({
    igUserId,
    accessToken: token.access_token,
    caption,
    shareToFeed: args.shareToFeed,
    graph,
  });
  console.log(`[ig] container id ${container.id}`);

  console.log('[ig] uploading video bytes...');
  await uploadFile({
    containerId: container.id,
    accessToken: token.access_token,
    videoPath,
  });

  console.log('[ig] polling status (typically 30-60s for a 15s clip)...');
  await pollUntilFinished({containerId: container.id, accessToken: token.access_token, graph});

  console.log('[ig] publishing...');
  const pub = await publish({
    igUserId,
    accessToken: token.access_token,
    containerId: container.id,
    graph,
  });
  const permalink = await fetchPermalink({mediaId: pub.id, accessToken: token.access_token, graph});
  console.log(`[ig] published media id ${pub.id}`);
  if (permalink) console.log(`[ig] permalink ${permalink}`);
}

main().catch((e) => {
  console.error('[ig] FAILED:', e.message);
  process.exit(2);
});

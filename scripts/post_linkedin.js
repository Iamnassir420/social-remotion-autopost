#!/usr/bin/env node
// Publish a video to LinkedIn via the v2 Assets + UGC Posts API.
// 1. registerUpload → get uploadUrl + asset URN
// 2. PUT video bytes
// 3. POST /v2/ugcPosts with author + media reference
//
// Usage:
//   node scripts/post_linkedin.js --video <path> --caption <text-or-@file>
//
// Reads .li_token.json (created by the one-time token bootstrap):
//   { access_token, author_urn ("urn:li:person:..."), expires_at }

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const TOKEN_FILE = path.join(ROOT, '.li_token.json');
const API = 'https://api.linkedin.com';

function loadToken() {
  if (!fs.existsSync(TOKEN_FILE)) {
    throw new Error(
      `Token file not found: ${TOKEN_FILE}\n` +
        `Generate one at https://www.linkedin.com/developers/tools/oauth/token-generator with scopes w_member_social, openid, profile, email`
    );
  }
  const t = JSON.parse(fs.readFileSync(TOKEN_FILE, 'utf8').replace(/^﻿/, ''));
  if (!t.access_token || !t.author_urn) {
    throw new Error('.li_token.json missing access_token or author_urn');
  }
  const daysLeft = (new Date(t.expires_at).getTime() - Date.now()) / 86400000;
  if (daysLeft < 0) throw new Error(`token expired ${(-daysLeft).toFixed(1)}d ago — regenerate`);
  if (daysLeft < 7) console.warn(`[li] WARNING: token expires in ${daysLeft.toFixed(1)} days`);
  return t;
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--video') out.video = argv[++i];
    else if (a === '--caption') out.caption = argv[++i];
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

async function registerUpload({accessToken, authorUrn}) {
  const body = {
    registerUploadRequest: {
      recipes: ['urn:li:digitalmediaRecipe:feedshare-video'],
      owner: authorUrn,
      serviceRelationships: [
        {identifier: 'urn:li:userGeneratedContent', relationshipType: 'OWNER'},
      ],
      supportedUploadMechanism: ['SYNCHRONOUS_UPLOAD'],
    },
  };
  const r = await fetch(`${API}/v2/assets?action=registerUpload`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'X-Restli-Protocol-Version': '2.0.0',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`registerUpload failed (${r.status}): ${JSON.stringify(j)}`);
  const upload =
    j.value.uploadMechanism['com.linkedin.digitalmedia.uploading.MediaUploadHttpRequest'];
  return {uploadUrl: upload.uploadUrl, headers: upload.headers || {}, assetUrn: j.value.asset};
}

async function uploadBytes({uploadUrl, headers, accessToken, videoPath}) {
  const buf = fs.readFileSync(videoPath);
  const r = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/octet-stream',
      ...headers,
    },
    body: buf,
  });
  if (!r.ok) {
    const text = await r.text().catch(() => '');
    throw new Error(`upload failed (${r.status}): ${text}`);
  }
}

async function createUgcPost({accessToken, authorUrn, caption, assetUrn}) {
  const body = {
    author: authorUrn,
    lifecycleState: 'PUBLISHED',
    specificContent: {
      'com.linkedin.ugc.ShareContent': {
        shareCommentary: {text: caption || ''},
        shareMediaCategory: 'VIDEO',
        media: [
          {
            status: 'READY',
            media: assetUrn,
            title: {text: 'Social Autopost'},
          },
        ],
      },
    },
    visibility: {'com.linkedin.ugc.MemberNetworkVisibility': 'PUBLIC'},
  };
  const r = await fetch(`${API}/v2/ugcPosts`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'X-Restli-Protocol-Version': '2.0.0',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`ugcPosts failed (${r.status}): ${JSON.stringify(j)}`);
  // LinkedIn returns the post URN in the x-restli-id header (urn:li:share:...)
  return r.headers.get('x-restli-id') || j.id;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.video) {
    console.error('Usage: node scripts/post_linkedin.js --video <path> --caption <text-or-@file>');
    process.exit(1);
  }
  const videoPath = path.isAbsolute(args.video) ? args.video : path.join(ROOT, args.video);
  if (!fs.existsSync(videoPath)) throw new Error(`video not found: ${videoPath}`);
  const sizeMB = (fs.statSync(videoPath).size / 1024 / 1024).toFixed(1);
  const caption = readCaption(args.caption);
  const token = loadToken();

  console.log(`[li] author ${token.author_urn} (${token.name})`);
  console.log(`[li] registerUpload for ${path.basename(videoPath)} (${sizeMB} MB)`);
  const reg = await registerUpload({
    accessToken: token.access_token,
    authorUrn: token.author_urn,
  });
  console.log(`[li] asset ${reg.assetUrn}`);

  console.log('[li] uploading video bytes (sync, single PUT)...');
  await uploadBytes({
    uploadUrl: reg.uploadUrl,
    headers: reg.headers,
    accessToken: token.access_token,
    videoPath,
  });
  console.log('[li] upload OK');

  // LinkedIn needs a moment to process the asset before posting.
  console.log('[li] waiting 10s for asset processing...');
  await new Promise((r) => setTimeout(r, 10000));

  console.log('[li] creating UGC post...');
  const shareUrn = await createUgcPost({
    accessToken: token.access_token,
    authorUrn: token.author_urn,
    caption,
    assetUrn: reg.assetUrn,
  });
  console.log(`[li] published ${shareUrn}`);
  // Build a viewable URL from the share URN
  const id = shareUrn?.split(':').pop();
  if (id) console.log(`[li] permalink https://www.linkedin.com/feed/update/${shareUrn}/`);
}

main().catch((e) => {
  console.error('[li] FAILED:', e.message);
  process.exit(2);
});

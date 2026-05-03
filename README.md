# social-remotion-autopost

An end-to-end agentic content pipeline. One command takes a static poster image
plus a few lines of copy and produces a polished 30-second social video — Ken
Burns motion, kinetic headline reveals, AI voice-over, ducked background music
— then publishes it to **LinkedIn**, **X**, and **Instagram**.

Designed to run unattended on a 6-hour schedule.

## What it does

```
   ChatGPT (poster + copy)         pixabay / local mp3
              │                            │
              ▼                            ▼
       public/social_poster_*.png   public/pixabay_*.mp3
              │                            │
              └──────────┬─────────────────┘
                         ▼
                   out/props.json
                         │
                         ▼
              scripts/gen_vo.js   (msedge-tts → public/vo_*.mp3)
                         │
                         ▼
              scripts/render.js   (Remotion → out/social.mp4)
                         │
            ┌────────────┼────────────┐
            ▼            ▼            ▼
    post_instagram   post_linkedin    (X via your tool of choice)
    .js              .js
```

- **Remotion compositions** (`src/SocialPost.tsx`, `src/ApoVideo.tsx`) — React
  components rendered to MP4. Square 1080×1080 for IG/LinkedIn feed, 9:16
  vertical variant for Reels/Shorts. Hard-cut word-by-word headline reveals,
  staggered numbered bullets, accent-color flash on transitions, breathing
  vignette synced with bullet entries, optional Ken Burns multi-image
  crossfades.
- **AI voice-over** (`scripts/gen_vo.js`) — Microsoft Edge Neural TTS
  (`en-US-GuyNeural` by default) generates an MP3 from the on-screen text;
  no API key required. Background music ducks automatically while VO plays.
- **Instagram publishing** (`scripts/post_instagram.js`) — uses the Facebook
  Graph API resumable upload flow to post Reels with `share_to_feed=true`. No
  hosted media URL needed. Auto-refreshes the long-lived access token.
- **LinkedIn publishing** (`scripts/post_linkedin.js`) — uses `/v2/assets` +
  `/v2/ugcPosts` with a single PUT upload.
- **Orchestrator** (`scripts/run_autopost.ps1`) — picks a fresh poster + music
  track that weren't used last run, refreshes `out/props.json`, renders if no
  recent video exists, then posts to each platform with a retry.

## Setup

```bash
git clone https://github.com/<your-user>/social-remotion-autopost.git
cd social-remotion-autopost
npm install
cp .env.example .env   # fill in the Meta app values
```

### Instagram

1. Create a Meta app at <https://developers.facebook.com/apps>, add the
   **Instagram Graph API** product, link your IG Business account to a
   Facebook Page (Settings → Linked Accounts).
2. Generate a short-lived **user access token** (`EAA…`) in the Graph API
   Explorer with scopes `instagram_basic`, `instagram_content_publish`,
   `pages_show_list`, `pages_read_engagement`.
3. Save it to `.ig_short_token.txt` then run once:
   ```bash
   node scripts/ig_setup.js
   ```
   This exchanges it for a long-lived FB Page token, finds your linked IG
   Business account, and writes `.ig_token.json`.

### LinkedIn

1. Register an app at <https://www.linkedin.com/developers> with scopes
   `w_member_social`, `openid`, `profile`, `email`.
2. Generate an access token at
   <https://www.linkedin.com/developers/tools/oauth/token-generator>.
3. Save it (and your `urn:li:person:…` URN) into `.li_token.json`:
   ```json
   {
     "access_token": "AQX…",
     "author_urn": "urn:li:person:abc123",
     "name": "Your Name",
     "expires_at": "2026-12-31T00:00:00.000Z"
   }
   ```

## Use

```bash
# preview the composition in Remotion Studio
npm run preview

# generate a voice-over from out/props.json and bake it into the props
npm run vo

# render the MP4 to out/social.mp4
npm run render

# post to each platform
npm run post:ig
npm run post:li

# or run the whole orchestrator (Windows / PowerShell 5.1+)
pwsh -File scripts/run_autopost.ps1
```

`out/props.json` shape (everything optional except `imagePath` and `headline`):

```json
{
  "imagePath": "social_poster_20260503-0615.png",
  "imagePaths": [],
  "headline": "AI just changed the game again",
  "subline": "Here is what actually matters for creators",
  "bullets": ["Hook", "Insight", "Action"],
  "closingLine": "Save this. Use it.",
  "musicPath": "pixabay_20260503-0612_synthwave_nature.mp3",
  "voPath": null,
  "sfxPath": null
}
```

## Stack

- **Remotion 4** for programmatic video. The included `scripts/render.js` calls
  `bundle()` + `renderMedia()` directly because the `--props` CLI flag is
  broken on Windows in 4.0.451 — the JS path is the reliable one.
- **msedge-tts** for free Neural TTS voice-over (no API key).
- **Node 18+** (uses native `fetch`).
- **PowerShell 5.1+** for the orchestrator (Windows). Same flow can be ported
  to bash; the platform-posting scripts are pure Node.

## Notes

- This repo ships only the source. `.env`, OAuth tokens, generated posters,
  music, voice-over, and rendered videos are all gitignored — you bring your
  own.
- Music tracks I use locally are royalty-free from Pixabay; pick whatever fits
  your brand and drop them in `public/pixabay_*.mp3` (or change the glob in
  `run_autopost.ps1`).

## License

MIT.

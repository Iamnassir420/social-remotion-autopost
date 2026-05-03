#!/usr/bin/env node
// Generate a voice-over MP3 from text via Microsoft Edge Neural TTS (free, no API key).
// Default voice: en-US-AndrewNeural — natural young-adult male, ~20s sounding.
//
// Usage:
//   node scripts/gen_vo.js --text "Hello world" --out public/vo_<stamp>.mp3
//   node scripts/gen_vo.js --text-file out/vo_script.txt --out public/vo_<stamp>.mp3
//   node scripts/gen_vo.js --text "..." --voice en-US-EricNeural --rate "+0%" --pitch "+0Hz"
//
// Voice options for "young male" (all free via Edge):
//   en-US-AndrewNeural        warm, conversational, ~22-25 sounding (DEFAULT)
//   en-US-EricNeural          clear, casual, ~20-22 sounding
//   en-US-AndrewMultilingualNeural   slightly deeper but still young
//   en-US-BrandonNeural       relaxed, ~25 sounding
//   en-GB-RyanNeural          British, young
//   en-AU-WilliamNeural       Australian, young

const fs = require('fs');
const path = require('path');
const {MsEdgeTTS, OUTPUT_FORMAT} = require('msedge-tts');

const ROOT = path.resolve(__dirname, '..');

function parseArgs(argv) {
  // Defaults tuned for "young male, expressive, loud":
  //   voice = en-US-GuyNeural — confident, podcast-like ~25 male
  //   rate  = +12%             — energetic delivery
  //   pitch = +2Hz             — slight lift for excitement
  //   volume = +60%            — loudness boost via SSML prosody
  const out = {
    voice: 'en-US-GuyNeural',
    rate: '+12%',
    pitch: '+2Hz',
    volume: '+60%',
    fromProps: false,
    updateProps: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--text') out.text = argv[++i];
    else if (a === '--text-file') out.textFile = argv[++i];
    else if (a === '--from-props') out.fromProps = true;
    else if (a === '--props-path') out.propsPath = argv[++i];
    else if (a === '--update-props') out.updateProps = true;
    else if (a === '--out') out.out = argv[++i];
    else if (a === '--voice') out.voice = argv[++i];
    else if (a === '--rate') out.rate = argv[++i];
    else if (a === '--pitch') out.pitch = argv[++i];
    else if (a === '--volume') out.volume = argv[++i];
  }
  return out;
}

// Build a clean VO narration that recites the on-screen text in order.
// Output is plain text with periods/commas controlling natural pauses.
function buildVoScriptFromProps(props) {
  const parts = [];
  if (props.headline) parts.push(props.headline.replace(/\s+/g, ' ').trim() + '.');
  if (props.subline) parts.push(props.subline.replace(/\s+/g, ' ').trim() + '.');
  const bullets = (props.bullets || []).filter(Boolean).slice(0, 3);
  if (bullets.length === 3) {
    parts.push('Three things to know.');
    parts.push('One. ' + bullets[0].replace(/[.]+$/, '') + '.');
    parts.push('Two. ' + bullets[1].replace(/[.]+$/, '') + '.');
    parts.push('Three. ' + bullets[2].replace(/[.]+$/, '') + '.');
  } else if (bullets.length > 0) {
    bullets.forEach((b, i) => parts.push((i === 0 ? 'Here is what matters. ' : '') + b.replace(/[.]+$/, '') + '.'));
  }
  if (props.closingLine) parts.push(props.closingLine.replace(/\s+/g, ' ').trim() + '.');
  return parts.join(' ');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  let text = args.text;
  let propsAbsPath = null;
  let props = null;
  if (args.fromProps) {
    propsAbsPath = args.propsPath
      ? (path.isAbsolute(args.propsPath) ? args.propsPath : path.join(ROOT, args.propsPath))
      : path.join(ROOT, 'out', 'props.json');
    if (!fs.existsSync(propsAbsPath)) {
      console.error(`--from-props but ${propsAbsPath} not found`);
      process.exit(1);
    }
    props = JSON.parse(fs.readFileSync(propsAbsPath, 'utf8').replace(/^﻿/, ''));
    text = buildVoScriptFromProps(props);
    console.log(`[vo] script built from props: "${text.slice(0, 100)}..."`);
  }
  if (!text && args.textFile) {
    const p = path.isAbsolute(args.textFile) ? args.textFile : path.join(ROOT, args.textFile);
    text = fs.readFileSync(p, 'utf8').replace(/^﻿/, '').trim();
  }
  if (!text) {
    console.error('Usage:');
    console.error('  node scripts/gen_vo.js --from-props [--update-props]                   (recommended: VO matches on-screen text)');
    console.error('  node scripts/gen_vo.js --text "..." --out public/vo_<stamp>.mp3');
    console.error('  node scripts/gen_vo.js --text-file out/vo_script.txt --out public/vo_<stamp>.mp3');
    process.exit(1);
  }
  // Default output when --from-props: public/vo_<stamp>.mp3
  if (!args.out && args.fromProps) {
    const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '').replace(/(\d{8})(\d{4})/, '$1-$2');
    args.out = `public/vo_${stamp}.mp3`;
  }
  if (!args.out) {
    console.error('Missing --out path (e.g., public/vo_20260429-1942.mp3)');
    process.exit(1);
  }
  const outPath = path.isAbsolute(args.out) ? args.out : path.join(ROOT, args.out);

  // Strip any HTML/markdown that would confuse SSML
  const cleanText = text
    .replace(/[#*_`>]/g, '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  console.log(`[vo] voice=${args.voice} rate=${args.rate} pitch=${args.pitch} volume=${args.volume}`);
  console.log(`[vo] chars=${cleanText.length}`);
  console.log(`[vo] out=${outPath}`);

  const tts = new MsEdgeTTS();
  await tts.setMetadata(args.voice, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3);

  const outDir = path.dirname(outPath);
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, {recursive: true});

  // Use the streaming API for direct file-path control.
  const ttsStream = tts.toStream(cleanText, {
    rate: args.rate,
    pitch: args.pitch,
    volume: args.volume,
  });

  await new Promise((resolve, reject) => {
    const writeStream = fs.createWriteStream(outPath);
    ttsStream.audioStream.pipe(writeStream);
    ttsStream.audioStream.on('end', () => writeStream.end());
    writeStream.on('finish', resolve);
    writeStream.on('error', reject);
    ttsStream.audioStream.on('error', reject);
    // safety timeout
    setTimeout(() => reject(new Error('TTS timed out after 60s')), 60000);
  });

  if (!fs.existsSync(outPath)) {
    throw new Error(`expected output at ${outPath} but not found`);
  }
  const stat = fs.statSync(outPath);
  if (stat.size < 1024) {
    throw new Error(`output too small (${stat.size} bytes) - TTS likely failed`);
  }
  console.log(`[vo] generated ${(stat.size / 1024).toFixed(1)} KB at ${outPath}`);

  // If --update-props, write voPath back into props.json so render.js picks it up.
  if (args.updateProps && propsAbsPath && props) {
    const filename = path.basename(outPath);
    props.voPath = filename;
    fs.writeFileSync(propsAbsPath, JSON.stringify(props, null, 2));
    console.log(`[vo] updated ${propsAbsPath} voPath=${filename}`);
  }
}

main().catch((e) => {
  console.error('[vo] FAILED:', e.message);
  process.exit(2);
});

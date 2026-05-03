import React from 'react';
import {
  AbsoluteFill,
  Audio,
  Img,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import {z} from 'zod';

export const FPS = 30;
export const WIDTH = 1080;
export const HEIGHT = 1080;
export const TOTAL_FRAMES = 900; // 30 seconds @ 30fps

export const socialPostSchema = z.object({
  // Single hero image (backward-compat). If imagePaths is provided, it overrides.
  imagePath: z.string(),
  // NEW: array of 2-4 images that cycle through the video with crossfades.
  // Each image still gets Ken Burns motion. If empty/missing, falls back to imagePath.
  imagePaths: z.array(z.string()).default([]),
  headline: z.string(),
  subline: z.string(),
  bullets: z.array(z.string()).default([]),
  closingLine: z.string().default(''),
  musicPath: z.string().nullable(),
  sfxPath: z.string().nullable(),
  voPath: z.string().nullable().default(null),
});

export const defaultProps: z.infer<typeof socialPostSchema> = {
  imagePath: staticFile('placeholder.jpg'),
  imagePaths: [],
  headline: 'AI just changed the game again',
  subline: 'Here is what actually matters for creators',
  bullets: [],
  closingLine: '',
  musicPath: null,
  sfxPath: null,
  voPath: null,
};

const resolveImageSrc = (src: string): string => {
  if (/^(https?:|data:|blob:)/.test(src)) return src;
  const cleaned = src.replace(/^\.?\//, '');
  return staticFile(cleaned);
};

// Single image with per-segment Ken Burns motion. Used as a layer; the parent
// composes 1..N layers with crossfades. The seed varies the motion path so
// each image looks different.
const SingleKenBurns: React.FC<{src: string; seed: number; durationFrames: number}> = ({
  src,
  seed,
  durationFrames,
}) => {
  const frame = useCurrentFrame();
  // Vary motion characteristics by seed so each image moves differently.
  const dirX = seed % 2 === 0 ? 1 : -1;
  const dirY = (seed + 1) % 2 === 0 ? 1 : -1;
  const scaleStart = 1.0 + (seed % 3) * 0.02;
  const scaleEnd = 1.18 + ((seed + 1) % 3) * 0.04;
  const scale = interpolate(
    frame,
    [0, durationFrames],
    [scaleStart, scaleEnd],
    {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'}
  );
  const tx = interpolate(
    frame,
    [0, durationFrames * 0.5, durationFrames],
    [0, dirX * 25, dirX * 35],
    {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'}
  );
  const ty = interpolate(
    frame,
    [0, durationFrames * 0.5, durationFrames],
    [0, dirY * 15, dirY * 25],
    {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'}
  );
  const rot = interpolate(
    frame,
    [0, durationFrames * 0.5, durationFrames],
    [(seed % 2 ? -0.3 : 0.3), (seed % 2 ? 0.4 : -0.4), (seed % 2 ? -0.2 : 0.2)],
    {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'}
  );
  const brightness = interpolate(
    frame,
    [0, durationFrames * 0.5, durationFrames],
    [1.0, 1.05, 0.95],
    {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'}
  );
  return (
    <Img
      src={resolveImageSrc(src)}
      style={{
        width: '100%',
        height: '100%',
        objectFit: 'cover',
        transform: `translate(${tx}px, ${ty}px) scale(${scale}) rotate(${rot}deg)`,
        transformOrigin: 'center center',
        filter: `brightness(${brightness})`,
      }}
    />
  );
};

const KenBurnsLayer: React.FC<{srcs: string[]}> = ({srcs}) => {
  const frame = useCurrentFrame();
  const n = Math.max(1, srcs.length);
  // Each image gets equal share of TOTAL_FRAMES. Crossfade window = 30 frames (1s).
  const segLen = TOTAL_FRAMES / n;
  const fade = 30; // 1s crossfade

  // Vignette breathing pulse synced with bullet entries (6s, 8s, 10s)
  const vignette = interpolate(
    frame,
    [0, 165, 180, 255, 285, 345, TOTAL_FRAMES],
    [0.55, 0.55, 0.7, 0.55, 0.7, 0.55, 0.92],
    {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'}
  );

  return (
    <AbsoluteFill>
      {srcs.map((src, i) => {
        const segStart = i * segLen;
        const segEnd = (i + 1) * segLen;
        // Crossfade in over `fade` frames; crossfade out over `fade` frames at segEnd.
        // First image starts opaque, last image stays opaque to end.
        const fadeIn = i === 0
          ? 1
          : interpolate(frame, [segStart - fade / 2, segStart + fade / 2], [0, 1], {
              extrapolateLeft: 'clamp',
              extrapolateRight: 'clamp',
            });
        const fadeOut = i === n - 1
          ? 1
          : interpolate(frame, [segEnd - fade / 2, segEnd + fade / 2], [1, 0], {
              extrapolateLeft: 'clamp',
              extrapolateRight: 'clamp',
            });
        const opacity = Math.min(fadeIn, fadeOut);
        if (opacity <= 0) return null;
        return (
          <AbsoluteFill key={`${src}-${i}`} style={{opacity}}>
            <SingleKenBurns src={src} seed={i + 1} durationFrames={segLen + fade} />
          </AbsoluteFill>
        );
      })}
      {/* Soft vignette that breathes */}
      <AbsoluteFill
        style={{
          background: `radial-gradient(circle at center, rgba(0,0,0,0) 35%, rgba(0,0,0,${vignette * 0.55}) 100%)`,
          pointerEvents: 'none',
        }}
      />
      {/* Bottom gradient for text legibility */}
      <AbsoluteFill
        style={{
          background:
            'linear-gradient(to bottom, rgba(0,0,0,0) 25%, rgba(0,0,0,0.55) 55%, rgba(0,0,0,0.88) 100%)',
        }}
      />
    </AbsoluteFill>
  );
};

const ACCENT = '#D4FF00'; // neon yellow-green
const INK = '#0A0A0A'; // near-black

const HeadlineWords: React.FC<{text: string; startFrame: number}> = ({text, startFrame}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const words = text.split(' ');

  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: '0 14px',
        rowGap: 4,
        maxWidth: 920,
      }}
    >
      {words.map((word, i) => {
        const wordStart = startFrame + i * 3;
        // Hard-cut snap: very stiff spring so reveal is punchy, not graceful
        const progress = spring({
          frame: frame - wordStart,
          fps,
          config: {damping: 200, stiffness: 800, mass: 0.5},
        });
        const opacity = progress > 0.5 ? 1 : 0; // hard cut style
        const tx = interpolate(progress, [0, 1], [-30, 0], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        });
        return (
          <span
            key={`${word}-${i}`}
            style={{
              display: 'inline-block',
              transform: `translateX(${tx}px) skewX(-3deg)`,
              opacity,
              fontSize: 78,
              fontWeight: 900,
              color: ACCENT,
              lineHeight: 0.95,
              letterSpacing: -3,
              textTransform: 'uppercase',
              fontFamily: '"Anton","Impact","Arial Black",sans-serif',
              textShadow: '4px 4px 0 ' + INK + ', 0 2px 12px rgba(0,0,0,0.7)',
              WebkitTextStroke: '2px ' + INK,
            }}
          >
            {word}
          </span>
        );
      })}
    </div>
  );
};

const Subline: React.FC<{text: string; startFrame: number}> = ({text, startFrame}) => {
  const frame = useCurrentFrame();
  const progress = spring({
    frame: frame - startFrame,
    fps: 30,
    config: {damping: 200, stiffness: 600, mass: 0.5},
  });
  const opacity = progress > 0.5 ? 1 : 0;

  return (
    <div
      style={{
        marginTop: 16,
        opacity,
        background: ACCENT,
        color: INK,
        padding: '8px 18px 10px 18px',
        fontSize: 26,
        fontWeight: 700,
        maxWidth: 920,
        lineHeight: 1.2,
        fontFamily: '"Inter","Helvetica Neue",Arial,sans-serif',
        textTransform: 'none',
        letterSpacing: -0.4,
        boxShadow: '6px 6px 0 ' + INK,
      }}
    >
      {text}
    </div>
  );
};

const Bullet: React.FC<{text: string; startFrame: number; index: number}> = ({
  text,
  startFrame,
  index,
}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const progress = spring({
    frame: frame - startFrame,
    fps,
    config: {damping: 200, stiffness: 700, mass: 0.5},
  });
  const opacity = progress > 0.5 ? 1 : 0; // hard-cut snap
  const tx = interpolate(progress, [0, 1], [-25, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <div
      style={{
        marginTop: 12,
        transform: `translateX(${tx}px)`,
        opacity,
        display: 'flex',
        alignItems: 'stretch',
        gap: 12,
        maxWidth: 920,
      }}
    >
      {/* Numbered black square with yellow number */}
      <span
        style={{
          flex: '0 0 56px',
          height: 56,
          background: INK,
          color: ACCENT,
          fontWeight: 900,
          fontSize: 30,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontFamily: '"Anton","Impact","Arial Black",sans-serif',
          letterSpacing: -1,
          boxShadow: '4px 4px 0 ' + ACCENT,
        }}
      >
        0{index + 1}
      </span>
      {/* Bullet text on white-ish background for legibility */}
      <span
        style={{
          padding: '8px 14px',
          fontSize: 26,
          fontWeight: 800,
          color: '#fff',
          lineHeight: 1.15,
          background: 'rgba(0,0,0,0.85)',
          fontFamily: '"Inter","Helvetica Neue",Arial,sans-serif',
          letterSpacing: -0.3,
          textTransform: 'uppercase',
          display: 'flex',
          alignItems: 'center',
          flex: 1,
        }}
      >
        {text}
      </span>
    </div>
  );
};

const ClosingLine: React.FC<{text: string; startFrame: number}> = ({text, startFrame}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const progress = spring({
    frame: frame - startFrame,
    fps,
    config: {damping: 200, stiffness: 600, mass: 0.5},
  });
  const opacity = progress > 0.5 ? 1 : 0;
  const tx = interpolate(progress, [0, 1], [-20, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  if (!text) return null;
  return (
    <div
      style={{
        marginTop: 22,
        transform: `translateX(${tx}px)`,
        opacity,
        display: 'flex',
        alignItems: 'stretch',
        gap: 0,
        maxWidth: 920,
      }}
    >
      <span style={{width: 8, background: ACCENT}} />
      <span
        style={{
          padding: '12px 18px',
          background: INK,
          color: ACCENT,
          fontSize: 26,
          fontWeight: 800,
          lineHeight: 1.2,
          fontFamily: '"Inter","Helvetica Neue",Arial,sans-serif',
          textTransform: 'uppercase',
          letterSpacing: -0.3,
        }}
      >
        {text}
      </span>
    </div>
  );
};

// Top tag bar — bullet-separated lockup like "● BREAKING ● AI NEWS ● 04.29.2026"
const TopTag: React.FC<{startFrame: number; items: string[]}> = ({startFrame, items}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const progress = spring({
    frame: frame - startFrame,
    fps,
    config: {damping: 200, stiffness: 600, mass: 0.5},
  });
  const opacity = progress > 0.5 ? 1 : 0;
  return (
    <div
      style={{
        position: 'absolute',
        top: 50,
        left: 50,
        opacity,
        background: ACCENT,
        color: INK,
        padding: '8px 18px',
        fontSize: 18,
        fontWeight: 900,
        letterSpacing: 1.5,
        fontFamily: '"Inter","Helvetica Neue",Arial,sans-serif',
        textTransform: 'uppercase',
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        boxShadow: '4px 4px 0 ' + INK,
      }}
    >
      {items.map((it, i) => (
        <React.Fragment key={i}>
          {i > 0 ? <span style={{color: INK}}>•</span> : null}
          <span>{it}</span>
        </React.Fragment>
      ))}
    </div>
  );
};

export const SocialPost: React.FC<z.infer<typeof socialPostSchema>> = ({
  imagePath,
  imagePaths,
  headline,
  subline,
  bullets,
  closingLine,
  musicPath,
  sfxPath,
  voPath,
}) => {
  const frame = useCurrentFrame();
  // 30s timing (was 15s):
  // 0-1s: image-only intro (VO can start narrating)
  // 1-3s: headline reveals (kinetic word-by-word)
  // 3-6s: subline fades in
  // 6-12s: 3 bullets stagger in (2s each: 6s, 8s, 10s)
  // 12-22s: dwell on bullets while VO continues
  // 22-30s: closing line appears, holds, then fade
  const TAG_START = 6; // 0.2s — appears almost immediately
  const HEADLINE_START = 30; // 1.0s
  const SUBLINE_START = 90; // 3.0s
  const BULLETS_START = 180; // 6.0s — staggered every 60 frames (2s each)
  const CLOSING_START = 660; // 22.0s

  // Tag at top-left: punchy lockup
  const today = new Date();
  const dateStr = `${String(today.getMonth() + 1).padStart(2, '0')}.${String(today.getDate()).padStart(2, '0')}`;
  const tagItems = ['BREAKING', 'AI NEWS', dateStr];

  // Yellow flash frames at section transitions (headline, bullets-start, closing-start)
  const flashFrames = [HEADLINE_START, BULLETS_START, CLOSING_START];
  const flashOpacity = flashFrames.reduce((acc, f) => {
    const local = frame - f;
    if (local < 0 || local > 6) return acc;
    return Math.max(acc, interpolate(local, [0, 2, 6], [0, 0.55, 0]));
  }, 0);

  return (
    <AbsoluteFill style={{backgroundColor: '#000'}}>
      <KenBurnsLayer srcs={imagePaths && imagePaths.length > 0 ? imagePaths : [imagePath]} />

      <TopTag startFrame={TAG_START} items={tagItems} />

      <AbsoluteFill
        style={{
          padding: '0 70px 80px 70px',
          justifyContent: 'flex-end',
          alignItems: 'flex-start',
        }}
      >
        <HeadlineWords text={headline} startFrame={HEADLINE_START} />
        <Subline text={subline} startFrame={SUBLINE_START} />

        {bullets.length > 0 ? (
          <div style={{marginTop: 18, width: '100%'}}>
            {bullets.slice(0, 3).map((b, i) => (
              <Bullet key={i} text={b} startFrame={BULLETS_START + i * 60} index={i} />
            ))}
          </div>
        ) : null}

        <ClosingLine text={closingLine} startFrame={CLOSING_START} />
      </AbsoluteFill>

      {/* Yellow flash overlay on hard cuts */}
      <AbsoluteFill
        style={{
          backgroundColor: ACCENT,
          opacity: flashOpacity,
          pointerEvents: 'none',
          mixBlendMode: 'screen',
        }}
      />

      {sfxPath ? <Audio src={resolveImageSrc(sfxPath)} startFrom={0} volume={0.6} /> : null}
      {/* Voice-over track. Plays full volume throughout; BG music ducks to make room. */}
      {voPath ? <Audio src={resolveImageSrc(voPath)} startFrom={0} volume={1.0} /> : null}
      {musicPath ? (
        <Audio
          src={resolveImageSrc(musicPath)}
          volume={(f) => {
            // If VO present, music stays low (0.18) so VO is intelligible.
            // If no VO, music is louder (0.55-0.7) and ducks during headline reveal.
            if (voPath) {
              // VO present — duck music HARD so the voice sits on top loud and clear
              return interpolate(
                f,
                [0, 30, TOTAL_FRAMES - 60, TOTAL_FRAMES],
                [0.35, 0.08, 0.08, 0],
                {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'}
              );
            }
            return interpolate(
              f,
              [0, 60, 90, TOTAL_FRAMES - 60, TOTAL_FRAMES],
              [0.7, 0.25, 0.6, 0.6, 0],
              {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'}
            );
          }}
        />
      ) : null}
    </AbsoluteFill>
  );
};

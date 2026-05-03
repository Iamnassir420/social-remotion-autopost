import React from 'react';
import {
  AbsoluteFill,
  interpolate,
  OffthreadVideo,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import {z} from 'zod';

export const APO_FPS = 24;
export const APO_WIDTH = 1080;
export const APO_HEIGHT = 1920;
export const APO_TOTAL_FRAMES = 670;

export const apoVideoSchema = z.object({
  videoPath: z.string(),
  topLabel: z.string(),
  headline: z.string(),
  midCaption: z.string(),
  ctaLine: z.string(),
});

export const apoDefaultProps: z.infer<typeof apoVideoSchema> = {
  videoPath: staticFile('APO.mp4'),
  topLabel: 'HEALTH · 2026',
  headline: 'Know your ApoB.',
  midCaption: 'The number that quietly predicts heart disease — long before cholesterol does.',
  ctaLine: 'Ask your doctor for the test.',
};

const FONT = '"Inter","Helvetica Neue",Arial,sans-serif';

const TopLabel: React.FC<{text: string; startFrame: number; endFrame: number}> = ({
  text,
  startFrame,
  endFrame,
}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const inProgress = spring({
    frame: frame - startFrame,
    fps,
    config: {damping: 20, stiffness: 140, mass: 0.5},
  });
  const outOpacity = interpolate(frame, [endFrame - 12, endFrame], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const ty = interpolate(inProgress, [0, 1], [-30, 0]);
  const opacity = Math.min(
    interpolate(inProgress, [0, 1], [0, 1], {extrapolateRight: 'clamp'}),
    outOpacity,
  );

  return (
    <div
      style={{
        position: 'absolute',
        top: 110,
        left: 60,
        right: 60,
        display: 'flex',
        justifyContent: 'center',
        transform: `translateY(${ty}px)`,
        opacity,
      }}
    >
      <span
        style={{
          padding: '12px 26px',
          background: 'rgba(255,255,255,0.10)',
          backdropFilter: 'blur(14px)',
          border: '1px solid rgba(255,255,255,0.25)',
          borderRadius: 999,
          fontFamily: FONT,
          fontSize: 30,
          fontWeight: 700,
          letterSpacing: 4,
          color: '#fff',
          textShadow: '0 2px 14px rgba(0,0,0,0.6)',
        }}
      >
        {text}
      </span>
    </div>
  );
};

const HeadlineWords: React.FC<{
  text: string;
  startFrame: number;
  endFrame: number;
}> = ({text, startFrame, endFrame}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const words = text.split(' ');
  const outOpacity = interpolate(frame, [endFrame - 14, endFrame], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <div
      style={{
        position: 'absolute',
        left: 60,
        right: 60,
        bottom: 380,
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: 'center',
        gap: '0 18px',
        rowGap: 4,
        opacity: outOpacity,
      }}
    >
      {words.map((word, i) => {
        const wordStart = startFrame + i * 5;
        const progress = spring({
          frame: frame - wordStart,
          fps,
          config: {damping: 13, stiffness: 130, mass: 0.55},
        });
        const ty = interpolate(progress, [0, 1], [70, 0]);
        const opacity = interpolate(progress, [0, 1], [0, 1], {
          extrapolateRight: 'clamp',
        });
        return (
          <span
            key={`${word}-${i}`}
            style={{
              display: 'inline-block',
              transform: `translateY(${ty}px)`,
              opacity,
              fontSize: 100,
              fontWeight: 900,
              color: '#fff',
              lineHeight: 1.05,
              letterSpacing: -2,
              textShadow: '0 6px 28px rgba(0,0,0,0.75)',
              fontFamily: FONT,
            }}
          >
            {word}
          </span>
        );
      })}
    </div>
  );
};

const Caption: React.FC<{
  text: string;
  startFrame: number;
  endFrame: number;
  accent: string;
}> = ({text, startFrame, endFrame, accent}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const inProgress = spring({
    frame: frame - startFrame,
    fps,
    config: {damping: 18, stiffness: 110, mass: 0.7},
  });
  const outOpacity = interpolate(frame, [endFrame - 14, endFrame], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const ty = interpolate(inProgress, [0, 1], [40, 0]);
  const opacity = Math.min(
    interpolate(inProgress, [0, 1], [0, 1], {extrapolateRight: 'clamp'}),
    outOpacity,
  );

  return (
    <div
      style={{
        position: 'absolute',
        left: 60,
        right: 60,
        bottom: 220,
        display: 'flex',
        justifyContent: 'center',
        transform: `translateY(${ty}px)`,
        opacity,
      }}
    >
      <div
        style={{
          maxWidth: 920,
          padding: '22px 30px',
          background: 'rgba(0,0,0,0.55)',
          backdropFilter: 'blur(8px)',
          borderLeft: `6px solid ${accent}`,
          borderRadius: 14,
          fontFamily: FONT,
          fontSize: 42,
          fontWeight: 600,
          color: '#fff',
          lineHeight: 1.3,
          textAlign: 'center',
          textShadow: '0 2px 10px rgba(0,0,0,0.7)',
        }}
      >
        {text}
      </div>
    </div>
  );
};

const CTA: React.FC<{text: string; startFrame: number}> = ({text, startFrame}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const progress = spring({
    frame: frame - startFrame,
    fps,
    config: {damping: 14, stiffness: 120, mass: 0.6},
  });
  const scale = interpolate(progress, [0, 1], [0.85, 1]);
  const opacity = interpolate(progress, [0, 1], [0, 1], {extrapolateRight: 'clamp'});
  const pulse =
    1 + 0.03 * Math.sin(((frame - startFrame) / APO_FPS) * Math.PI * 2 * 0.8);

  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 200,
        display: 'flex',
        justifyContent: 'center',
        opacity,
      }}
    >
      <div
        style={{
          padding: '26px 48px',
          background: 'linear-gradient(135deg,#7ad7ff 0%,#c084fc 100%)',
          borderRadius: 999,
          fontFamily: FONT,
          fontSize: 44,
          fontWeight: 800,
          color: '#0b1020',
          letterSpacing: 0.5,
          transform: `scale(${scale * pulse})`,
          boxShadow: '0 20px 60px rgba(122,215,255,0.45)',
        }}
      >
        {text}
      </div>
    </div>
  );
};

const ProgressBar: React.FC = () => {
  const frame = useCurrentFrame();
  const pct = interpolate(frame, [0, APO_TOTAL_FRAMES], [0, 100], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  return (
    <div
      style={{
        position: 'absolute',
        left: 60,
        right: 60,
        top: 60,
        height: 6,
        borderRadius: 4,
        background: 'rgba(255,255,255,0.18)',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          width: `${pct}%`,
          height: '100%',
          background: 'linear-gradient(90deg,#7ad7ff,#c084fc,#fbbf24)',
        }}
      />
    </div>
  );
};

export const ApoVideo: React.FC<z.infer<typeof apoVideoSchema>> = ({
  videoPath,
  topLabel,
  headline,
  midCaption,
  ctaLine,
}) => {
  const TOP_IN = 6;
  const TOP_OUT = 540;
  const HEADLINE_IN = 24;
  const HEADLINE_OUT = 200;
  const CAPTION_IN = 220;
  const CAPTION_OUT = 470;
  const CTA_IN = 490;

  return (
    <AbsoluteFill style={{backgroundColor: '#000'}}>
      <OffthreadVideo
        src={videoPath}
        style={{width: '100%', height: '100%', objectFit: 'cover'}}
      />

      <AbsoluteFill
        style={{
          background:
            'linear-gradient(to bottom, rgba(0,0,0,0.45) 0%, rgba(0,0,0,0) 22%, rgba(0,0,0,0) 55%, rgba(0,0,0,0.55) 100%)',
        }}
      />

      <ProgressBar />
      <TopLabel text={topLabel} startFrame={TOP_IN} endFrame={TOP_OUT} />
      <HeadlineWords text={headline} startFrame={HEADLINE_IN} endFrame={HEADLINE_OUT} />
      <Caption
        text={midCaption}
        startFrame={CAPTION_IN}
        endFrame={CAPTION_OUT}
        accent="#7ad7ff"
      />
      <CTA text={ctaLine} startFrame={CTA_IN} />
    </AbsoluteFill>
  );
};

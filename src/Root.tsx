import React from 'react';
import {Composition} from 'remotion';
import {SocialPost, FPS, WIDTH, HEIGHT, TOTAL_FRAMES, defaultProps, socialPostSchema} from './SocialPost';
import {
  ApoVideo,
  APO_FPS,
  APO_WIDTH,
  APO_HEIGHT,
  APO_TOTAL_FRAMES,
  apoDefaultProps,
  apoVideoSchema,
} from './ApoVideo';

export const Root: React.FC = () => {
  return (
    <>
      <Composition
        id="SocialPost"
        component={SocialPost}
        durationInFrames={TOTAL_FRAMES}
        fps={FPS}
        width={WIDTH}
        height={HEIGHT}
        schema={socialPostSchema}
        defaultProps={defaultProps}
      />
      <Composition
        id="ApoVideo"
        component={ApoVideo}
        durationInFrames={APO_TOTAL_FRAMES}
        fps={APO_FPS}
        width={APO_WIDTH}
        height={APO_HEIGHT}
        schema={apoVideoSchema}
        defaultProps={apoDefaultProps}
      />
    </>
  );
};

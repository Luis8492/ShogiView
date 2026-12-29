// How a piece is lifted, carried and put down. The same motion as in ShogiBoard.

/** [time 0-1, value, easing until the next entry] */
type Track = [number, number, string?][];

const DURATION_MS = 300;
/** How far the piece has been carried, 0-1. */
const TRAVEL: Track = [
  [0, 0],
  [0.12, 0, 'cubic-bezier(.45,0,.2,1)'],
  [0.74, 1],
  [1, 1],
];
/** Height of the piece: 0 lies on the board, 1 is held in the hand. */
const HEIGHT: Track = [
  [0, 0, 'ease-out'],
  [0.24, 1],
  [0.7, 1, 'cubic-bezier(.6,0,1,.6)'],
  [0.86, -0.25, 'ease-out'],
  [1, 0],
];
const DROP_DURATION_MS = 160;
/** A dropped piece comes down from right above its square. */
const DROP_HEIGHT: Track = [
  [0, 1.6, 'cubic-bezier(.6,0,1,.6)'],
  [0.53, -0.4, 'ease-out'],
  [1, 0],
];

const pieceStyle = (height: number) => ({
  transform: `translate(0px, ${-9 * Math.max(0, height)}px) scale(${1 + 0.17 * height})`,
});
const shadowStyle = (height: number) => {
  const up = Math.max(0, height);
  return {
    opacity: up ? 0.34 : 0,
    transform: `translate(${10 * up}px, ${15 * up}px) scale(${1 + 0.1 * up})`,
  };
};

const frames = (track: Track, style: (value: number) => Keyframe): Keyframe[] => (
  track.map(([offset, value, easing = 'linear']) => ({ ...style(value), offset, easing }))
);

export interface MotionParts {
  /** Holds the piece and its shadow. */
  carrier: Element;
  piece: Element;
  shadow: Element;
  /** What disappears when the piece lands: a captured piece, or the piece as it was before promotion. */
  untilLanding: Element[];
}

/**
 * Plays the motion over elements that are drawn as they are after the landing.
 * `offset` is the way from the origin of the move in SVG units, or null for a drop.
 */
export function playMotion({ carrier, piece, shadow, untilLanding }: MotionParts, offset: [number, number] | null): void {
  const duration = offset ? DURATION_MS : DROP_DURATION_MS;
  const height = offset ? HEIGHT : DROP_HEIGHT;
  if (offset) {
    const [dx, dy] = offset;
    carrier.animate(
      frames(TRAVEL, (progress) => ({ transform: `translate(${dx * (progress - 1)}px, ${dy * (progress - 1)}px)` })),
      { duration },
    );
  } else {
    carrier.animate([{ opacity: 0 }, { opacity: 1, offset: 0.35 }, { opacity: 1 }], { duration });
  }
  piece.animate(frames(height, pieceStyle), { duration });
  shadow.animate(frames(height, shadowStyle), { duration });

  const landing = height.find(([time, value]) => time > 0 && value <= 0)?.[0] ?? 1;
  for (const el of untilLanding) {
    el.animate([
      { opacity: 1, offset: 0 },
      { opacity: 1, offset: landing },
      { opacity: 0, offset: landing },
      { opacity: 0, offset: 1 },
    ], { duration });
  }
}

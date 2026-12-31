import type { CSSProperties, ReactNode } from 'react';
import { isStatement, type Backdrop, type BackgroundId, type CardDesign } from '../CardDesign';
import type { CardData } from '../useCardData';
import { CardImg } from './CardImg';
import { DIM, fadesBehindHeader, opacityOf, patternColour, VEIL, type Dim } from './backdrop';
import type { Rgb } from '../colour';
import { wallpaperUrl } from '../wallpapers';
import './drift.css';

const W = 100;
const H = 160;

// Mirrored in chat-kmp CardBackgrounds.kt.
const CONFETTI: [number, number][] = [
  [0.15, 0.1],
  [0.7, 0.18],
  [0.4, 0.32],
  [0.85, 0.45],
  [0.2, 0.55],
  [0.6, 0.68],
  [0.3, 0.85],
  [0.8, 0.9],
];
const SPARKLES: [number, number, number][] = [
  [0.2, 0.15, 0.08],
  [0.75, 0.3, 0.12],
  [0.35, 0.55, 0.06],
  [0.8, 0.7, 0.09],
  [0.15, 0.85, 0.1],
];

// x, y pairs of a closed curve through their midpoints, as fractions of the card (mirrored in chat-kmp)
const BOLD_BLOBS = [
  [
    -0.1, -0.1, 0.5, -0.1, 0.55, 0.05, 0.42, 0.1, 0.48, 0.2, 0.3, 0.24, 0.18, 0.17, 0.05, 0.26,
    -0.1, 0.22,
  ],
  [
    0.7, 0.08, 0.88, 0.02, 1.1, 0.05, 1.1, 0.45, 0.95, 0.42, 0.9, 0.3, 0.75, 0.34, 0.66, 0.22, 0.78,
    0.16,
  ],
  [
    0, 0.4, 0.22, 0.33, 0.4, 0.38, 0.5, 0.5, 0.38, 0.56, 0.42, 0.66, 0.22, 0.68, 0.12, 0.58, -0.1,
    0.62, -0.1, 0.42,
  ],
  [0.62, 0.55, 0.8, 0.5, 1.1, 0.58, 1.1, 0.78, 0.88, 0.74, 0.78, 0.82, 0.6, 0.72],
  [-0.1, 0.8, 0.15, 0.76, 0.3, 0.84, 0.5, 0.82, 0.6, 0.95, 0.45, 1.1, -0.1, 1.1],
];
const CAMO = [
  [-0.1, -0.1, 0.6, -0.1, 0.7, 0.08, 0.5, 0.14, 0.55, 0.28, 0.3, 0.32, 0.2, 0.22, -0.1, 0.3],
  [0.62, 0.2, 0.9, 0.15, 1.1, 0.2, 1.1, 0.6, 0.85, 0.55, 0.78, 0.45, 0.58, 0.42, 0.68, 0.32],
  [-0.1, 0.45, 0.2, 0.4, 0.45, 0.5, 0.5, 0.65, 0.3, 0.7, 0.22, 0.82, -0.1, 0.8],
  [0.45, 0.78, 0.7, 0.68, 0.95, 0.72, 1.1, 0.85, 1.1, 1.1, 0.4, 1.1, 0.5, 0.95],
];
// Each camo patch is halftone round a solid core this size
const CAMO_CORE = 0.6;
const SOFT_DOT = W / 8;
const HALFTONE_DOT = W / 25;

const mean = (values: number[]) => values.reduce((a, b) => a + b) / values.length;

const blobPath = (blob: number[], k = 1) => {
  const xs = blob.filter((_, i) => i % 2 === 0);
  const ys = blob.filter((_, i) => i % 2 === 1);
  const [cx, cy] = [mean(xs), mean(ys)];
  const pts = xs.map((x, i) => [(cx + (x - cx) * k) * W, (cy + (ys[i] - cy) * k) * H]);
  const mid = (a: number[], b: number[]) => `${(a[0] + b[0]) / 2} ${(a[1] + b[1]) / 2}`;
  const curves = pts.map((p, i) => `Q${p[0]} ${p[1]} ${mid(p, pts[(i + 1) % pts.length])}`);
  return `M${mid(pts[pts.length - 1], pts[0])}${curves.join('')}Z`;
};

const SHAPES: Partial<Record<BackgroundId, ReactNode>> = {
  // The defs' ids are the same in every card, so a page with two cards draws both from either
  'soft-dots': (
    <>
      <defs>
        <radialGradient id="card-soft-dot">
          <stop offset="0.3" stopColor="currentColor" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </radialGradient>
        <pattern
          id="card-soft-dots"
          width={SOFT_DOT}
          height={SOFT_DOT}
          patternUnits="userSpaceOnUse"
        >
          <circle
            cx={SOFT_DOT / 2}
            cy={SOFT_DOT / 2}
            r={SOFT_DOT * 0.45}
            fill="url(#card-soft-dot)"
          />
        </pattern>
      </defs>
      <rect width={W} height={H} fill="url(#card-soft-dots)" />
    </>
  ),
  'halftone-camo': (
    <>
      <defs>
        <pattern
          id="card-halftone"
          width={HALFTONE_DOT}
          height={HALFTONE_DOT}
          patternUnits="userSpaceOnUse"
        >
          <circle
            cx={HALFTONE_DOT / 2}
            cy={HALFTONE_DOT / 2}
            r={HALFTONE_DOT * 0.32}
            fill="currentColor"
          />
        </pattern>
      </defs>
      {CAMO.map((blob, i) => (
        <g key={i}>
          <path d={blobPath(blob)} fill="url(#card-halftone)" />
          <path d={blobPath(blob, CAMO_CORE)} fill="currentColor" />
        </g>
      ))}
    </>
  ),
  'bold-blobs': (
    <>
      {BOLD_BLOBS.map((blob, i) => (
        <path key={i} d={blobPath(blob)} fill="currentColor" />
      ))}
    </>
  ),
  circles: (
    <>
      <circle cx={W * 0.85} cy={H * 0.15} r={W * 0.34} fill="currentColor" />
      <circle cx={W * 0.1} cy={H * 0.9} r={W * 0.22} fill="currentColor" />
      <circle
        cx={W * 0.85}
        cy={H * 0.15}
        r={W * 0.45}
        fill="none"
        stroke="currentColor"
        strokeWidth={W * 0.03}
      />
    </>
  ),
  waves: (
    <g fill="none" stroke="currentColor" strokeWidth={H * 0.045}>
      {[0, 1, 2].map((row) => {
        const y = H * (0.3 + row * 0.22);
        const d = H * 0.12;
        return (
          <path
            key={row}
            d={`M0 ${y}C${W * 0.25} ${y - d} ${W * 0.25} ${y - d} ${W * 0.5} ${y}C${W * 0.75} ${y + d} ${W * 0.75} ${y + d} ${W} ${y}`}
          />
        );
      })}
    </g>
  ),
  dots: (
    <>
      {[0, 1, 2, 3, 4].flatMap((c) =>
        [0, 1, 2, 3, 4].map((r) => (
          <circle
            key={`${c}-${r}`}
            cx={W * (0.12 + c * 0.19)}
            cy={H * (0.12 + r * 0.19)}
            r={W * 0.04}
            fill="currentColor"
          />
        ))
      )}
    </>
  ),
  blobs: (
    <>
      <path
        fill="currentColor"
        d={`M${W * 0.55} ${H * 0.05}C${W * 1.05} 0 ${W} ${H * 0.55} ${W * 0.7} ${H * 0.55}C${W * 0.4} ${H * 0.55} ${W * 0.2} ${H * 0.15} ${W * 0.55} ${H * 0.05}Z`}
      />
      <circle cx={W * 0.2} cy={H * 0.82} r={W * 0.2} fill="currentColor" />
    </>
  ),
  lines: (
    <g stroke="currentColor" strokeWidth={H * 0.04}>
      {[0, 1, 2, 3, 4, 5].map((i) => {
        const x = W * (i * 0.25 - 0.2);
        return <line key={i} x1={x} y1={H} x2={x + W * 0.6} y2={0} />;
      })}
    </g>
  ),
  rings: (
    <g fill="none" stroke="currentColor" strokeWidth={W * 0.03}>
      {[1, 2, 3, 4].map((k) => (
        <circle key={k} cx={W * 0.15} cy={H * 0.85} r={W * 0.25 * k} />
      ))}
    </g>
  ),
  grid: (
    <g stroke="currentColor" strokeWidth={W * 0.015}>
      {[1, 2, 3, 4].map((i) => (
        <line key={`v${i}`} x1={(W * i) / 5} y1={0} x2={(W * i) / 5} y2={H} />
      ))}
      {[1, 2, 3, 4, 5, 6, 7].map((j) => (
        <line key={`h${j}`} x1={0} y1={(H * j) / 8} x2={W} y2={(H * j) / 8} />
      ))}
    </g>
  ),
  checker: (
    <>
      {[0, 1, 2, 3, 4].flatMap((c) =>
        [0, 1, 2, 3, 4, 5, 6, 7]
          .filter((r) => (c + r) % 2 === 0)
          .map((r) => (
            <rect
              key={`${c}-${r}`}
              x={(c * W) / 5}
              y={(r * H) / 8}
              width={W / 5}
              height={H / 8}
              fill="currentColor"
            />
          ))
      )}
    </>
  ),
  zigzag: (
    <g fill="none" stroke="currentColor" strokeWidth={H * 0.025}>
      {[0, 1, 2, 3, 4].map((k) => {
        const y = H * (0.15 + k * 0.18);
        const points = [0, 1, 2, 3, 4]
          .map((i) => `${(W * i) / 4},${i % 2 === 0 ? y : y + H * 0.06}`)
          .join(' ');
        return <polyline key={k} points={points} />;
      })}
    </g>
  ),
  confetti: (
    <>
      {CONFETTI.map(([cx, cy]) => {
        const t = W * 0.07;
        const x = W * cx;
        const y = H * cy;
        return (
          <path
            key={`${cx}-${cy}`}
            fill="currentColor"
            d={`M${x} ${y - t}L${x + t} ${y + t}L${x - t} ${y + t}Z`}
          />
        );
      })}
    </>
  ),
  contours: (
    <g fill="none" stroke="currentColor" strokeWidth={W * 0.02}>
      {[1, 2, 3, 4].map((k) => (
        <ellipse key={`a${k}`} cx={W * 0.7} cy={H * 0.35} rx={W * 0.15 * k} ry={H * 0.08 * k} />
      ))}
      {[1, 2, 3].map((k) => (
        <ellipse key={`b${k}`} cx={W * 0.2} cy={H * 0.8} rx={W * 0.15 * k} ry={H * 0.08 * k} />
      ))}
    </g>
  ),
  halftone: (
    <>
      {[0, 1, 2, 3, 4, 5].flatMap((c) =>
        [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((r) => (
          <circle
            key={`${c}-${r}`}
            cx={W * (0.08 + c * 0.168)}
            cy={H * (0.05 + r * 0.1)}
            r={W * (0.01 + r * 0.007)}
            fill="currentColor"
          />
        ))
      )}
    </>
  ),
  sparkles: (
    <>
      {SPARKLES.map(([cx, cy, size]) => {
        const x = W * cx;
        const y = H * cy;
        const t = W * size;
        return (
          <path
            key={`${cx}-${cy}`}
            fill="currentColor"
            d={`M${x} ${y - t}Q${x} ${y} ${x + t} ${y}Q${x} ${y} ${x} ${y + t}Q${x} ${y} ${x - t} ${y}Q${x} ${y} ${x} ${y - t}Z`}
          />
        );
      })}
    </>
  ),
};

const LAYER = 'pointer-events-none absolute inset-0 -z-10 overflow-hidden';
// Medium and bold fade out behind the header, so the name and bio read over them
const HEADER_FADE = 'linear-gradient(to bottom, transparent 300px, #000 440px)';
const LINEAR = { down: 'to bottom', diagonal: '135deg', across: 'to right' };

// Where a mesh's glows sit: each direction is its own composition
const GLOWS = {
  down: ['15% 18%', '85% 52%', '25% 88%'],
  diagonal: ['88% 12%', '12% 58%', '72% 92%'],
  across: ['22% 82%', '58% 14%', '94% 68%'],
  glow: ['18% 12%', '84% 28%', '50% 86%'],
};

const gradient = ({ from, to, direction, stops }: Extract<Backdrop, { kind: 'gradient' }>) => {
  const colours = (stops ?? [from, to]).join(', ');
  const base =
    direction === 'glow'
      ? `radial-gradient(130% 90% at 50% 0%, ${colours})`
      : `linear-gradient(${LINEAR[direction]}, ${colours})`;
  if (!stops) return base;
  // A glow fades to its own colour at zero alpha, so its edge doesn't grey on the way out
  const glows = stops
    .slice(1)
    .map((c, i) => `radial-gradient(60% 50% at ${GLOWS[direction][i]}, ${c}, ${c}00 70%)`);
  return [...glows, base].join(', ');
};

// Grey fractal noise, soft-light blended: lightens and darkens a few percent around the gradient's own colour.
// Its own layer, so it stays still while the gradient drifts
const NOISE = `url("data:image/svg+xml,${encodeURIComponent(
  "<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.8' numOctaves='3' stitchTiles='stitch'/><feColorMatrix type='saturate' values='0'/></filter><rect width='100%' height='100%' filter='url(#n)'/></svg>"
)}")`;

const Veiled = ({ children, veil, dim }: { children: ReactNode; veil: Rgb; dim: Dim }) => (
  <div aria-hidden className={LAYER}>
    {children}
    <div
      className="absolute inset-0"
      style={{ backgroundColor: `rgba(${veil.join(',')},${DIM[dim]})` }}
    />
  </div>
);

const BackdropLayer = ({ backdrop, data }: { backdrop: Backdrop; data?: CardData }) => {
  if (backdrop.kind === 'gradient')
    return (
      <div
        aria-hidden
        className={LAYER}
        style={backdrop.animate ? undefined : { backgroundImage: gradient(backdrop) }}
      >
        {backdrop.animate && (
          <div className="card-drift" style={{ backgroundImage: gradient(backdrop) }} />
        )}
        {backdrop.noise && (
          <div
            className="absolute inset-0 mix-blend-soft-light"
            style={{ backgroundImage: NOISE }}
          />
        )}
      </div>
    );
  if (backdrop.kind === 'wallpaper') {
    const { wallpaper, dim } = backdrop;
    return (
      <Veiled veil={VEIL[wallpaper.tone]} dim={dim}>
        <img
          src={wallpaperUrl(wallpaper.id)}
          alt=""
          decoding="async"
          className="absolute inset-0 h-full w-full object-cover"
        />
      </Veiled>
    );
  }
  const image = data?.[backdrop.source];
  if (!image) return null;
  return (
    <Veiled veil={VEIL.dark} dim={backdrop.dim}>
      <CardImg image={image} alt="" className="absolute inset-0 h-full w-full" />
    </Veiled>
  );
};

/** A pattern's marks in the current text colour, behind everything in the nearest `relative isolate` */
export const PatternArt = ({
  pattern,
  className,
  style,
}: {
  pattern: BackgroundId;
  className?: string;
  style?: CSSProperties;
}) => (
  <svg
    aria-hidden
    viewBox={`0 0 ${W} ${H}`}
    preserveAspectRatio="xMidYMid slice"
    className={`pointer-events-none absolute inset-0 -z-10 h-full w-full ${className ?? ''}`}
    style={style}
  >
    {SHAPES[pattern]}
  </svg>
);

export const CardBackground = ({ design, data }: { design: CardDesign; data?: CardData }) => {
  if (design.backdrop) return <BackdropLayer backdrop={design.backdrop} data={data} />;
  const shapes = design.background ? SHAPES[design.background] : undefined;
  if (!shapes) return null;
  const opacity = opacityOf(design);
  const statement = isStatement(design.background);
  const fade = fadesBehindHeader(design);
  // Line art in the accent is left to the class, so it follows --card-accent
  const color =
    design.patternColour || statement
      ? `rgb(${patternColour(design).map(Math.round).join(',')})`
      : undefined;
  return (
    <PatternArt
      pattern={design.background as BackgroundId}
      className="text-[color:var(--card-accent)]"
      style={{
        opacity,
        color,
        ...(fade && { maskImage: HEADER_FADE, WebkitMaskImage: HEADER_FADE }),
      }}
    />
  );
};

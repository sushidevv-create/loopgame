// Small illustrations for the welcome page and the intro cards: a patch of hexagons
// with a loop drawn round some of them. Pure SVG, works on phone and web.
import { useEffect, useMemo, useState } from 'react';
import Svg, { Circle, Path, Polygon, Polyline } from 'react-native-svg';
import { C, PALETTE } from '../lib/theme';

type Variant = 'animated' | 'capture' | 'steal';

const W = 320;
const H = 190;
const R = 15; // hexagon radius
const YOU = PALETTE[0].hex; // a rider's territory colour
const RIVAL = PALETTE[1].hex;
/** Orienteering start triangle at the left of the loop, where it starts and ends. */
const START = `${W / 2 - 112},${H / 2 - 11} ${W / 2 - 112 + 10},${H / 2 + 7} ${W / 2 - 112 - 10},${H / 2 + 7}`;

function hexPath(cx: number, cy: number, r: number) {
  let d = '';
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 180) * (60 * i - 30);
    d += `${i ? 'L' : 'M'}${(cx + (r - 1.4) * Math.cos(a)).toFixed(1)} ${(cy + (r - 1.4) * Math.sin(a)).toFixed(1)}`;
  }
  return d + 'Z';
}

function useGrid() {
  return useMemo(() => {
    const cells: { cx: number; cy: number; d: string; inside: boolean; angle: number; rivalZone: boolean }[] = [];
    const dx = R * Math.sqrt(3);
    const dy = R * 1.5;
    const ex = W / 2;
    const ey = H / 2;
    for (let row = 0; row * dy < H + R; row++) {
      for (let col = -1; col * dx < W + dx; col++) {
        const cx = col * dx + (row % 2 ? dx / 2 : 0);
        const cy = row * dy;
        const inside = ((cx - ex) / 105) ** 2 + ((cy - ey) / 62) ** 2 <= 1;
        const rivalZone = ((cx - (ex + 70)) / 70) ** 2 + ((cy - ey) / 55) ** 2 <= 1;
        cells.push({ cx, cy, d: hexPath(cx, cy, R), inside, angle: Math.atan2(cy - ey, cx - ex), rivalZone });
      }
    }
    return cells;
  }, []);
}

const loopPoints = (fraction: number) => {
  const pts: string[] = [];
  const steps = Math.max(2, Math.round(64 * fraction));
  for (let i = 0; i <= steps; i++) {
    const a = Math.PI - (i / 64) * Math.PI * 2;
    pts.push(`${(W / 2 + 112 * Math.cos(a)).toFixed(1)},${(H / 2 + 68 * Math.sin(a)).toFixed(1)}`);
  }
  return pts.join(' ');
};

export function HexScene({ variant, width = W }: { variant: Variant; width?: number }) {
  const cells = useGrid();
  const [step, setStep] = useState(variant === 'animated' ? 0 : 100);

  useEffect(() => {
    if (variant !== 'animated') return;
    const id = setInterval(() => setStep((s) => (s >= 100 ? 0 : s + 1)), 70);
    return () => clearInterval(id);
  }, [variant]);

  // animated: 0–55 the loop is drawn, 55–80 hexes fill in, 80–100 hold.
  const drawn = variant === 'animated' ? Math.min(1, step / 55) : 1;
  const fill = variant === 'animated' ? Math.max(0, Math.min(1, (step - 55) / 25)) : 1;

  return (
    <Svg width={width} height={(width * H) / W} viewBox={`0 0 ${W} ${H}`} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {cells.map((c, i) => {
        let color: string | null = null;
        if (variant === 'steal') {
          if (c.rivalZone && !c.inside) color = RIVAL;
          if (c.inside) color = YOU;
        } else if (c.inside) {
          const order = (c.angle + Math.PI) / (2 * Math.PI);
          if (order <= fill) color = YOU;
        }
        return (
          <Path
            key={i}
            d={c.d}
            fill={color ?? 'transparent'}
            fillOpacity={color ? 0.5 : 0}
            stroke={color ?? C.text}
            strokeOpacity={color ? 0.9 : 0.12}
            strokeWidth={1}
          />
        );
      })}
      <Polyline points={loopPoints(drawn)} fill="none" stroke={C.accent} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
      {drawn < 1 ? (
        <Circle
          cx={W / 2 + 112 * Math.cos(Math.PI - drawn * Math.PI * 2)}
          cy={H / 2 + 68 * Math.sin(Math.PI - drawn * Math.PI * 2)}
          r={7}
          fill={C.water}
          stroke="#FFFFFF"
          strokeWidth={3}
        />
      ) : null}
      <Polygon points={START} fill="#FFFFFF" fillOpacity={0.9} stroke={C.accent} strokeWidth={3} strokeLinejoin="round" />
    </Svg>
  );
}

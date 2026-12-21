// A walk's trail drawn as a small territory map: a hexagon grid, the hexagons along the trail
// (and inside a closed loop) filled in the player's colour, the trail on top.
// Your own walks also get a start triangle and an end dot. Someone else's shared preview never does,
// and is never drawn as a closed shape: it has gaps where its start and end were hidden.
import { useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Path, Polyline, Rect } from 'react-native-svg';
import { C, routeColor } from '../lib/theme';
import type { LatLng } from '../lib/types';

type Props = {
  points: LatLng[] | null | undefined;
  height?: number;
  color?: string;
  radius?: number;
  /** Your own walk (full trail from this phone): shows start and end, may fill a closed loop. */
  own?: boolean;
};

const PAD = 26;
const W = 340; // viewBox width; the SVG scales to the card
const R = 11; // hexagon radius in viewBox units

const hex = (cx: number, cy: number, r: number) => {
  let d = '';
  for (let k = 0; k < 6; k++) {
    const a = (Math.PI / 3) * k;
    d += `${k ? 'L' : 'M'}${(cx + r * Math.cos(a)).toFixed(1)} ${(cy + r * Math.sin(a)).toFixed(1)}`;
  }
  return d + 'Z';
};

function inside(x: number, y: number, poly: readonly (readonly [number, number])[]) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

export function TrailThumb({ points, height = 170, color = C.accent, radius = 16, own = false }: Props) {
  const line = routeColor(color);
  const H = Math.round((W * height) / 340);
  const drawn = useMemo(() => {
    const dx = R * 1.5;
    const dy = R * Math.sqrt(3);
    const centres: [number, number][] = [];
    for (let col = -1; col * dx < W + R; col++) {
      for (let row = -1; row * dy < H + dy; row++) centres.push([col * dx, row * dy + (col % 2 ? dy / 2 : 0)]);
    }
    const grid = centres.map(([x, y]) => hex(x, y, R - 1)).join('');
    if (!points || points.length < 2) return { grid, fill: '', shape: null };
    const cos = Math.cos((points[0].latitude * Math.PI) / 180);
    const xs = points.map((p) => p.longitude * cos);
    const ys = points.map((p) => -p.latitude);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const span = Math.max(maxX - minX, maxY - minY, 1e-6);
    const scale = Math.min((W - PAD * 2) / Math.max(maxX - minX, span * 0.2), (H - PAD * 2) / Math.max(maxY - minY, span * 0.2));
    const ox = (W - (maxX - minX) * scale) / 2, oy = (H - (maxY - minY) * scale) / 2;
    const pts = xs.map((x, i) => [ox + (x - minX) * scale, oy + (ys[i] - minY) * scale] as const);
    const [sx, sy] = pts[0];
    const [ex, ey] = pts[pts.length - 1];
    const closed = own && Math.hypot(ex - sx, ey - sy) < 24;
    // Every few points is enough to find the hexagons the trail passes through.
    const step = Math.max(1, Math.floor(pts.length / 240));
    const sample = pts.filter((_, i) => i % step === 0);
    const fill = centres
      .filter(([x, y]) => sample.some(([px, py]) => Math.hypot(px - x, py - y) < R * 0.95) || (closed && inside(x, y, pts)))
      .map(([x, y]) => hex(x, y, R - 1.5))
      .join('');
    return { grid, fill, shape: { line: pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' '), start: pts[0], end: pts[pts.length - 1] } };
  }, [points, H, own]);
  const { grid, fill, shape } = drawn;

  return (
    <View style={{ height, borderRadius: radius, overflow: 'hidden', backgroundColor: C.thumbBg }} accessible accessibilityLabel="Map of this walk">
      <Svg width="100%" height="100%" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice">
        <Rect width={W} height={H} fill={C.thumbBg} />
        <Path d={grid} fill="none" stroke={C.thumbGrid} strokeWidth={1} />
        {fill ? <Path d={fill} fill={color} fillOpacity={0.22} stroke={color} strokeOpacity={0.45} strokeWidth={1} /> : null}
        {shape ? (
          <>
            <Polyline points={shape.line} fill="none" stroke={C.routeCasing} strokeWidth={8.5} strokeLinejoin="round" strokeLinecap="round" />
            <Polyline points={shape.line} fill="none" stroke={line} strokeWidth={4.5} strokeLinejoin="round" strokeLinecap="round" />
          </>
        ) : null}
        {shape && own ? (
          <>
            <Path
              d={`M ${shape.start[0]} ${shape.start[1] - 8} L ${shape.start[0] + 7} ${shape.start[1] + 5} L ${shape.start[0] - 7} ${shape.start[1] + 5} Z`}
              fill={C.thumbBg}
              stroke={line}
              strokeWidth={2.5}
              strokeLinejoin="round"
            />
            <Circle cx={shape.end[0]} cy={shape.end[1]} r={5} fill={line} stroke={C.routeCasing} strokeWidth={2} />
          </>
        ) : null}
      </Svg>
    </View>
  );
}

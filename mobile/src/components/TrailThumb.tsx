// A ride's trail drawn as a small map: lime line on a dark hex-dot background, start triangle.
import { useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Defs, Path, Pattern, Polyline, Rect } from 'react-native-svg';
import { C } from '../lib/theme';
import type { LatLng } from '../lib/types';

type Props = { points: LatLng[] | null | undefined; height?: number; color?: string };

const PAD = 18;
const W = 340; // viewBox width; the SVG scales to the card

export function TrailThumb({ points, height = 170, color = C.accent }: Props) {
  const H = Math.round((W * height) / 340);
  const shape = useMemo(() => {
    if (!points || points.length < 2) return null;
    const cos = Math.cos((points[0].latitude * Math.PI) / 180);
    const xs = points.map((p) => p.longitude * cos);
    const ys = points.map((p) => -p.latitude);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const span = Math.max(maxX - minX, maxY - minY, 1e-6);
    const scale = Math.min((W - PAD * 2) / Math.max(maxX - minX, span * 0.2), (H - PAD * 2) / Math.max(maxY - minY, span * 0.2));
    const ox = (W - (maxX - minX) * scale) / 2, oy = (H - (maxY - minY) * scale) / 2;
    const pts = xs.map((x, i) => [ox + (x - minX) * scale, oy + (ys[i] - minY) * scale] as const);
    return { line: pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' '), start: pts[0], end: pts[pts.length - 1] };
  }, [points, H]);

  return (
    <View style={{ height, borderRadius: 10, overflow: 'hidden', backgroundColor: '#0A0D12' }} accessible accessibilityLabel="Map of this ride">
      <Svg width="100%" height="100%" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice">
        <Defs>
          <Pattern id="dots" width="14" height="12" patternUnits="userSpaceOnUse">
            <Circle cx="3" cy="3" r="1" fill="#1E2430" />
            <Circle cx="10" cy="9" r="1" fill="#1E2430" />
          </Pattern>
        </Defs>
        <Rect width={W} height={H} fill="url(#dots)" />
        {shape ? (
          <>
            <Polyline points={shape.line} fill="none" stroke="#0A0D12" strokeWidth={7} strokeLinejoin="round" strokeLinecap="round" />
            <Polyline points={shape.line} fill="none" stroke={color} strokeWidth={3.5} strokeLinejoin="round" strokeLinecap="round" />
            <Path
              d={`M ${shape.start[0]} ${shape.start[1] - 8} L ${shape.start[0] + 7} ${shape.start[1] + 5} L ${shape.start[0] - 7} ${shape.start[1] + 5} Z`}
              fill="#0A0D12"
              stroke={color}
              strokeWidth={2.5}
              strokeLinejoin="round"
            />
            <Circle cx={shape.end[0]} cy={shape.end[1]} r={5} fill={color} stroke="#0A0D12" strokeWidth={2} />
          </>
        ) : null}
      </Svg>
    </View>
  );
}

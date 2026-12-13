import { memo } from 'react';
import { Polygon } from 'react-native-maps';
import type { Hex } from '../lib/api';

const HexPolygon = memo(
  function HexPolygon({ hex, mine }: { hex: Hex; mine: boolean }) {
    return (
      <Polygon
        coordinates={hex.boundary.map(([latitude, longitude]) => ({ latitude, longitude }))}
        fillColor={`${hex.color}${mine ? '99' : '73'}`}
        strokeColor={mine ? hex.color : 'transparent'}
        strokeWidth={mine ? 1 : 0}
      />
    );
  },
  (a, b) => a.hex.h3 === b.hex.h3 && a.hex.color === b.hex.color && a.mine === b.mine,
);

/** Draws today's captured hexagons. Your own are brighter and outlined. */
export function HexLayer({ hexes, me }: { hexes: Hex[]; me: string | null }) {
  return (
    <>
      {hexes.map((h) => (
        <HexPolygon key={h.h3} hex={h} mine={h.owner === me} />
      ))}
    </>
  );
}

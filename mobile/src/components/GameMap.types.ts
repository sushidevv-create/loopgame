import type { Ref } from 'react';
import type { Hex } from '../lib/api';
import type { PreviewHex } from '../lib/preview';
import type { LatLng, MapRegion } from '../lib/types';

export type GameMapHandle = {
  /** Moves the map to a point. `zoomIn` also zooms to street level. */
  centerOn: (p: LatLng, zoomIn?: boolean) => void;
};

export type GameMapProps = {
  ref?: Ref<GameMapHandle>;
  hexes: Hex[];
  me: string | null;
  initialRegion: MapRegion;
  onRegionChange?: (r: MapRegion) => void;
  /** Called when the rider drags the map (used to stop auto-follow). */
  onUserPan?: () => void;
  /** Rider's position. Native maps draw it themselves; the web map draws this dot. */
  user?: LatLng | null;
  trail?: LatLng[];
  /** Your territory colour: the live trail, loop preview, start ring and position dot use it. */
  color?: string;
  /** Trail colour when it isn't yours (another rider's walk). Lines use the colour's darker partner on light maps. */
  trailColor?: string;
  /** Dashed hint line from the rider back to where the current loop started. */
  closeLine?: [LatLng, LatLng] | null;
  trailStart?: LatLng | null;
  /** Hexagons the open loop would capture if closed now (faint, dashed). */
  preview?: PreviewHex[];
  /** Hexagons just captured: flashed solid for a moment. Pass a new array each capture. */
  flash?: PreviewHex[] | null;
  /** Show the phone's own location dot (native maps). Off on history screens. Default true. */
  showsUser?: boolean;
  /** Space taken by controls at the bottom, so the map's credits stay visible. */
  bottomInset?: number;
};

// Map on iPhone/Android: Apple Maps / Google Maps through react-native-maps.
// The browser version is GameMap.web.tsx (MapLibre + OpenFreeMap).
import { useImperativeHandle, useRef } from 'react';
import { Platform, StyleSheet } from 'react-native';
import MapView, { Circle, Polyline } from 'react-native-maps';
import { PAPER_MAP_STYLE } from '../lib/mapStyle';
import { C } from '../lib/theme';
import type { GameMapProps } from './GameMap.types';
import { HexLayer } from './HexLayer';

export type { GameMapHandle } from './GameMap.types';

export function GameMap({ ref, hexes, me, initialRegion, onRegionChange, onUserPan, trail, closeLine, trailStart }: GameMapProps) {
  const map = useRef<MapView>(null);

  useImperativeHandle(ref, () => ({
    centerOn: (p, zoomIn) => {
      if (zoomIn) map.current?.animateToRegion({ ...p, latitudeDelta: 0.012, longitudeDelta: 0.012 }, 400);
      else map.current?.animateCamera({ center: p }, { duration: 500 });
    },
  }));

  return (
    <MapView
      ref={map}
      style={StyleSheet.absoluteFill}
      initialRegion={initialRegion}
      onRegionChangeComplete={(r) => onRegionChange?.(r)}
      onPanDrag={() => onUserPan?.()}
      showsUserLocation
      showsMyLocationButton={false}
      showsCompass={false}
      toolbarEnabled={false}
      userInterfaceStyle="light"
      customMapStyle={Platform.OS === 'android' ? PAPER_MAP_STYLE : undefined}
    >
      <HexLayer hexes={hexes} me={me} />
      {trail && trail.length > 1 ? (
        <Polyline coordinates={trail} strokeColor={C.accent} strokeWidth={4.5} lineCap="round" lineJoin="round" />
      ) : null}
      {closeLine ? <Polyline coordinates={closeLine} strokeColor={C.accent} strokeWidth={2.5} lineDashPattern={[6, 6]} /> : null}
      {/* The real 35 m closing zone around where the loop started. */}
      {trailStart ? <Circle center={trailStart} radius={35} fillColor="rgba(194,24,122,0.08)" strokeColor={C.accent} strokeWidth={2.5} /> : null}
    </MapView>
  );
}

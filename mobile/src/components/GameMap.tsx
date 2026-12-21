// Map on iPhone/Android: Apple Maps / Google Maps through react-native-maps.
// The browser version is GameMap.web.tsx (MapLibre + OpenFreeMap).
import { useImperativeHandle, useRef } from 'react';
import { Platform, StyleSheet } from 'react-native';
import MapView, { Circle, Polygon, Polyline } from 'react-native-maps';
import { DARK_MAP_STYLE } from '../lib/mapStyle';
import { C, routeColor, SCHEME } from '../lib/theme';
import type { GameMapProps } from './GameMap.types';
import { HexLayer } from './HexLayer';

export type { GameMapHandle } from './GameMap.types';

export function GameMap({ ref, hexes, me, initialRegion, onRegionChange, onUserPan, trail, color, trailColor, closeLine, trailStart, preview, flash, showsUser = true }: GameMapProps) {

  const map = useRef<MapView>(null);
  const fill = color ?? C.accent;
  const line = routeColor(trailColor ?? fill);
  const ownLine = routeColor(fill);
  const tint = (a: number) => fill + Math.round(a * 255).toString(16).padStart(2, '0');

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
      showsUserLocation={showsUser}
      showsMyLocationButton={false}
      showsCompass={false}
      toolbarEnabled={false}
      userInterfaceStyle={SCHEME}
      customMapStyle={Platform.OS === 'android' && SCHEME === 'dark' ? DARK_MAP_STYLE : undefined}
    >
      <HexLayer hexes={hexes} me={me} />
      {trail && trail.length > 1 ? (
        <>
          <Polyline coordinates={trail} strokeColor={C.routeCasing} strokeWidth={8.5} lineCap="round" lineJoin="round" />
          <Polyline coordinates={trail} strokeColor={line} strokeWidth={4.5} lineCap="round" lineJoin="round" />
        </>
      ) : null}
      {closeLine ? <Polyline coordinates={closeLine} strokeColor={ownLine} strokeWidth={2.5} lineDashPattern={[6, 6]} /> : null}
      {/* Live preview: what closing the loop now would capture. */}
      {(preview ?? []).map((h) => (
        <Polygon
          key={'p' + h.h3}
          coordinates={h.boundary.map(([latitude, longitude]) => ({ latitude, longitude }))}
          fillColor={tint(0.2)}
          strokeColor={ownLine}
          strokeWidth={1}
          lineDashPattern={[4, 4]}
        />
      ))}
      {(flash ?? []).map((h) => (
        <Polygon
          key={'f' + h.h3}
          coordinates={h.boundary.map(([latitude, longitude]) => ({ latitude, longitude }))}
          fillColor={tint(0.75)}
          strokeColor="transparent"
        />
      ))}
      {/* The real 35 m closing zone around where the loop started. */}
      {trailStart ? <Circle center={trailStart} radius={35} fillColor={tint(0.1)} strokeColor={ownLine} strokeWidth={2} /> : null}
    </MapView>
  );
}

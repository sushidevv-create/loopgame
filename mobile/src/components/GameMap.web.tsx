// Map in the browser: MapLibre GL with free OpenFreeMap tiles (no key, no usage limits).
// MapLibre is loaded at runtime from /vendor/maplibre (copied there by scripts/copy-maplibre.mjs),
// because its module build can't go through the app bundler.
import type { GeoJSONSource, Map as MlMap } from 'maplibre-gl';
import { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { C } from '../lib/theme';
import type { LatLng, MapRegion } from '../lib/types';
import type { GameMapProps } from './GameMap.types';

export type { GameMapHandle } from './GameMap.types';

type MapLibre = typeof import('maplibre-gl');

// A pale base map so the paper look, the territory colours and the magenta course stay readable in sunlight.
const STYLE = 'https://tiles.openfreemap.org/styles/positron';
const FALLBACK_STYLE = 'https://tiles.openfreemap.org/styles/liberty';
/** How close you must come back to close a loop (matches RULES.closeDistM on the server). */
const CLOSE_DIST_M = 35;

/** Metres → pixels at a zoom level (MapLibre's 512 px tiles). */
const metresToPx = (m: number, lat: number, zoom: number) => m / ((40075016 * Math.cos((lat * Math.PI) / 180)) / (512 * 2 ** zoom));

/** The orienteering start symbol: an open triangle in course magenta. */
function startTriangle(): ImageData {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(size / 2, 7);
  g.lineTo(size - 7, size - 12);
  g.lineTo(7, size - 12);
  g.closePath();
  g.fillStyle = 'rgba(255,255,255,0.85)';
  g.fill();
  g.lineWidth = 6;
  g.strokeStyle = C.accent;
  g.stroke();
  return g.getImageData(0, 0, size, size);
}
const VENDOR = '/vendor/maplibre';

let loader: Promise<MapLibre> | null = null;
function loadMapLibre(): Promise<MapLibre> {
  if (!loader) {
    if (!document.getElementById('maplibre-css')) {
      const link = document.createElement('link');
      link.id = 'maplibre-css';
      link.rel = 'stylesheet';
      link.href = `${VENDOR}/maplibre-gl.css`;
      document.head.appendChild(link);
    }
    // A real browser import(), hidden from the bundler.
    const dynamicImport = new Function('u', 'return import(u)') as (u: string) => Promise<MapLibre>;
    loader = dynamicImport(`${VENDOR}/maplibre-gl.mjs`).catch((e) => {
      loader = null;
      throw e;
    });
  }
  return loader;
}

const lngLat = (p: LatLng): [number, number] => [p.longitude, p.latitude];
// MapLibre zoom levels use 512 px tiles. Street level ≈ 0.012° across, like the native maps.
const STREET_ZOOM = 14.5;
const zoomFor = (r: MapRegion, widthPx: number) =>
  Math.max(1, Math.min(18, Math.log2((360 * widthPx) / (512 * Math.max(r.longitudeDelta, 1e-6)))));
const empty = { type: 'FeatureCollection' as const, features: [] };

function regionOf(map: MlMap): MapRegion {
  const b = map.getBounds();
  const c = map.getCenter();
  return {
    latitude: c.lat,
    longitude: c.lng,
    latitudeDelta: Math.abs(b.getNorth() - b.getSouth()),
    longitudeDelta: Math.abs(b.getEast() - b.getWest()),
  };
}

export function GameMap({
  ref,
  hexes,
  me,
  initialRegion,
  onRegionChange,
  onUserPan,
  user,
  trail,
  closeLine,
  trailStart,
  bottomInset = 0,
}: GameMapProps) {
  const box = useRef<HTMLDivElement | null>(null);
  const map = useRef<MlMap | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const cb = useRef({ onRegionChange, onUserPan });
  useEffect(() => {
    cb.current = { onRegionChange, onUserPan };
  });
  const pendingCenter = useRef<{ p: LatLng; zoomIn?: boolean } | null>(null);
  /** Zoom the map is heading to, so a new position mid-animation doesn't cancel a zoom-in. */
  const zoomTarget = useRef<number | null>(null);

  useImperativeHandle(ref, () => ({
    centerOn: (p, zoomIn) => {
      const m = map.current;
      if (!m) {
        pendingCenter.current = { p, zoomIn: zoomIn || pendingCenter.current?.zoomIn };
        return;
      }
      const zoom = zoomIn ? STREET_ZOOM : m.isMoving() && zoomTarget.current != null ? zoomTarget.current : m.getZoom();
      zoomTarget.current = zoom;
      m.easeTo({ center: lngLat(p), zoom, duration: 500 });
    },
  }));

  // Create the map once.
  useEffect(() => {
    let disposed = false;
    loadMapLibre()
      .then((ml) => {
        if (disposed || !box.current) return;
        let styleLoaded = false;
        let fellBack = false;
        const m = new ml.Map({
          container: box.current,
          style: STYLE,
          center: lngLat(initialRegion),
          zoom: zoomFor(initialRegion, box.current.clientWidth || 390),
          attributionControl: { compact: true },
          pitchWithRotate: false,
          dragRotate: false,
        });
        m.touchZoomRotate.disableRotation();
        map.current = m;

        const addLayers = () => {
          if (m.getSource('hexes')) return;
          m.addSource('hexes', { type: 'geojson', data: empty });
          m.addSource('trail', { type: 'geojson', data: empty });
          m.addSource('close', { type: 'geojson', data: empty });
          m.addSource('points', { type: 'geojson', data: empty });
          if (!m.hasImage('start-triangle')) m.addImage('start-triangle', startTriangle(), { pixelRatio: 2 });
          // Territory: rider colours like inks on the map, your own hexes stronger and outlined.
          m.addLayer({
            id: 'hex-fill',
            type: 'fill',
            source: 'hexes',
            paint: { 'fill-color': ['get', 'color'], 'fill-opacity': ['case', ['get', 'mine'], 0.55, 0.38] },
          });
          m.addLayer({
            id: 'hex-edge',
            type: 'line',
            source: 'hexes',
            paint: { 'line-color': '#FFFFFF', 'line-opacity': 0.55, 'line-width': 0.8 },
          });
          m.addLayer({
            id: 'hex-outline',
            type: 'line',
            source: 'hexes',
            filter: ['==', ['get', 'mine'], true],
            paint: { 'line-color': ['get', 'color'], 'line-width': 1.5 },
          });
          // The course: your trail in magenta on a white casing, like an overprinted orienteering course.
          m.addLayer({
            id: 'trail-casing',
            type: 'line',
            source: 'trail',
            layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: { 'line-color': '#FFFFFF', 'line-width': 8, 'line-opacity': 0.9 },
          });
          m.addLayer({
            id: 'trail',
            type: 'line',
            source: 'trail',
            layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: { 'line-color': C.accent, 'line-width': 4.5 },
          });
          m.addLayer({
            id: 'close',
            type: 'line',
            source: 'close',
            paint: { 'line-color': C.accent, 'line-width': 2.5, 'line-dasharray': [1.5, 2] },
          });
          // Where the loop started: the ring is the real 35 m closing zone, the triangle marks the start.
          m.addLayer({
            id: 'start-ring',
            type: 'circle',
            source: 'points',
            filter: ['==', ['get', 'kind'], 'start'],
            paint: {
              'circle-radius': ['interpolate', ['exponential', 2], ['zoom'], 10, ['get', 'r10'], 20, ['get', 'r20']],
              'circle-color': C.accent,
              'circle-opacity': 0.08,
              'circle-stroke-color': C.accent,
              'circle-stroke-width': 2.5,
            },
          });
          m.addLayer({
            id: 'start',
            type: 'symbol',
            source: 'points',
            filter: ['==', ['get', 'kind'], 'start'],
            layout: { 'icon-image': 'start-triangle', 'icon-allow-overlap': true, 'icon-ignore-placement': true },
          });
          // You: the usual blue position dot, so it never mixes with the course.
          m.addLayer({
            id: 'halo',
            type: 'circle',
            source: 'points',
            filter: ['==', ['get', 'kind'], 'user'],
            paint: { 'circle-radius': 18, 'circle-color': C.water, 'circle-opacity': 0.18 },
          });
          m.addLayer({
            id: 'dots',
            type: 'circle',
            source: 'points',
            filter: ['==', ['get', 'kind'], 'user'],
            paint: { 'circle-radius': 7, 'circle-color': C.water, 'circle-stroke-color': '#FFFFFF', 'circle-stroke-width': 3 },
          });
          setReady(true);
        };

        m.on('style.load', () => {
          styleLoaded = true;
          addLayers();
        });
        m.on('error', (e) => {
          console.warn('[map]', e?.error?.message ?? e);
          // Main style unavailable: fall back to the other OpenFreeMap style once.
          if (!styleLoaded && !fellBack) {
            fellBack = true;
            m.setStyle(FALLBACK_STYLE);
          }
        });
        m.on('moveend', () => cb.current.onRegionChange?.(regionOf(m)));
        m.on('dragstart', () => cb.current.onUserPan?.());
        m.on('load', () => {
          cb.current.onRegionChange?.(regionOf(m));
          if (pendingCenter.current) {
            const { p, zoomIn } = pendingCenter.current;
            pendingCenter.current = null;
            m.jumpTo({ center: lngLat(p), zoom: zoomIn ? STREET_ZOOM : m.getZoom() });
          }
        });
      })
      .catch(() => setFailed(true));
    return () => {
      disposed = true;
      map.current?.remove();
      map.current = null;
    };
    // The map is created once; later region changes go through centerOn.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Data → map sources.
  useEffect(() => {
    const src = ready ? (map.current?.getSource('hexes') as GeoJSONSource | undefined) : undefined;
    src?.setData({
      type: 'FeatureCollection',
      features: hexes.map((h) => {
        const ring = h.boundary.map(([lat, lng]) => [lng, lat]);
        if (ring.length) ring.push(ring[0]);
        return {
          type: 'Feature' as const,
          properties: { color: h.color, mine: h.owner === me },
          geometry: { type: 'Polygon' as const, coordinates: [ring] },
        };
      }),
    });
  }, [ready, hexes, me]);

  useEffect(() => {
    const src = ready ? (map.current?.getSource('trail') as GeoJSONSource | undefined) : undefined;
    src?.setData(
      trail && trail.length > 1
        ? { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: trail.map(lngLat) } }
        : empty,
    );
  }, [ready, trail]);

  useEffect(() => {
    const src = ready ? (map.current?.getSource('close') as GeoJSONSource | undefined) : undefined;
    src?.setData(
      closeLine
        ? { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: closeLine.map(lngLat) } }
        : empty,
    );
  }, [ready, closeLine]);

  useEffect(() => {
    const src = ready ? (map.current?.getSource('points') as GeoJSONSource | undefined) : undefined;
    const features = [];
    if (trailStart) {
      const lat = trailStart.latitude;
      features.push({
        type: 'Feature' as const,
        properties: { kind: 'start', r10: metresToPx(CLOSE_DIST_M, lat, 10), r20: metresToPx(CLOSE_DIST_M, lat, 20) },
        geometry: { type: 'Point' as const, coordinates: lngLat(trailStart) },
      });
    }
    if (user) {
      features.push({ type: 'Feature' as const, properties: { kind: 'user' }, geometry: { type: 'Point' as const, coordinates: lngLat(user) } });
    }
    src?.setData({ type: 'FeatureCollection', features });
  }, [ready, user, trailStart]);

  return (
    <div style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: C.bg }}>
      <style>{`.loop-map .maplibregl-ctrl-bottom-right,.loop-map .maplibregl-ctrl-bottom-left{bottom:${bottomInset}px}`}</style>
      <div ref={box} className="loop-map" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
      {failed ? (
        <div style={{ position: 'absolute', top: '45%', width: '100%', textAlign: 'center', color: C.muted, fontFamily: 'AtkinsonHyperlegible_400Regular, sans-serif' }}>
          The map couldn’t load. Check your connection and reload.
        </div>
      ) : null}
    </div>
  );
}

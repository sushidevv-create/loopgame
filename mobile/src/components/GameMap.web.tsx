// Map in the browser: MapLibre GL with free OpenFreeMap tiles (no key, no usage limits).
// Credits shown: OpenMapTiles + OpenStreetMap (required); see CREDITS.
// MapLibre is loaded at runtime from /vendor/maplibre (copied there by scripts/copy-maplibre.mjs),
// because its module build can't go through the app bundler.
import type { GeoJSONSource, Map as MlMap, StyleSpecification } from 'maplibre-gl';
import { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { C, F, routeColor, SCHEME } from '../lib/theme';
import type { LatLng, MapRegion } from '../lib/types';
import type { PreviewHex } from '../lib/preview';
import type { GameMapProps } from './GameMap.types';

export type { GameMapHandle } from './GameMap.types';

type MapLibre = typeof import('maplibre-gl');

const DARK_STYLE = 'https://tiles.openfreemap.org/styles/dark';
const LIGHT_STYLE = 'https://tiles.openfreemap.org/styles/positron';
// The map follows the app's Light / Dark setting; the light style doubles as the fallback.
const STYLE = SCHEME === 'light' ? LIGHT_STYLE : DARK_STYLE;
const FALLBACK_STYLE = LIGHT_STYLE;

// Map credits: the OpenStreetMap licence and the OpenMapTiles schema both require these two on
// screen. The tile host's own name isn't required, so it's left out.
const CREDITS =
  '<a href="https://openmaptiles.org/" target="_blank" rel="noopener">© OpenMapTiles</a> ' +
  '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>';

const withCredits = (_prev: StyleSpecification | undefined, next: StyleSpecification): StyleSpecification => ({
  ...next,
  sources: Object.fromEntries(
    Object.entries(next.sources).map(([id, src]) => [id, 'attribution' in src && src.attribution ? { ...src, attribution: CREDITS } : src]),
  ) as StyleSpecification['sources'],
});
/** How close you must come back to close a loop (matches RULES.closeDistM on the server). */
const CLOSE_DIST_M = 35;

/** Metres → pixels at a zoom level (MapLibre's 512 px tiles). */
const metresToPx = (m: number, lat: number, zoom: number) => m / ((40075016 * Math.cos((lat * Math.PI) / 180)) / (512 * 2 ** zoom));

/** Start marker: an open triangle in the player's line colour. */
function startTriangle(line: string): ImageData {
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
  g.fillStyle = 'rgba(14,17,22,0.85)';
  g.fill();
  g.lineWidth = 6;
  g.strokeStyle = line;
  g.stroke();
  return g.getImageData(0, 0, size, size);
}
/** Preview/flash hexagons as GeoJSON polygons. */
function hexCollection(cells: PreviewHex[]) {
  return {
    type: 'FeatureCollection' as const,
    features: cells.map((h) => {
      const ring = h.boundary.map(([lat, lng]) => [lng, lat]);
      if (ring.length) ring.push(ring[0]);
      return { type: 'Feature' as const, properties: {}, geometry: { type: 'Polygon' as const, coordinates: [ring] } };
    }),
  };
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
  color,
  trailColor,
  closeLine,
  trailStart,
  preview,
  flash,
  bottomInset = 0,
}: GameMapProps) {
  const box = useRef<HTMLDivElement | null>(null);
  const map = useRef<MlMap | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const cb = useRef({ onRegionChange, onUserPan });
  // Your colour fills; lines use its darker partner on the light map so they stay readable.
  const fill = color ?? C.accent;
  const line = routeColor(trailColor ?? fill);
  const ownLine = routeColor(fill);
  const paint = useRef({ fill, line, ownLine });
  useEffect(() => {
    paint.current = { fill, line, ownLine };
  });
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
        const m = new ml.Map({
          container: box.current,
          style: STYLE,
          center: lngLat(initialRegion),
          zoom: zoomFor(initialRegion, box.current.clientWidth || 390),
          // Added below, after the credits fix, so it reads the fixed text.
          attributionControl: false,
          transformStyle: withCredits,
          pitchWithRotate: false,
          dragRotate: false,
        });
        m.touchZoomRotate.disableRotation();
        map.current = m;
        // Vector sources load their credit from the tile server after the style (TileJSON), which
        // would bring the host's name back. Replace it before the credits control reads it.
        m.on('sourcedata', (e: { sourceId?: string }) => {
          const src = e.sourceId ? (m.getSource(e.sourceId) as { attribution?: string } | undefined) : undefined;
          if (src?.attribution && src.attribution !== CREDITS) src.attribution = CREDITS;
        });
        m.addControl(new ml.AttributionControl({ compact: true }));

        const addLayers = () => {
          if (m.getSource('hexes')) return;
          m.addSource('hexes', { type: 'geojson', data: empty });
          m.addSource('preview', { type: 'geojson', data: empty });
          m.addSource('flash', { type: 'geojson', data: empty });
          m.addSource('trail', { type: 'geojson', data: empty });
          m.addSource('close', { type: 'geojson', data: empty });
          m.addSource('points', { type: 'geojson', data: empty });
          if (!m.hasImage('start-triangle')) m.addImage('start-triangle', startTriangle(paint.current.ownLine), { pixelRatio: 2 });
          m.addLayer({
            id: 'hex-fill',
            type: 'fill',
            source: 'hexes',
            paint: { 'fill-color': ['get', 'color'], 'fill-opacity': ['case', ['get', 'mine'], 0.6, 0.45] },
          });
          m.addLayer({
            id: 'hex-outline',
            type: 'line',
            source: 'hexes',
            filter: ['==', ['get', 'mine'], true],
            paint: { 'line-color': ['get', 'color'], 'line-width': 1 },
          });
          // Live preview: what closing the loop now would capture.
          m.addLayer({
            id: 'preview-fill',
            type: 'fill',
            source: 'preview',
            paint: { 'fill-color': paint.current.fill, 'fill-opacity': 0.2 },
          });
          m.addLayer({
            id: 'preview-edge',
            type: 'line',
            source: 'preview',
            paint: { 'line-color': paint.current.ownLine, 'line-opacity': 0.7, 'line-width': 1, 'line-dasharray': [2, 2] },
          });
          // The moment of capture: the new hexes flash solid, then settle into normal territory.
          m.addLayer({
            id: 'flash-fill',
            type: 'fill',
            source: 'flash',
            paint: { 'fill-color': paint.current.fill, 'fill-opacity': 0 },
          });
          // The walk: a 4.5 px line in the player's colour over an 8.5 px casing, readable on any street.
          m.addLayer({
            id: 'trail-casing',
            type: 'line',
            source: 'trail',
            layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: { 'line-color': C.routeCasing, 'line-width': 8.5 },
          });
          m.addLayer({
            id: 'trail',
            type: 'line',
            source: 'trail',
            layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: { 'line-color': paint.current.line, 'line-width': 4.5 },
          });
          m.addLayer({
            id: 'close',
            type: 'line',
            source: 'close',
            paint: { 'line-color': paint.current.ownLine, 'line-width': 2.5, 'line-dasharray': [2, 2] },
          });
          // Where the loop started: the ring is the real 35 m closing zone, the triangle marks the start.
          m.addLayer({
            id: 'start-ring',
            type: 'circle',
            source: 'points',
            filter: ['==', ['get', 'kind'], 'start'],
            paint: {
              'circle-radius': ['interpolate', ['exponential', 2], ['zoom'], 10, ['get', 'r10'], 20, ['get', 'r20']],
              'circle-color': paint.current.fill,
              'circle-opacity': 0.1,
              'circle-stroke-color': paint.current.ownLine,
              'circle-stroke-width': 2,
            },
          });
          m.addLayer({
            id: 'start',
            type: 'symbol',
            source: 'points',
            filter: ['==', ['get', 'kind'], 'start'],
            layout: { 'icon-image': 'start-triangle', 'icon-allow-overlap': true, 'icon-ignore-placement': true },
          });
          m.addLayer({
            id: 'halo',
            type: 'circle',
            source: 'points',
            filter: ['==', ['get', 'kind'], 'user'],
            paint: { 'circle-radius': 18, 'circle-color': paint.current.fill, 'circle-opacity': 0.22 },
          });
          m.addLayer({
            id: 'dots',
            type: 'circle',
            source: 'points',
            filter: ['==', ['get', 'kind'], 'user'],
            paint: { 'circle-radius': 7, 'circle-color': paint.current.ownLine, 'circle-stroke-color': C.routeCasing, 'circle-stroke-width': 3 },
          });
          setReady(true);
        };

        m.on('style.load', () => {
          styleLoaded = true;
          addLayers();
        });
        m.on('error', (e) => {
          console.warn('[map]', e?.error?.message ?? e);
          // Dark style unavailable: fall back to the light one once.
          if (!styleLoaded && (m.getStyle() as StyleSpecification | undefined)?.name !== 'Positron') {
            styleLoaded = true;
            m.setStyle(FALLBACK_STYLE, { transformStyle: withCredits });
          }
        });
        m.on('moveend', () => cb.current.onRegionChange?.(regionOf(m)));
        m.on('dragstart', () => cb.current.onUserPan?.());
        m.on('load', () => {
          cb.current.onRegionChange?.(regionOf(m));
          // Map credits (required by the OpenStreetMap licence) start folded into the small ⓘ button;
          // tapping it shows them. MapLibre otherwise opens them until the map is first moved.
          const attrib = box.current?.querySelector('.maplibregl-ctrl-attrib');
          attrib?.classList.remove('maplibregl-compact-show');
          attrib?.removeAttribute('open');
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
    const src = ready ? (map.current?.getSource('preview') as GeoJSONSource | undefined) : undefined;
    src?.setData(hexCollection(preview ?? []));
  }, [ready, preview]);

  useEffect(() => {
    const m = ready ? map.current : null;
    const src = m?.getSource('flash') as GeoJSONSource | undefined;
    if (!m || !src || !flash?.length) return;
    src.setData(hexCollection(flash));
    const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const total = reduce ? 600 : 1400;
    const t0 = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const f = Math.min(1, (now - t0) / total);
      // Quick rise to solid, then fade out as the real territory shows underneath.
      const o = reduce ? 0.6 * (1 - f) : f < 0.15 ? (f / 0.15) * 0.85 : 0.85 * (1 - (f - 0.15) / 0.85);
      if (m.getLayer('flash-fill')) m.setPaintProperty('flash-fill', 'fill-opacity', o);
      if (f < 1) raf = requestAnimationFrame(tick);
      else src.setData({ type: 'FeatureCollection', features: [] });
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [ready, flash]);

  useEffect(() => {
    const src = ready ? (map.current?.getSource('trail') as GeoJSONSource | undefined) : undefined;
    src?.setData(
      trail && trail.length > 1
        ? { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: trail.map(lngLat) } }
        : empty,
    );
  }, [ready, trail]);

  // The player's colour can arrive after the map (profile still loading): repaint when it does.
  useEffect(() => {
    const m = ready ? map.current : null;
    if (!m) return;
    const set = (layer: string, prop: Parameters<MlMap['setPaintProperty']>[1], value: string) => {
      if (m.getLayer(layer)) m.setPaintProperty(layer, prop, value);
    };
    set('trail', 'line-color', line);
    set('close', 'line-color', ownLine);
    set('preview-fill', 'fill-color', fill);
    set('preview-edge', 'line-color', ownLine);
    set('flash-fill', 'fill-color', fill);
    set('start-ring', 'circle-color', fill);
    set('start-ring', 'circle-stroke-color', ownLine);
    set('halo', 'circle-color', fill);
    set('dots', 'circle-color', ownLine);
    if (m.hasImage('start-triangle')) m.updateImage('start-triangle', startTriangle(ownLine));
  }, [ready, fill, line, ownLine]);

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
        <div style={{ position: 'absolute', top: '45%', width: '100%', textAlign: 'center', color: C.muted, fontFamily: F.body.fontFamily }}>
          The map couldn’t load. Check your connection and reload.
        </div>
      ) : null}
    </div>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getHexes, type Hex, type Sport } from '../lib/api';
import { todayUtc } from '../lib/geo';
import type { MapRegion as Region } from '../lib/types';
import { DEMO, onDemoChange } from '../lib/demo/flag';
import { supabase } from '../lib/supabase';

type OwnershipRow = { round_date: string; sport?: Sport; h3: string; owner: string; boundary: [number, number][] };
type Held = Hex & { sport: Sport };
/** Both games share one cache; each entry remembers its map. */
const keyOf = (sport: Sport, h3: string) => `${sport}:${h3}`;

const MAX_DRAWN = 1500;

function boundsOf(r: Region, pad = 0.25) {
  const dLat = r.latitudeDelta * (0.5 + pad);
  const dLng = r.longitudeDelta * (0.5 + pad);
  return { minLat: r.latitude - dLat, maxLat: r.latitude + dLat, minLng: r.longitude - dLng, maxLng: r.longitude + dLng };
}

/**
 * Today's hexagons for the visible map area of one game (bike or on foot), kept live with
 * Supabase Realtime: when anyone captures ground, it appears here within a second or two.
 */
export function useHexes(region: Region | null, sport: Sport) {
  const [hexes, setHexes] = useState<Map<string, Held>>(new Map());
  const colors = useRef<Map<string, string>>(new Map());
  const round = useRef(todayUtc());

  const colorFor = useCallback(async (owner: string) => {
    const known = colors.current.get(owner);
    if (known) return known;
    const { data } = await supabase.from('profiles').select('color').eq('id', owner).maybeSingle();
    const c = data?.color ?? '#9BA3AF';
    colors.current.set(owner, c);
    return c;
  }, []);

  const refresh = useCallback(async () => {
    if (!region) return;
    // A new day means a new, empty map.
    if (round.current !== todayUtc()) {
      round.current = todayUtc();
      setHexes(new Map());
    }
    try {
      const rows = await getHexes(boundsOf(region), sport);
      rows.forEach((h) => colors.current.set(h.owner, h.color));
      setHexes((prev) => {
        const next = new Map(prev);
        rows.forEach((h) => next.set(keyOf(sport, h.h3), { ...h, sport }));
        return next;
      });
    } catch {
      // offline: keep what we have
    }
  }, [region, sport]);

  // Fetch when the map stops moving (debounced).
  useEffect(() => {
    const id = setTimeout(refresh, 300);
    return () => clearTimeout(id);
  }, [refresh]);

  // Demo mode: redraw whenever you or a computer rival captures ground.
  useEffect(() => {
    if (!DEMO) return;
    return onDemoChange(() => {
      refresh();
    });
  }, [refresh]);

  // Live updates.
  useEffect(() => {
    if (DEMO) return;
    const channel = supabase
      .channel('hex-ownership')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'hex_ownership' },
        async (payload) => {
          const row = payload.new as OwnershipRow | undefined;
          if (!row?.h3 || row.round_date !== todayUtc()) return;
          const rowSport = row.sport ?? 'bike';
          const color = await colorFor(row.owner);
          setHexes((prev) => {
            const next = new Map(prev);
            next.set(keyOf(rowSport, row.h3), { h3: row.h3, owner: row.owner, color, boundary: row.boundary, sport: rowSport });
            return next;
          });
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [colorFor]);

  /** Re-colour a rider's hexes immediately (used when you change your own colour). */
  const recolor = useCallback((owner: string, color: string) => {
    colors.current.set(owner, color);
    setHexes((prev) => {
      const next = new Map(prev);
      next.forEach((h, k) => {
        if (h.owner === owner) next.set(k, { ...h, color });
      });
      return next;
    });
  }, []);

  const visible = useMemo(() => {
    if (!region) return [];
    const b = boundsOf(region, 0.1);
    const out: Hex[] = [];
    for (const h of hexes.values()) {
      if (h.sport !== sport) continue;
      const [lat, lng] = h.boundary[0] ?? [0, 0];
      if (lat >= b.minLat && lat <= b.maxLat && lng >= b.minLng && lng <= b.maxLng) out.push(h);
      if (out.length >= MAX_DRAWN) break;
    }
    return out;
  }, [hexes, region, sport]);

  return { visible, refresh, recolor };
}

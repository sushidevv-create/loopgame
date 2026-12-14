import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { GameMap, type GameMapHandle } from '../components/GameMap';
import { HexScene } from '../components/HexScene';
import { AlertIcon, LocateIcon } from '../components/Icons';
import { Body, Button, Display, Muted, Toast } from '../components/ui';
import { useHexes } from '../hooks/useHexes';
import { useScreenAwake } from '../hooks/useScreenAwake';
import { describeEvent, finishRide, sendPoints, startRide, type UploadPoint } from '../lib/api';
import { useUserId } from '../lib/auth';
import { DEMO, DEMO_FALLBACK } from '../lib/demo/flag';
import { simulateRide } from '../lib/demo/sim';
import { isSport, SPORT_LABEL, SPORT_MAX_KMH, SPORT_VERB, useSport } from '../lib/sport';
import { confirm } from '../lib/dialog';
import { FIRST_CAPTURE_KEY } from '../lib/flags';
import { distM, formatDuration, km, ringAreaKm2 } from '../lib/geo';
import { requestPermission, watchPosition, type Fix, type RecordingMode } from '../lib/location';
import { saveTrail } from '../lib/trails';
import { preloadPreview, previewCells, type PreviewHex } from '../lib/preview';
import { C, F, GAME } from '../lib/theme';
import { WORLD, type LatLng, type MapRegion } from '../lib/types';

type Phase = 'starting' | 'riding' | 'paused' | 'finishing' | 'error';
type ToastMsg = { id: number; title: string; detail?: string; kind: 'good' | 'warn' };

const FLUSH_EVERY_MS = 8000;
const FLUSH_SIMULATED_MS = 2000;

/** Back to the map. On the web, replace the address too, so a reload doesn't start a new ride. */
function leaveRide() {
  if (Platform.OS === 'web' || !router.canGoBack()) router.replace('/');
  else router.back();
}
const MAX_ACC_M = 30;

export default function RideScreen() {
  const awake = useScreenAwake();
  const me = useUserId();
  const map = useRef<GameMapHandle>(null);
  const params = useLocalSearchParams<{ sport?: string; sim?: string; lat?: string; lng?: string }>();
  const chosen = useSport().sport;
  // Bike or on foot: which map this ride counts on (fixed for the whole ride).
  const [sport] = useState(() => (isSport(params.sport) ? params.sport : chosen));
  const maxSpeedMps = SPORT_MAX_KMH[sport] / 3.6;
  // Demo loop: the ride is simulated, starting where the map was.
  const simulated = DEMO && params.sim === '1';
  const simStart = useRef({
    lat: Number(params.lat) || DEMO_FALLBACK.latitude,
    lng: Number(params.lng) || DEMO_FALLBACK.longitude,
  });

  const [phase, setPhase] = useState<Phase>('starting');
  const [error, setError] = useState<string | null>(null);
  const [rideId, setRideId] = useState<string | null>(null);
  const [region, setRegion] = useState<MapRegion | null>(null);
  const [trail, setTrail] = useState<LatLng[]>([]);
  const [pos, setPos] = useState<LatLng | null>(null);
  const [speedKmh, setSpeedKmh] = useState(0);
  const [distance, setDistance] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [hexes, setHexes] = useState(0);
  const [trailStart, setTrailStart] = useState<LatLng | null>(null);
  const [openDistance, setOpenDistance] = useState(0);
  const [toast, setToast] = useState<ToastMsg | null>(null);
  const [offline, setOffline] = useState(false);
  const [weakGps, setWeakGps] = useState(false);
  const [mode, setMode] = useState<RecordingMode | null>(null);
  const trailRef = useRef<LatLng[]>([]);
  useEffect(() => {
    trailRef.current = trail;
  }, [trail]);
  // Lets GPS fixes trigger an upload: on a locked iPhone, timers may not run but location updates do.
  const flushRef = useRef<() => unknown>(() => {});
  const lastFlushAt = useRef(0);
  const [follow, setFollow] = useState(true);
  const [celebrate, setCelebrate] = useState<number | null>(null);

  const buffer = useRef<UploadPoint[]>([]);
  const sending = useRef(false);
  const lastGood = useRef<{ p: LatLng; t: number } | null>(null);
  const runningSince = useRef<number | null>(null);
  const banked = useRef(0);
  const followRef = useRef(true);
  const firstFix = useRef(true);

  useEffect(() => {
    followRef.current = follow;
  }, [follow]);

  const { visible } = useHexes(region, sport);

  // ---- live capture preview ---------------------------------------------
  const [preview, setPreview] = useState<PreviewHex[]>([]);
  const [flash, setFlash] = useState<PreviewHex[] | null>(null);
  const previewRef = useRef<PreviewHex[]>([]);
  const openRingRef = useRef<LatLng[] | null>(null);
  const myCellsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    previewRef.current = preview;
  }, [preview]);
  useEffect(() => {
    myCellsRef.current = new Set(visible.filter((h) => h.owner === me).map((h) => h.h3));
  }, [visible, me]);

  const showToast = useCallback((t: Omit<ToastMsg, 'id'>) => {
    const id = Date.now();
    setToast({ ...t, id });
    setTimeout(() => setToast((cur) => (cur?.id === id ? null : cur)), 6000);
  }, []);

  // ---- start -------------------------------------------------------------
  useEffect(() => {
    (async () => {
      const permission = simulated ? 'granted' : await requestPermission();
      if (permission !== 'granted') {
        setError(
          Platform.OS === 'web'
            ? 'LOOP needs your location to record a walk. Allow location for this site in your browser settings, then try again.'
            : 'LOOP needs your location to record a walk. Turn it on in Settings.',
        );
        setPhase('error');
        return;
      }
      try {
        const { rideId } = await startRide(sport);
        setRideId(rideId);
        runningSince.current = Date.now();
        setPhase('riding');
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
        setPhase('error');
      }
    })();
  }, [simulated, sport]);

  // ---- GPS ---------------------------------------------------------------
  const onFix = useCallback((f: Fix) => {
    const p = { latitude: f.lat, longitude: f.lng };
    simStart.current = { lat: f.lat, lng: f.lng };
    buffer.current.push({ lat: f.lat, lng: f.lng, t: f.t, acc: f.acc, mocked: f.mocked });
    setPos(p);
    if (firstFix.current) {
      firstFix.current = false;
      map.current?.centerOn(p, true);
    }
    if (f.acc != null && f.acc > MAX_ACC_M) {
      setWeakGps(true);
      return; // too fuzzy to draw or count
    }
    setWeakGps(false);

    const prev = lastGood.current;
    if (prev) {
      const d = distM(prev.p, p);
      const dt = (f.t - prev.t) / 1000;
      if (dt > 0 && d / dt <= maxSpeedMps && d >= 2) setDistance((x) => x + d);
      const v = f.speed != null && f.speed >= 0 ? f.speed : dt > 0 ? d / dt : 0;
      setSpeedKmh(Math.min(99, v * 3.6));
    }
    lastGood.current = { p, t: f.t };
    setTrail((tr) => (tr.length > 5000 ? [...tr.slice(-4000), p] : [...tr, p]));
    if (f.t - lastFlushAt.current > FLUSH_EVERY_MS) {
      lastFlushAt.current = f.t;
      flushRef.current();
    }
    if (followRef.current && !firstFix.current) map.current?.centerOn(p);
  }, [maxSpeedMps]);

  useEffect(() => {
    if (phase !== 'riding') return;
    if (simulated) {
      const target = async (p: { lat: number; lng: number }) => (await import('../lib/demo/backend')).nearestRivalHex(p, sport);
      return simulateRide(simStart.current, sport, onFix, target);
    }
    return watchPosition(
      onFix,
      (message, fatal) => {
        if (fatal) {
          setError(message);
          setPhase('error');
        } else setWeakGps(true);
      },
      setMode,
    );
  }, [phase, onFix, simulated, sport]);

  // ---- timer -------------------------------------------------------------
  useEffect(() => {
    const id = setInterval(() => {
      const live = runningSince.current ? Date.now() - runningSince.current : 0;
      setElapsed(banked.current + live);
    }, 1000);
    return () => clearInterval(id);
  }, []);

  // ---- upload ------------------------------------------------------------
  const flush = useCallback(async () => {
    if (!rideId || sending.current || buffer.current.length === 0) return true;
    sending.current = true;
    const batch = buffer.current.slice(0, 500);
    try {
      const res = await sendPoints(rideId, batch);
      buffer.current.splice(0, batch.length);
      setOffline(false);
      setHexes(res.hexesCaptured);
      setOpenDistance(res.openDistanceM);
      setTrailStart(res.trailStart ? { latitude: res.trailStart.lat, longitude: res.trailStart.lng } : null);
      for (const e of res.events) {
        const d = describeEvent(e);
        showToast({ ...d, kind: e.type === 'captured' ? 'good' : 'warn' });
        if (e.type === 'captured' && e.hexes > 0) {
          if (previewRef.current.length) {
            setFlash(previewRef.current);
            setTimeout(() => setFlash(null), 1600);
          }
          setPreview([]);
          openRingRef.current = null;
        }
        if (e.type === 'captured' && e.hexes > 0 && (await AsyncStorage.getItem(FIRST_CAPTURE_KEY)) !== '1') {
          AsyncStorage.setItem(FIRST_CAPTURE_KEY, '1');
          setCelebrate(e.hexes);
        }
      }
      if (res.warning) showToast({ title: 'GPS problem', detail: res.warning, kind: 'warn' });
      return true;
    } catch {
      setOffline(true);
      return false;
    } finally {
      sending.current = false;
    }
  }, [rideId, showToast]);
  useEffect(() => {
    flushRef.current = flush;
  }, [flush]);

  useEffect(() => {
    if (!rideId) return;
    const id = setInterval(flush, simulated ? FLUSH_SIMULATED_MS : FLUSH_EVERY_MS);
    return () => clearInterval(id);
  }, [rideId, flush, simulated]);

  // ---- controls ----------------------------------------------------------
  function togglePause() {
    if (phase === 'riding') {
      if (runningSince.current) banked.current += Date.now() - runningSince.current;
      runningSince.current = null;
      setPhase('paused');
      flush();
    } else if (phase === 'paused') {
      runningSince.current = Date.now();
      setPhase('riding');
    }
  }

  const finish = useCallback(async () => {
    setPhase('finishing');
    for (let i = 0; i < 5 && buffer.current.length; i++) {
      if (!(await flush())) break;
    }
    try {
      if (rideId) await finishRide(rideId);
    } catch {
      // the daily job closes forgotten rides anyway
    }
    if (!rideId) return leaveRide();
    await saveTrail(rideId, trailRef.current);
    // Straight to the summary, like finishing an activity elsewhere; the ride screen leaves the history.
    router.replace({ pathname: '/activity/[id]', params: { id: rideId } });
  }, [flush, rideId]);

  const confirmFinish = useCallback(async () => {
    if (!rideId) return leaveRide();
    if (await confirm(`${SPORT_VERB[sport].finish}?`, 'Your captured hexes stay on the map until midnight UTC.', 'Finish', true)) finish();
  }, [rideId, finish, sport]);

  // Android back button
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      confirmFinish();
      return true;
    });
    return () => sub.remove();
  }, [confirmFinish]);

  // Browser: warn before closing or reloading the tab mid-ride.
  useEffect(() => {
    if (Platform.OS !== 'web' || (phase !== 'riding' && phase !== 'paused')) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [phase]);

  // ---- "close your loop" hint ------------------------------------------
  const hint = useMemo(() => {
    if (!trailStart || !pos || openDistance < GAME.minLoopLenM) return null;
    const toStart = distM(pos, trailStart);
    let idx = 0;
    let best = Infinity;
    for (let i = Math.max(0, trail.length - 4000); i < trail.length; i++) {
      const d = distM(trail[i], trailStart);
      if (d < best) {
        best = d;
        idx = i;
      }
    }
    const ring = trail.slice(idx);
    const area = ringAreaKm2(ring);
    return {
      ring,
      toStart: Math.round(toStart),
      hexesInside: Math.round(area / GAME.hexAreaKm2[sport]),
      tooBig: area > GAME.maxAreaKm2,
      closeness: Math.max(0.03, Math.min(1, 1 - toStart / 1000)),
    };
  }, [trailStart, pos, openDistance, trail, sport]);

  // Recompute the preview at most once a second, only while a loop could close.
  const openRing = hint && !hint.tooBig ? hint.ring : null;
  useEffect(() => {
    openRingRef.current = openRing;
  }, [openRing]);
  const hasHint = !!hint;
  useEffect(() => {
    if (phase !== 'riding') return;
    preloadPreview();
    let last: LatLng | undefined;
    let busy = false;
    let alive = true;
    const id = setInterval(async () => {
      const ring = openRingRef.current;
      if (!ring) {
        if (previewRef.current.length) setPreview([]);
        last = undefined;
        return;
      }
      const end = ring[ring.length - 1];
      if (busy || end === last) return;
      busy = true;
      last = end;
      try {
        const cells = await previewCells(ring, sport);
        const mine = myCellsRef.current;
        if (alive && openRingRef.current) setPreview(cells.filter((c) => !mine.has(c.h3)));
      } catch {
        // Preview is a nice-to-have: if the maths can't load, the ride carries on without it.
      } finally {
        busy = false;
      }
    }, 1000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [phase, sport, hasHint]);

  // ---- render ------------------------------------------------------------
  if (phase === 'error') {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: C.bg, padding: 24, justifyContent: 'center', gap: 16 }}>
        <Display style={{ fontSize: 24 }}>Can’t record the walk</Display>
        <Body style={{ color: C.textSoft }}>{error}</Body>
        <Button label="Back to map" onPress={leaveRide} />
      </SafeAreaView>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <GameMap
        ref={map}
        hexes={visible}
        me={me}
        initialRegion={WORLD}
        onRegionChange={setRegion}
        onUserPan={() => setFollow(false)}
        user={pos}
        trail={trail}
        closeLine={hint && pos && trailStart ? [pos, trailStart] : null}
        trailStart={openDistance > 0 ? trailStart : null}
        preview={hint && !hint.tooBig ? preview : []}
        flash={flash}
        bottomInset={hint ? 230 : 120}
      />

      {/* Top: time large, then distance, speed and hexes, on solid ground so they read at a glance. */}
      <SafeAreaView edges={['top']} style={st.top}>
        <View style={st.topRow}>
          <View style={st.statusPill}>
            <View style={[st.dot, { backgroundColor: phase === 'riding' ? C.accent : C.muted }]} />
            <Text style={st.status} numberOfLines={1}>
              {phase === 'starting' ? 'Starting…' : phase === 'paused' ? 'Paused' : phase === 'finishing' ? 'Saving…' : simulated ? `Demo, ${SPORT_LABEL[sport]}` : `Recording, ${SPORT_LABEL[sport]}`}
            </Text>
            {offline ? <Muted style={{ color: '#FF8A4C' }}>offline</Muted> : weakGps ? <Muted style={{ color: '#FF8A4C' }}>weak GPS</Muted> : null}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Follow my position"
            onPress={() => {
              setFollow(true);
              if (pos) map.current?.centerOn(pos);
            }}
            style={[st.round, follow && { opacity: 0.5 }]}
          >
            <LocateIcon color={C.text} />
          </Pressable>
        </View>
        <Text style={st.time} accessibilityLabel={`Time ${formatDuration(elapsed)}`}>
          {formatDuration(elapsed)}
        </Text>
        <Muted style={{ textAlign: 'center', fontSize: 15, marginTop: -2 }}>Time</Muted>
        <View style={st.bigStats}>
          <BigStat label="Distance (km)" value={km(distance)} />
          <BigStat label={sport === 'foot' ? 'Pace (/km)' : 'Speed (km/h)'} value={sport === 'foot' ? paceText(speedKmh) : speedKmh.toFixed(1)} />
          <BigStat label="Hexes" value={`+${hexes}`} />
        </View>
      </SafeAreaView>

      <View style={st.notes} pointerEvents="box-none">
        {awake.ok === false ? (
          <View style={st.warn}>
            <AlertIcon size={18} color="#FF8A4C" />
            <View style={{ flex: 1, gap: 6 }}>
              <Body style={{ fontSize: 14 }}>Your screen may turn off, which pauses recording.</Body>
              <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                <Pressable accessibilityRole="button" onPress={awake.retry} style={st.warnBtn}>
                  <Text style={{ ...F.bodyBold, color: C.accentInk, fontSize: 14 }}>Keep screen on</Text>
                </Pressable>
                <Muted style={{ flex: 1, minWidth: 140 }}>or set Auto-Lock to Never</Muted>
              </View>
            </View>
          </View>
        ) : null}
        {Platform.OS === 'ios' && mode === 'foreground' && !simulated ? (
          <View style={st.warn}>
            <AlertIcon size={18} color="#FF8A4C" />
            <View style={{ flex: 1, gap: 6 }}>
              <Body style={{ fontSize: 14 }}>Locking your phone pauses recording. Set LOOP’s location to Always to keep recording.</Body>
              <Pressable accessibilityRole="button" onPress={() => Linking.openSettings()} style={[st.warnBtn, { alignSelf: 'flex-start' }]}>
                <Text style={{ ...F.bodyBold, color: C.accentInk, fontSize: 14 }}>Open Settings</Text>
              </Pressable>
            </View>
          </View>
        ) : null}
        {mode === 'background' && !toast ? <Muted style={{ textAlign: 'center' }}>Recording carries on with your phone locked.</Muted> : null}
        {toast ? <Toast title={toast.title} detail={toast.detail} kind={toast.kind} /> : null}
      </View>

      <SafeAreaView edges={['bottom']} style={st.bottom} pointerEvents="box-none">
        {hint ? (
          <View style={st.loopCard}>
            <View style={st.row}>
              <Text style={st.loopTitle}>{hint.tooBig ? 'Loop too big to capture' : 'Close your loop'}</Text>
              <Muted style={{ fontSize: 14, color: C.textSoft }}>
                {hint.tooBig ? `max ${GAME.maxAreaKm2} km²` : preview.length ? `+${preview.length} hexes if you close now` : `≈ ${hint.hexesInside} hexes inside`}
              </Muted>
            </View>
            <View style={st.track}>
              <View style={[st.fill, { width: `${Math.round(hint.closeness * 100)}%` }]} />
            </View>
            <Muted>{hint.toStart} m back to where this loop started</Muted>
          </View>
        ) : (
          <View style={st.loopCard}>
            <Text style={st.loopTitle}>{simulated ? 'Watch the demo walk' : 'Your path is yours'}</Text>
            <Muted style={{ fontSize: 14, color: C.textSoft }}>
              {simulated
                ? 'A pretend walk at 8× speed. Its path turns your colour; when it comes back to where it started, everything inside does too.'
                : `Hexagons you pass through turn your colour. Come back to a point you’ve passed (after ${GAME.minLoopLenM} m+) to take everything inside too.`}
            </Muted>
          </View>
        )}
        <View style={st.controls}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={phase === 'paused' ? 'Resume' : 'Pause'}
            onPress={togglePause}
            disabled={phase !== 'riding' && phase !== 'paused'}
            style={({ pressed }) => [st.pause, pressed && { opacity: 0.85 }]}
          >
            {phase === 'paused' ? (
              <Svg width={18} height={18} viewBox="0 0 24 24"><Path d="M7 4v16l13-8z" fill={C.accentInk} /></Svg>
            ) : (
              <Svg width={18} height={18} viewBox="0 0 24 24"><Path d="M6 4h4v16H6zM14 4h4v16h-4z" fill={C.accentInk} /></Svg>
            )}
            <Text style={st.pauseText}>{phase === 'paused' ? 'Resume' : 'Pause'}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={SPORT_VERB[sport].finish}
            onPress={confirmFinish}
            disabled={phase === 'starting' || phase === 'finishing'}
            style={({ pressed }) => [st.finish, pressed && { opacity: 0.85 }]}
          >
            <Text style={st.finishText}>{phase === 'finishing' ? 'Saving…' : 'Finish'}</Text>
          </Pressable>
        </View>
      </SafeAreaView>

      {celebrate != null ? (
        <View style={st.celebrate}>
          <View style={st.celebrateCard}>
            <HexScene variant="capture" width={260} />
            <Display style={{ fontSize: 40, color: C.accent }}>+{celebrate} hexes</Display>
            <Display style={{ fontSize: 22, textAlign: 'center' }}>Your first territory!</Display>
            <Body style={{ color: C.textSoft, textAlign: 'center' }}>
              It’s yours until midnight UTC — or until someone loops around it. Keep going to grow it.
            </Body>
            <Button label="Keep going" onPress={() => setCelebrate(null)} style={{ alignSelf: 'stretch' }} />
          </View>
        </View>
      ) : null}
    </View>
  );
}

function BigStat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <Text style={st.bigValue} numberOfLines={1}>
        {value}
      </Text>
      <Muted style={{ fontSize: 14 }}>{label}</Muted>
    </View>
  );
}

/** Minutes per km from km/h, e.g. "9:45". */
function paceText(kmh: number) {
  if (!(kmh > 0.5)) return '—';
  const m = 60 / kmh;
  const mm = Math.floor(m);
  const ss = Math.round((m - mm) * 60);
  return `${mm}:${String(ss === 60 ? 0 : ss).padStart(2, '0')}`;
}

const st = StyleSheet.create({
  top: { position: 'absolute', top: 0, left: 0, right: 0, backgroundColor: C.bg, paddingHorizontal: 16, paddingBottom: 14 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 8, maxWidth: 560, width: '100%', alignSelf: 'center' },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' },
  statusPill: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 36, paddingHorizontal: 14, borderRadius: 18, backgroundColor: C.panel, borderWidth: 1, borderColor: C.border, maxWidth: '75%' },
  dot: { width: 8, height: 8, borderRadius: 4 },
  status: { ...F.bodySemi, fontSize: 14, color: C.text },
  round: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.panel, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center' },
  time: { ...F.bodyBold, fontSize: 60, letterSpacing: -1.5, color: C.text, textAlign: 'center', fontVariant: ['tabular-nums'], marginTop: 10 },
  bigStats: { flexDirection: 'row', marginTop: 14, maxWidth: 560, width: '100%', alignSelf: 'center' },
  bigValue: { ...F.bodyBold, fontSize: 28, color: C.text, fontVariant: ['tabular-nums'] },
  notes: { position: 'absolute', left: 16, right: 16, top: '42%', gap: 8, maxWidth: 560, alignSelf: 'center' },
  warn: { flexDirection: 'row', gap: 10, padding: 12, borderRadius: 16, backgroundColor: '#2A1A12', borderWidth: 1, borderColor: '#6B3A1E' },
  warnBtn: { backgroundColor: '#FF8A4C', paddingVertical: 8, paddingHorizontal: 12, borderRadius: 12, minHeight: 44, justifyContent: 'center' },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 16, paddingBottom: 12, gap: 12, maxWidth: 560, width: '100%', alignSelf: 'center' },
  loopCard: { padding: 16, borderRadius: 20, backgroundColor: C.overlay, borderWidth: 1, borderColor: C.border, gap: 10 },
  loopTitle: { ...F.bodyBold, fontSize: 17, color: C.text },
  track: { height: 8, borderRadius: 4, backgroundColor: '#2A2D32', overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: C.accent, borderRadius: 4 },
  controls: { flexDirection: 'row', gap: 12, paddingBottom: 8 },
  pause: { flex: 1, height: 60, borderRadius: 30, backgroundColor: C.accent, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  pauseText: { ...F.bodyBold, fontSize: 18, color: C.accentInk },
  finish: { width: 110, height: 60, borderRadius: 30, backgroundColor: C.panel, borderWidth: 1.5, borderColor: C.borderStrong, alignItems: 'center', justifyContent: 'center' },
  finishText: { ...F.bodyBold, fontSize: 17, color: C.text },
  celebrate: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(14,17,22,0.88)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  celebrateCard: { width: '100%', maxWidth: 400, alignItems: 'center', gap: 12, padding: 20, borderRadius: 24, backgroundColor: C.panel, borderWidth: 1, borderColor: C.toastBorder },
});

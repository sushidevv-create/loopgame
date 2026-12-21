import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, BackHandler, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GameMap, type GameMapHandle } from '../components/GameMap';
import { AlertIcon, LocateIcon, PauseIcon, PlayIcon } from '../components/Icons';
import { Body, Button, Display, Muted, Toast } from '../components/ui';
import { successFeedback, tapFeedback, useReduceMotion } from '../lib/feedback';
import { rememberStandingBefore } from '../lib/rankUp';
import { startStepCounter, type StepCounter } from '../lib/steps';
import { useHexes } from '../hooks/useHexes';
import { useScreenAwake } from '../hooks/useScreenAwake';
import { describeEvent, finishRide, sendPoints, startRide, type UploadPoint } from '../lib/api';
import { useAuth, useUserId } from '../lib/auth';
import { DEMO, DEMO_FALLBACK } from '../lib/demo/flag';
import { simulateRide } from '../lib/demo/sim';
import { isSport, SPORT_MAX_KMH, SPORT_VERB, useSport } from '../lib/sport';
import { confirm } from '../lib/dialog';
import { FIRST_CAPTURE_KEY } from '../lib/flags';
import { distM, formatDuration, km, ringAreaKm2 } from '../lib/geo';
import { requestPermission, watchPosition, type Fix, type RecordingMode } from '../lib/location';
import { saveTrail } from '../lib/trails';
import { preloadPreview, previewCells, type PreviewHex } from '../lib/preview';
import { Glass } from '../components/Glass';
import { C, F, GAME, PRESSED, routeColor, TYPE } from '../lib/theme';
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
  const color = useAuth().profile?.color ?? C.accent;
  const reduceMotion = useReduceMotion();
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
  // Distance measured on this phone, until the server's (which leaves out vehicle stretches) arrives.
  const [localDistance, setLocalDistance] = useState(0);
  const [serverDistance, setServerDistance] = useState<number | null>(null);
  const distance = serverDistance ?? localDistance;
  const [vehicleUntil, setVehicleUntil] = useState<number | null>(null);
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
  const hexesRef = useRef(0);
  const stepsRef = useRef<StepCounter | null>(null);
  const [countingSteps, setCountingSteps] = useState(false);
  const [bottomH, setBottomH] = useState(0);
  const [topH, setTopH] = useState(140);
  const [bump] = useState(() => new Animated.Value(1));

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

  const showToast = useCallback((t: Omit<ToastMsg, 'id'>, ms = 6000) => {
    const id = Date.now();
    setToast({ ...t, id });
    setTimeout(() => setToast((cur) => (cur?.id === id ? null : cur)), ms);
  }, []);

  // The hex count grows a touch when it goes up (about 1.07), then springs back.
  const bumpCount = useCallback(() => {
    if (reduceMotion) return;
    // A spring kick, not a timed tween: it stays smooth if hexes arrive again mid-bump.
    Animated.spring(bump, { toValue: 1, velocity: 3, stiffness: 632, damping: 30, mass: 1, useNativeDriver: Platform.OS !== 'web' }).start();
  }, [bump, reduceMotion]);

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
        rememberStandingBefore(rideId, sport, me);
        // iPhone: count steps, so a slow bus or car can't take hexes. Asks for Motion access once.
        if (!simulated) {
          stepsRef.current = await startStepCounter();
          setCountingSteps(!!stepsRef.current);
        }
        runningSince.current = Date.now();
        setPhase('riding');
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
        setPhase('error');
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

    // Distance only grows once you've really moved (not GPS jitter while standing still), at a
    // believable speed. The point it's measured from only moves when a step counts.
    const prev = lastGood.current;
    const d = prev ? distM(prev.p, p) : 0;
    const dt = prev ? (f.t - prev.t) / 1000 : 0;
    if (!prev || d >= Math.max(5, (f.acc ?? 0) / 2)) {
      if (prev && dt > 0 && d / dt <= maxSpeedMps) setLocalDistance((x) => x + d);
      lastGood.current = { p, t: f.t };
    }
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
    // The step count goes on the newest point, if that point is fresh (the count is "now").
    const newest = batch[batch.length - 1];
    if (stepsRef.current && newest && newest.steps == null && Date.now() - newest.t < 15_000) {
      const n = await stepsRef.current.read();
      if (n != null) newest.steps = n;
    }
    try {
      const res = await sendPoints(rideId, batch);
      buffer.current.splice(0, batch.length);
      setOffline(false);
      // Only a real rise in the confirmed total counts: repeated or stale answers don't.
      const gained = res.hexesCaptured - hexesRef.current;
      if (gained > 0) hexesRef.current = res.hexesCaptured;
      setHexes(hexesRef.current);
      setServerDistance(res.distanceM);
      setVehicleUntil(res.vehicleUntil ?? null);
      setOpenDistance(res.openDistanceM);
      setTrailStart(res.trailStart ? { latitude: res.trailStart.lat, longitude: res.trailStart.lng } : null);
      let first = false;
      if (gained > 0) {
        bumpCount();
        tapFeedback();
        if ((await AsyncStorage.getItem(FIRST_CAPTURE_KEY)) !== '1') {
          AsyncStorage.setItem(FIRST_CAPTURE_KEY, '1');
          first = true;
          showToast({ title: gained === 1 ? 'You took your first hex!' : `You took your first ${gained} hexes!`, detail: 'Yours until midnight UTC, unless someone loops around it.', kind: 'good' }, 2400);
        }
      }
      for (const e of res.events) {
        const d = describeEvent(e);
        if (e.type === 'captured' && e.hexes > 0) {
          successFeedback();
          if (previewRef.current.length) {
            setFlash(previewRef.current);
            setTimeout(() => setFlash(null), 1600);
          }
          setPreview([]);
          openRingRef.current = null;
        }
        // The first-territory notice already covers this answer.
        if (!first) showToast({ ...d, kind: e.type === 'captured' ? 'good' : 'warn' }, e.type === 'captured' ? 4000 : 6000);
      }
      if (res.warning) showToast({ title: 'GPS problem', detail: res.warning, kind: 'warn' });
      return true;
    } catch {
      setOffline(true);
      return false;
    } finally {
      sending.current = false;
    }
  }, [rideId, showToast, bumpCount]);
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

  const status =
    phase === 'starting' ? 'Starting…' : phase === 'paused' ? 'Paused' : phase === 'finishing' ? 'Saving…' : simulated ? 'Demo walk' : 'Recording';
  // Setup warnings (screen may lock, location limited) sit above the loop card for the whole walk.
  const setup = awake.ok === false ? 'awake' : Platform.OS === 'ios' && mode === 'foreground' && !simulated ? 'background' : null;
  // Vehicle speed and signal problems take the loop card's place: unconfirmed hexes must not look safe.
  const inVehicle = vehicleUntil != null && phase === 'riding';
  const warning = inVehicle ? 'vehicle' : offline ? 'offline' : weakGps ? 'gps' : null;
  const ink = routeColor(color);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <GameMap
        ref={map}
        hexes={visible}
        me={me}
        color={color}
        initialRegion={WORLD}
        onRegionChange={setRegion}
        onUserPan={() => setFollow(false)}
        user={pos}
        trail={trail}
        closeLine={hint && pos && trailStart ? [pos, trailStart] : null}
        trailStart={openDistance > 0 ? trailStart : null}
        preview={hint && !hint.tooBig ? preview : []}
        flash={flash}
        bottomInset={bottomH ? bottomH + 8 : 220}
      />

      {/* Top: status and time, then hexes taken, distance and pace, on solid ground. */}
      <Glass style={st.top}>
      <SafeAreaView edges={['top']} style={st.topInner} onLayout={(e) => setTopH(Math.round(e.nativeEvent.layout.height))}>
        <View style={st.topRow}>
          <View style={st.status} accessible accessibilityLabel={`${status}, ${formatDuration(elapsed)}`}>
            <View style={[st.dot, { backgroundColor: phase === 'riding' ? ink : C.muted }]} />
            <Text style={st.statusText} numberOfLines={1}>
              {status}
            </Text>
          </View>
          <Text style={st.time}>{formatDuration(elapsed)}</Text>
        </View>
        <View style={st.metrics}>
          <View style={st.metric} accessible accessibilityLabel={`${hexes} hexes taken`} accessibilityLiveRegion="polite">
            <Animated.Text style={[TYPE.metric, { color: ink, transform: [{ scale: bump }] }]} numberOfLines={1}>
              +{hexes}
            </Animated.Text>
            <Text style={st.metricLabel}>Hexes taken</Text>
          </View>
          <Metric label="Distance (km)" value={km(distance)} />
          <Metric
            label={sport === 'foot' ? 'Avg pace (/km)' : 'Avg km/h'}
            value={sport === 'foot' ? paceText(elapsed, distance) : distance >= 50 && elapsed > 0 ? (distance / 1000 / (elapsed / 3_600_000)).toFixed(1) : '—'}
          />
        </View>
      </SafeAreaView>
      </Glass>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Centre on me"
        onPress={() => {
          setFollow(true);
          if (pos) map.current?.centerOn(pos);
        }}
        style={[st.round, { top: topH + 12 }, follow && { opacity: 0.6 }]}
      >
        <LocateIcon color={C.text} />
      </Pressable>

      <View style={st.bottom} pointerEvents="box-none" onLayout={(e) => setBottomH(Math.round(e.nativeEvent.layout.height))}>
        {toast ? (
          <View style={{ paddingHorizontal: 16 }} accessibilityLiveRegion="polite">
            <Toast title={toast.title} detail={toast.detail} kind={toast.kind} />
          </View>
        ) : null}
        <Glass style={st.sheet}>
        <SafeAreaView edges={['bottom']}>
          <View style={st.sheetInner}>
            {setup === 'awake' ? (
              <Warning text="Your screen may turn off, which pauses recording. Or set Auto-Lock to Never." action="Keep screen on" onPress={awake.retry} />
            ) : setup === 'background' ? (
              <Warning text="Locking your phone pauses recording. Set LOOP’s location to Always to keep going." action="Open Settings" onPress={() => Linking.openSettings()} />
            ) : null}
            {warning === 'vehicle' ? (
              <Warning
                text={`You seem to be on a bus, in a car or on a train. Hexes don’t count there. ${countingSteps ? 'They count again once you’re walking.' : 'They count again 3 minutes after you’re back on foot.'}`}
              />
            ) : warning === 'offline' ? (
              <Warning text="You’re offline. Keep walking: your path is saved and sent when you’re back online. New hexes aren’t confirmed yet." />
            ) : warning === 'gps' ? (
              <Warning text="Weak GPS signal. Points this fuzzy don’t count. Head into the open if you can." />
            ) : hint ? (
              <View style={st.card}>
                <Text style={st.cardTitle}>{hint.tooBig ? 'Loop too big' : `${hint.toStart} m from your start`}</Text>
                <Text style={st.cardText}>
                  {hint.tooBig
                    ? `Loops can cover up to ${GAME.maxAreaKm2} km². Head back sooner.`
                    : loopGain(preview.length || hint.hexesInside)}
                </Text>
              </View>
            ) : (
              <View style={st.card}>
                <Text style={st.cardTitle}>{simulated ? 'Watch the demo walk' : 'Keep walking to build a loop.'}</Text>
                <Text style={st.cardText}>
                  {simulated
                    ? 'A pretend walk at 8× speed. When it comes back to where it started, everything inside turns your colour.'
                    : `Every hexagon you pass is yours. After ${GAME.minLoopLenM} m, come back to your start to take what’s inside.`}
                </Text>
              </View>
            )}
            {mode === 'background' && !warning && !setup ? <Muted style={{ fontSize: 13 }}>Recording carries on with your phone locked.</Muted> : null}
            <View style={st.controls}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={phase === 'paused' ? 'Resume' : 'Pause'}
                onPress={togglePause}
                disabled={phase !== 'riding' && phase !== 'paused'}
                style={({ pressed }) => [st.pause, pressed && PRESSED]}
              >
                {phase === 'paused' ? <PlayIcon color={C.accentInk} /> : <PauseIcon color={C.accentInk} />}
                <Text style={st.pauseText}>{phase === 'paused' ? 'Resume' : 'Pause'}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={SPORT_VERB[sport].finish}
                onPress={confirmFinish}
                disabled={phase === 'starting' || phase === 'finishing'}
                style={({ pressed }) => [st.finish, pressed && PRESSED]}
              >
                <Text style={st.finishText}>{phase === 'finishing' ? 'Saving…' : 'Finish'}</Text>
              </Pressable>
            </View>
          </View>
        </SafeAreaView>
        </Glass>
      </View>
    </View>
  );
}

function Warning({ text, action, onPress }: { text: string; action?: string; onPress?: () => void }) {
  return (
    <View style={st.warn} accessibilityRole="alert">
      <AlertIcon size={18} color={C.warn} />
      <View style={{ flex: 1, gap: 8 }}>
        <Body style={{ fontSize: 15, lineHeight: 20 }}>{text}</Body>
        {action && onPress ? (
          <Pressable accessibilityRole="button" onPress={onPress} style={st.warnBtn}>
            <Text style={{ ...F.bodyBold, color: C.warnInk, fontSize: 15 }}>{action}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <View style={st.metric}>
      <Text style={[TYPE.metric, { color: C.text }]} numberOfLines={1}>
        {value}
      </Text>
      <Text style={st.metricLabel}>{label}</Text>
    </View>
  );
}

/** What closing the loop now would add. */
function loopGain(n: number) {
  if (n <= 0) return 'Everything inside is already yours. Close it to keep going.';
  return `Close the loop for about ${n} more hex${n === 1 ? '' : 'es'}.`;
}

/** Minutes per km from km/h, e.g. "9:45". */
/** Average pace over the walk so far (moving time ÷ distance), e.g. "12:20". "—" for the first 50 m. */
function paceText(ms: number, metres: number) {
  if (metres < 50 || ms <= 0) return '—';
  const secPerKm = Math.round(ms / 1000 / (metres / 1000));
  if (secPerKm >= 100 * 60) return '—';
  return `${Math.floor(secPerKm / 60)}:${String(secPerKm % 60).padStart(2, '0')}`;
}

const st = StyleSheet.create({
  top: { position: 'absolute', top: 0, left: 0, right: 0, borderWidth: 0, borderBottomWidth: StyleSheet.hairlineWidth },
  topInner: { paddingHorizontal: 16, paddingBottom: 12 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 8, minHeight: 44, maxWidth: 560, width: '100%', alignSelf: 'center' },
  status: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  statusText: { ...F.bodySemi, fontSize: 17, color: C.text },
  time: { ...TYPE.metric, color: C.text },
  metrics: { flexDirection: 'row', marginTop: 8, maxWidth: 560, width: '100%', alignSelf: 'center' },
  metric: { flex: 1, alignItems: 'center' },
  metricLabel: { ...TYPE.label, color: C.muted },
  round: { position: 'absolute', right: 16, width: 44, height: 44, borderRadius: 22, backgroundColor: C.mapButton, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center' },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, gap: 10 },
  sheet: { borderTopLeftRadius: 28, borderTopRightRadius: 28, borderBottomWidth: 0, borderCurve: 'continuous' },
  sheetInner: { padding: 16, paddingTop: 18, gap: 14, maxWidth: 560, width: '100%', alignSelf: 'center' },
  card: { gap: 4 },
  cardTitle: { ...TYPE.section, color: C.text },
  cardText: { ...TYPE.support, color: C.textSoft },
  warn: { flexDirection: 'row', gap: 10, padding: 12, borderRadius: 16, backgroundColor: C.warnBg, borderWidth: 1, borderColor: C.warnBorder },
  warnBtn: { alignSelf: 'flex-start', backgroundColor: C.warn, paddingHorizontal: 14, borderRadius: 12, minHeight: 44, justifyContent: 'center' },
  controls: { flexDirection: 'row', gap: 12, paddingBottom: 4 },
  pause: { flex: 1, height: 56, borderRadius: 28, backgroundColor: C.accent, borderWidth: 1, borderColor: C.accentEdge, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  pauseText: { ...F.bodyBold, fontSize: 17, color: C.accentInk },
  finish: { width: 128, height: 56, borderRadius: 28, backgroundColor: C.panel, borderWidth: 1.5, borderColor: C.borderStrong, alignItems: 'center', justifyContent: 'center' },
  finishText: { ...F.bodyBold, fontSize: 17, color: C.text },
});

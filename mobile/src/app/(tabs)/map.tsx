import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GameMap, type GameMapHandle } from '../../components/GameMap';
import { ClockIcon, LocateIcon } from '../../components/Icons';
import { useTabBarSpace } from '../../components/TabBar';
import { SportSwitch } from '../../components/SportSwitch';
import { Body, Button, Card, Dot, Muted } from '../../components/ui';
import { useRoundCountdown } from '../../hooks/useCountdown';
import { useHexes } from '../../hooks/useHexes';
import { getMyToday, getTodayLeaderboard, type LeaderRow, type MyToday } from '../../lib/api';
import { useUserId, useAuth } from '../../lib/auth';
import { DEMO, DEMO_FALLBACK, onDemoChange } from '../../lib/demo/flag';
import { useSport } from '../../lib/sport';
import { notify } from '../../lib/dialog';
import { FIRST_CAPTURE_KEY, INSTALL_HIDDEN_KEY, LOCATION_OK_KEY } from '../../lib/flags';
import { InstallCard } from '../../components/InstallCard';
import { currentPosition, permissionState, requestPermission } from '../../lib/location';
import { C, F, GAME } from '../../lib/theme';
import { regionAround, WORLD, type LatLng, type MapRegion } from '../../lib/types';


export default function MapScreen() {
  const me = useUserId();
  const { sport } = useSport();
  const map = useRef<GameMapHandle>(null);
  const myColor = useAuth().profile?.color ?? C.accent;
  const [region, setRegion] = useState<MapRegion | null>(null);
  const [here, setHere] = useState<LatLng | null>(null);
  const [location, setLocation] = useState<'unknown' | 'ok' | 'ask' | 'blocked'>('unknown');
  const [mine, setMine] = useState<MyToday | null>(null);
  const [rivals, setRivals] = useState<LeaderRow[]>([]);
  const [firstGoal, setFirstGoal] = useState(false);
  const [showInstall, setShowInstall] = useState(false);
  const countdown = useRoundCountdown();
  const { visible, refresh } = useHexes(region, sport);

  const locate = useCallback(async (zoomIn: boolean) => {
    const fix = await currentPosition();
    if (!fix) return false;
    const p = { latitude: fix.lat, longitude: fix.lng };
    setHere(p);
    setLocation('ok');
    AsyncStorage.setItem(LOCATION_OK_KEY, '1');
    map.current?.centerOn(p, zoomIn);
    return true;
  }, []);

  // The home-screen tip shows until the rider hides it (it stays in Profile).
  useEffect(() => {
    AsyncStorage.getItem(INSTALL_HIDDEN_KEY).then((v) => setShowInstall(v !== '1'));
  }, []);
  const hideInstall = useCallback(() => {
    setShowInstall(false);
    AsyncStorage.setItem(INSTALL_HIDDEN_KEY, '1');
  }, []);

  // Centre on the rider if location is already allowed; otherwise offer a button (no surprise prompt).
  useEffect(() => {
    (async () => {
      const state = await permissionState();
      const allowedBefore = (await AsyncStorage.getItem(LOCATION_OK_KEY)) === '1';
      if (state === 'denied') return setLocation('blocked');
      if (state === 'granted' || allowedBefore) {
        if (!(await locate(true))) setLocation('ask');
      } else setLocation('ask');
    })();
  }, [locate]);

  async function allowLocation() {
    const result = await requestPermission();
    if (result === 'denied') return setLocation('blocked');
    if (!(await locate(true))) notify('No GPS fix yet', 'Try again outdoors in a moment.');
  }

  const loadStanding = useCallback(async () => {
    try {
      const m = await getMyToday(sport);
      setMine(m);
      const done = (await AsyncStorage.getItem(FIRST_CAPTURE_KEY)) === '1';
      if (m.hexes > 0 && !done) AsyncStorage.setItem(FIRST_CAPTURE_KEY, '1');
      setFirstGoal(m.hexes === 0 && !done);
      if (here) setRivals((await getTodayLeaderboard({ lat: here.latitude, lng: here.longitude }, sport)).filter((r) => r.user_id !== me).slice(0, 3));
      else setRivals([]);
    } catch {
      // offline
    }
  }, [here, me, sport]);

  // Demo mode: refresh the standing when you or a computer rival captures ground.
  useEffect(() => (DEMO ? onDemoChange(loadStanding) : undefined), [loadStanding]);

  useFocusEffect(
    useCallback(() => {
      loadStanding();
      refresh();
      const id = setInterval(loadStanding, 30_000);
      return () => clearInterval(id);
    }, [loadStanding, refresh]),
  );



  const barSpace = useTabBarSpace();
  // Height of the bottom cards, so the map's ⓘ credits button sits just above them.
  const [bottomH, setBottomH] = useState(0);

  const tip =
    location === 'blocked'
      ? Platform.OS === 'web'
        ? 'Location is blocked for this site — allow it in your browser settings to play.'
        : 'Location is off for LOOP — turn it on in Settings to play.'
      : `Every hexagon you ${sport === 'bike' ? 'ride' : 'walk'} through is yours. Close a loop to take everything inside.`;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <GameMap ref={map} hexes={visible} me={me} color={myColor} initialRegion={here ? regionAround(here) : DEMO ? regionAround(DEMO_FALLBACK) : WORLD} onRegionChange={setRegion} user={here} bottomInset={(bottomH || barSpace + 80) + 8} />

      <SafeAreaView edges={['top']} style={st.top} pointerEvents="box-none">
        <View style={st.row} pointerEvents="box-none">
          <View style={st.countdown}>
            <ClockIcon color={C.textSoft} />
            <Text style={st.countdownText}>Round ends in {countdown}</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Centre on me" onPress={() => locate(true)} style={st.round}>
            <LocateIcon color={C.text} />
          </Pressable>
        </View>
        <SportSwitch />
        {location === 'ask' ? (
          <Card style={{ gap: 10, backgroundColor: C.panel }}>
            <Body style={{ ...F.bodySemi }}>See the map around you</Body>
            <Muted style={{ fontSize: 14, color: C.textSoft }}>LOOP needs your location to show nearby territory and record walks.</Muted>
            <Button label="Allow location" onPress={allowLocation} style={{ height: 48 }} />
          </Card>
        ) : null}
      </SafeAreaView>

      <View style={[st.bottom, { paddingBottom: barSpace + 4 }]} pointerEvents="box-none" onLayout={(e) => setBottomH(e.nativeEvent.layout.height)}>
        {firstGoal ? (
          <View style={st.goal}>
            <Text style={{ ...F.bodyBold, fontSize: 18, color: C.text }}>Take your first hexagons</Text>
            <Muted style={{ color: C.toastDetail, fontSize: 14 }}>
              Every hexagon you pass through turns your colour. Come back to where you started (after {GAME.minLoopLenM} m) and everything inside is yours too.
            </Muted>
          </View>
        ) : null}
        {showInstall && !firstGoal ? <InstallCard onDismiss={hideInstall} /> : null}
        <View style={st.panel}>
          <View style={st.row}>
            <View>
              <Muted style={{ fontSize: 14 }}>Your rank today</Muted>
              <Text style={st.big}>
                {mine?.rank ? `#${mine.rank}` : '—'} <Text style={st.unit}>of {mine?.riders ?? 0} players</Text>
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Muted style={{ fontSize: 14 }}>You hold</Muted>
              <Text style={st.big}>
                {mine?.hexes ?? 0} <Text style={st.unit}>hexes</Text>
              </Text>
            </View>
          </View>
          {rivals.length ? (
            <View style={st.legend}>
              <View style={st.legendItem}>
                <Dot color={myColor} size={10} />
                <Text style={st.legendText}>You</Text>
              </View>
              {rivals.map((r) => (
                <View key={r.user_id} style={st.legendItem}>
                  <Dot color={r.color} size={10} />
                  <Text style={st.legendText} numberOfLines={1}>
                    {r.username} {r.hexes}
                  </Text>
                </View>
              ))}
            </View>
          ) : (
            <Muted style={{ color: C.textSoft, fontSize: 14 }}>{tip}</Muted>
          )}
        </View>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  top: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: 16, paddingTop: 8, gap: 10, maxWidth: 560, alignSelf: 'center', width: '100%' },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: 16, gap: 10, maxWidth: 560, alignSelf: 'center', width: '100%' },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  unit: { fontSize: 15, ...F.bodyMedium, color: C.muted, letterSpacing: 0 },
  big: { ...F.bodyBold, fontSize: 32, letterSpacing: -0.6, color: C.text, fontVariant: ['tabular-nums'] },
  countdown: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, paddingHorizontal: 16, borderRadius: 22, backgroundColor: C.overlay, borderWidth: 1, borderColor: C.border },
  countdownText: { ...F.bodySemi, fontSize: 15, color: C.text, fontVariant: ['tabular-nums'] },
  panel: { padding: 18, borderRadius: 24, backgroundColor: C.panel, borderWidth: 1, borderColor: C.border, gap: 12 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: 160 },
  legendText: { ...F.body, fontSize: 14, color: C.textSoft },
  round: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: C.overlay,
    borderWidth: 1,
    borderColor: C.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  goal: { padding: 16, borderRadius: 20, backgroundColor: C.toastBg, borderWidth: 1, borderColor: C.toastBorder, gap: 4 },
});

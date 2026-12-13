import AsyncStorage from '@react-native-async-storage/async-storage';
import * as DocumentPicker from 'expo-document-picker';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GameMap, type GameMapHandle } from '../../components/GameMap';
import { BikeIcon, ClockIcon, FootIcon, LocateIcon, UploadIcon } from '../../components/Icons';
import { SportSwitch } from '../../components/SportSwitch';
import { Body, Button, Card, Display, Dot, Muted, Pill } from '../../components/ui';
import { useRoundCountdown } from '../../hooks/useCountdown';
import { useHexes } from '../../hooks/useHexes';
import { describeEvent, getMyToday, getTodayLeaderboard, importRide, type LeaderRow, type MyToday } from '../../lib/api';
import { useUserId } from '../../lib/auth';
import { DEMO, DEMO_FALLBACK } from '../../lib/demo/flag';
import { SPORT_LABEL, SPORT_VERB, useSport } from '../../lib/sport';
import { notify } from '../../lib/dialog';
import { FIRST_CAPTURE_KEY, LOCATION_OK_KEY } from '../../lib/flags';
import { readPickedBase64, readPickedText } from '../../lib/files';
import { km } from '../../lib/geo';
import { currentPosition, permissionState, requestPermission } from '../../lib/location';
import { C, F, GAME } from '../../lib/theme';
import { regionAround, WORLD, type LatLng, type MapRegion } from '../../lib/types';


export default function MapScreen() {
  const me = useUserId();
  const { sport, setSport } = useSport();
  const map = useRef<GameMapHandle>(null);
  const [region, setRegion] = useState<MapRegion | null>(null);
  const [here, setHere] = useState<LatLng | null>(null);
  const [location, setLocation] = useState<'unknown' | 'ok' | 'ask' | 'blocked'>('unknown');
  const [mine, setMine] = useState<MyToday | null>(null);
  const [rivals, setRivals] = useState<LeaderRow[]>([]);
  const [importing, setImporting] = useState(false);
  const [firstGoal, setFirstGoal] = useState(false);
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

  useFocusEffect(
    useCallback(() => {
      loadStanding();
      refresh();
      const id = setInterval(loadStanding, 30_000);
      return () => clearInterval(id);
    }, [loadStanding, refresh]),
  );

  /** Demo loop: a pretend ride starting where you are, or where the map is. */
  function startDemoLoop() {
    const zoomed = region && region.latitudeDelta < 0.5;
    const p = here ?? (zoomed ? { latitude: region.latitude, longitude: region.longitude } : DEMO_FALLBACK);
    router.push({ pathname: '/ride', params: { sport, sim: '1', lat: String(p.latitude), lng: String(p.longitude) } });
  }

  async function pickAndImport() {
    const picked = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
    if (picked.canceled || !picked.assets?.[0]) return;
    const asset = picked.assets[0];
    const name = asset.name ?? 'ride';
    if (!/\.(gpx|tcx|fit|zip|gz)$/i.test(name)) {
      notify('Ride files only', IMPORT_HELP);
      return;
    }
    if ((asset.size ?? 0) > 9_000_000) {
      notify('File too large', 'Ride files up to 9 MB can be imported.');
      return;
    }
    setImporting(true);
    try {
      const text = /\.(gpx|tcx)$/i.test(name);
      const res = await importRide(text ? { name, text: await readPickedText(asset) } : { name, base64: await readPickedBase64(asset) }, sport);
      // The file says what it was (ride, run, walk); show the map it went to.
      if (res.sport !== sport) setSport(res.sport);
      const lines = res.events.map((e) => {
        const d = describeEvent(e);
        return `${d.title} — ${d.detail}`;
      });
      notify(
        res.hexesCaptured ? `+${res.hexesCaptured} hexes` : 'Ride imported',
        [`${SPORT_LABEL[res.sport]} map · ${km(res.distanceM)} km · ${res.loopsClosed} loop${res.loopsClosed === 1 ? '' : 's'} closed`, ...lines].join('\n'),
      );
      refresh();
      loadStanding();
    } catch (e) {
      notify('Couldn’t import', e instanceof Error ? e.message : String(e));
    } finally {
      setImporting(false);
    }
  }

  const sportIcon = sport === 'bike' ? <BikeIcon color={C.accentInk} /> : <FootIcon color={C.accentInk} />;

  const tip =
    location === 'blocked'
      ? Platform.OS === 'web'
        ? 'Location is blocked for this site — allow it in your browser settings to ride.'
        : 'Location is off for LOOP — turn it on in Settings to ride.'
      : DEMO
        ? `Tap Demo loop to watch a pretend ${sport === 'bike' ? 'ride' : 'run'} capture ground`
        : `${sport === 'bike' ? 'Ride' : 'Run or walk'} a closed loop to capture everything inside it`;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <GameMap ref={map} hexes={visible} me={me} initialRegion={here ? regionAround(here) : DEMO ? regionAround(DEMO_FALLBACK) : WORLD} onRegionChange={setRegion} user={here} bottomInset={225} />

      <SafeAreaView edges={['top']} style={st.top} pointerEvents="box-none">
        <View style={st.row}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Display style={{ fontSize: 24, letterSpacing: -0.5 }}>
              LOOP<Text style={{ color: C.accent }}>.</Text>
            </Display>
            {DEMO ? (
              <View style={st.demoTag}>
                <Text style={st.demoTagText}>DEMO</Text>
              </View>
            ) : null}
          </View>
          <Pill>
            <ClockIcon color={C.textSoft} />
            <Body style={{ fontSize: 13, color: C.textSoft }}>Round ends in {countdown}</Body>
          </Pill>
        </View>

        <SportSwitch />

        <Card style={st.row}>
          <View>
            <Muted>Today · {SPORT_LABEL[sport]} · global</Muted>
            <Display style={{ fontSize: 26 }}>
              {mine?.rank ? `#${mine.rank}` : '—'} <Text style={st.unit}>of {mine?.riders ?? 0} riders</Text>
            </Display>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Muted>You hold</Muted>
            <Display style={{ fontSize: 26, color: C.accent }}>
              {mine?.hexes ?? 0} <Text style={[st.unit, { color: C.accent }]}>hexes</Text>
            </Display>
          </View>
        </Card>

        {rivals.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            <Pill style={st.chip}>
              <Dot color={C.accent} />
              <Body style={{ fontSize: 12 }}>You</Body>
            </Pill>
            {rivals.map((r) => (
              <Pill key={r.user_id} style={st.chip}>
                <Dot color={r.color} />
                <Body style={{ fontSize: 12 }}>
                  {r.username} · {r.hexes}
                </Body>
              </Pill>
            ))}
          </View>
        ) : null}

        {location === 'ask' ? (
          <Card style={{ gap: 10 }}>
            <Body style={{ fontFamily: F.bodySemi }}>See the map around you</Body>
            <Muted style={{ fontSize: 13, color: C.textSoft }}>
              LOOP needs your location to show nearby territory and record rides.
            </Muted>
            <Button label="Allow location" onPress={allowLocation} style={{ height: 46 }} />
          </Card>
        ) : null}
      </SafeAreaView>

      <View style={st.bottom} pointerEvents="box-none">
        {firstGoal ? (
          <View style={st.goal}>
            <Text style={st.goalLabel}>FIRST GOAL</Text>
            <Body style={{ fontFamily: F.bodyBold, fontSize: 16 }}>Close your first loop</Body>
            <Muted style={{ color: '#C9D1B8', fontSize: 13 }}>
              {sport === 'bike' ? 'Ride' : 'Run or walk'} at least {GAME.minLoopLenM} m and come back to where you started. Everything inside becomes yours.
            </Muted>
          </View>
        ) : null}
        <View style={[st.row, { alignItems: 'flex-end' }]} pointerEvents="box-none">
          {!firstGoal ? (
            <Pill style={{ flexShrink: 1 }}>
              <Body style={{ fontSize: 12, color: C.textSoft }}>{tip}</Body>
            </Pill>
          ) : (
            <View />
          )}
          <Pressable accessibilityRole="button" accessibilityLabel="Centre on me" onPress={() => locate(true)} style={st.round}>
            <LocateIcon color={C.text} />
          </Pressable>
        </View>
        {DEMO ? (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button label="Demo loop" icon={sportIcon} onPress={startDemoLoop} style={{ flex: 1 }} />
            <Button label="For real" variant="secondary" onPress={() => router.push({ pathname: '/ride', params: { sport } })} style={{ flex: 1, backgroundColor: C.overlay }} />
          </View>
        ) : (
          <Button label={SPORT_VERB[sport].start} icon={sportIcon} onPress={() => router.push({ pathname: '/ride', params: { sport } })} />
        )}
        <Button
          label={importing ? 'Importing…' : 'Import from Strava / Garmin'}
          variant="secondary"
          icon={<UploadIcon color={C.text} />}
          onPress={pickAndImport}
          busy={importing}
          style={{ height: 48, backgroundColor: C.overlay }}
        />
        <Pressable accessibilityRole="button" onPress={() => notify('Import a ride', IMPORT_HELP)} style={st.help}>
          <Muted style={{ fontSize: 12, color: C.textSoft, textDecorationLine: 'underline' }}>How do I export from Strava or Garmin?</Muted>
        </Pressable>
      </View>
    </View>
  );
}

const IMPORT_HELP =
  (DEMO ? 'Demo: rides from any day count, as if you rode them just now.\n\n' : 'Import today’s ride as a file:\n\n') +
  '• Strava (website): open the ride → ⋯ → Export GPX (or Export Original)\n' +
  '• Garmin Connect: open the ride → ⚙ → Export to GPX, Export to TCX or Export Original (.zip)\n\n' +
  'Supported: .gpx, .tcx, .fit, .zip, .gz.' +
  (DEMO ? '' : ' Only today’s rides (UTC) count.');

const st = StyleSheet.create({
  top: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: 16, paddingTop: 8, gap: 10, maxWidth: 560, alignSelf: 'center', width: '100%' },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: 16, gap: 10, maxWidth: 560, alignSelf: 'center', width: '100%' },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  unit: { fontSize: 14, fontFamily: F.bodyMedium, color: C.muted },
  chip: { paddingVertical: 5, paddingHorizontal: 10, borderWidth: 0 },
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
  help: { alignSelf: 'center', minHeight: 32, justifyContent: 'center', paddingHorizontal: 8 },
  goal: { padding: 14, borderRadius: 16, backgroundColor: C.toastBg, borderWidth: 1, borderColor: C.toastBorder, gap: 4 },
  demoTag: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, backgroundColor: C.accent },
  demoTagText: { fontFamily: F.bodyBold, fontSize: 11, letterSpacing: 1.2, color: C.accentInk },
  goalLabel: { fontFamily: F.bodyBold, fontSize: 11, letterSpacing: 1.5, color: C.accent },
});

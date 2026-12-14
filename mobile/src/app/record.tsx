// Record: full-screen map, pick Bike or On foot, one big Start button.
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GameMap } from '../components/GameMap';
import type { GameMapHandle } from '../components/GameMap.types';
import { BikeIcon, CloseIcon, FootIcon } from '../components/Icons';
import { Muted } from '../components/ui';
import { useHexes } from '../hooks/useHexes';
import { useUserId } from '../lib/auth';
import { DEMO, DEMO_FALLBACK } from '../lib/demo/flag';
import { currentPosition } from '../lib/location';
import { SPORT_LABEL, SPORTS, useSport } from '../lib/sport';
import { C, F } from '../lib/theme';
import { regionAround, WORLD, type LatLng, type MapRegion } from '../lib/types';

export default function RecordScreen() {
  const me = useUserId();
  const { sport, setSport } = useSport();
  const map = useRef<GameMapHandle>(null);
  const [region, setRegion] = useState<MapRegion | null>(null);
  const [here, setHere] = useState<LatLng | null>(null);
  const { visible } = useHexes(region, sport);

  // Centre on the rider if the phone already shares location; the ride screen asks if it doesn't.
  useEffect(() => {
    let alive = true;
    currentPosition().then((fix) => {
      if (!alive || !fix) return;
      const p = { latitude: fix.lat, longitude: fix.lng };
      setHere(p);
      map.current?.centerOn(p, true);
    });
    return () => {
      alive = false;
    };
  }, []);

  const start = () => router.replace({ pathname: '/ride', params: { sport } });

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <GameMap
        ref={map}
        hexes={visible}
        me={me}
        initialRegion={here ? regionAround(here) : DEMO ? regionAround(DEMO_FALLBACK) : WORLD}
        onRegionChange={setRegion}
        user={here}
        bottomInset={250}
      />

      <SafeAreaView edges={['top']} style={st.top} pointerEvents="box-none">
        <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} style={st.close}>
          <CloseIcon size={20} color={C.text} />
        </Pressable>
      </SafeAreaView>

      <SafeAreaView edges={['bottom']} style={st.sheet}>
        {SPORTS.length > 1 ? <View style={st.pills} accessibilityRole="radiogroup">
          {SPORTS.map((s) => {
            const on = sport === s;
            const Icon = s === 'bike' ? BikeIcon : FootIcon;
            return (
              <Pressable
                key={s}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                accessibilityLabel={SPORT_LABEL[s]}
                onPress={() => setSport(s)}
                style={[st.pill, on && st.pillOn]}
              >
                <Icon size={20} color={on ? C.accentInk : C.text} />
                <Text style={[st.pillText, on && { color: C.accentInk }]}>{SPORT_LABEL[s]}</Text>
              </Pressable>
            );
          })}
        </View> : null}
        <Pressable accessibilityRole="button" accessibilityLabel={`Start ${SPORT_LABEL[sport]}`} onPress={start} style={st.go}>
          <Text style={st.goText}>Start</Text>
        </Pressable>
        <Muted style={{ textAlign: 'center' }}>
          {sport === 'bike' ? 'Bike map: hexagons about 130 m across' : 'Hexagons are about 50 m across: a street block or two'}
        </Muted>
      </SafeAreaView>
    </View>
  );
}

const st = StyleSheet.create({
  top: { position: 'absolute', top: 0, left: 0, right: 0, padding: 16 },
  close: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(14,17,22,0.85)', borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center' },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: C.bg,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 1,
    borderColor: C.border,
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 12,
    gap: 16,
    alignItems: 'center',
  },
  pills: { flexDirection: 'row', gap: 10, alignSelf: 'stretch' },
  pill: { flex: 1, minHeight: 48, borderRadius: 24, borderWidth: 1, borderColor: C.border, backgroundColor: C.panel, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  pillOn: { backgroundColor: C.action, borderColor: C.action },
  pillText: { ...F.bodySemi, fontSize: 17, color: C.text },
  go: { width: 96, height: 96, borderRadius: 48, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center' },
  goText: { ...F.display, fontSize: 22, color: C.accentInk },
});

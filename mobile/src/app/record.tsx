// Record: full-screen map, pick your colour (remembered), one big Start button.
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GameMap } from '../components/GameMap';
import type { GameMapHandle } from '../components/GameMap.types';
import { BikeIcon, CheckIcon, CloseIcon, FootIcon } from '../components/Icons';
import { Muted } from '../components/ui';
import { useHexes } from '../hooks/useHexes';
import { updateProfile } from '../lib/api';
import { useAuth, useUserId } from '../lib/auth';
import { notify } from '../lib/dialog';
import { DEMO, DEMO_FALLBACK } from '../lib/demo/flag';
import { currentPosition } from '../lib/location';
import { SPORT_LABEL, SPORTS, useSport } from '../lib/sport';
import { C, colourName, F, PALETTE } from '../lib/theme';
import { regionAround, WORLD, type LatLng, type MapRegion } from '../lib/types';

export default function RecordScreen() {
  const me = useUserId();
  const { profile, setProfile } = useAuth();
  const color = profile?.color ?? PALETTE[0].hex;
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

  // Your colour is saved straight away and used for all your hexes, today's included.
  async function pickColor(hex: string) {
    if (!profile || hex === profile.color) return;
    const before = profile;
    setProfile({ ...profile, color: hex });
    try {
      await updateProfile(profile.id, { color: hex });
    } catch (e) {
      setProfile(before);
      notify('Couldn’t change your colour', e instanceof Error ? e.message : String(e));
    }
  }

  const start = () => router.replace({ pathname: '/ride', params: { sport } });

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <GameMap
        ref={map}
        hexes={visible}
        me={me}
        color={color}
        initialRegion={here ? regionAround(here) : DEMO ? regionAround(DEMO_FALLBACK) : WORLD}
        onRegionChange={setRegion}
        user={here}
        bottomInset={340}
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
        <View style={st.colours}>
          <View style={st.colourHead}>
            <Text style={st.colourLabel}>Your colour</Text>
            <Muted>{colourName(color)}, on all your hexes</Muted>
          </View>
          <View style={st.swatches} accessibilityRole="radiogroup" accessibilityLabel="Your colour">
            {PALETTE.map((p) => {
              const on = p.hex.toLowerCase() === color.toLowerCase();
              return (
                <Pressable
                  key={p.hex}
                  accessibilityRole="radio"
                  accessibilityLabel={p.name}
                  accessibilityState={{ checked: on }}
                  aria-checked={on}
                  onPress={() => pickColor(p.hex)}
                  style={[st.swatch, { backgroundColor: p.hex }, on && st.swatchOn]}
                >
                  {on ? <CheckIcon size={18} color={C.accentInk} /> : null}
                </Pressable>
              );
            })}
          </View>
        </View>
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
  close: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.mapButton, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center' },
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
  colours: { alignSelf: 'stretch', gap: 10 },
  colourHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  colourLabel: { ...F.bodySemi, fontSize: 15, color: C.textSoft },
  swatches: { flexDirection: 'row', justifyContent: 'space-between' },
  swatch: { width: 44, height: 44, borderRadius: 22, borderWidth: 3, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  swatchOn: { borderColor: C.bg, outlineColor: C.text, outlineWidth: 2, outlineOffset: 2 },
  pills: { flexDirection: 'row', gap: 10, alignSelf: 'stretch' },
  pill: { flex: 1, minHeight: 48, borderRadius: 24, borderWidth: 1, borderColor: C.border, backgroundColor: C.panel, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  pillOn: { backgroundColor: C.action, borderColor: C.action },
  pillText: { ...F.bodySemi, fontSize: 17, color: C.text },
  go: { width: 96, height: 96, borderRadius: 48, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center' },
  goText: { ...F.display, fontSize: 22, color: C.accentInk },
});

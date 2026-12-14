// First-run flow: name + colour → how the game works → riding setup → location.
import { useEffect, useState, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { HexScene } from '../components/HexScene';
import { BikeIcon, ClockIcon, LocateIcon, TrophyIcon } from '../components/Icons';
import { Body, Button, Display } from '../components/ui';
import { followPreview, updateProfile } from '../lib/api';
import { useAuth } from '../lib/auth';
import { getPendingInvite } from '../lib/invite';
import { requestPermission } from '../lib/location';
import { C, F, GAME, PALETTE, POINTS } from '../lib/theme';

const STEPS = ['name', 'capture', 'steal', 'score', 'setup', 'location'] as const;
type Step = (typeof STEPS)[number];

export default function Onboarding() {
  const { profile, setProfile } = useAuth();
  const [step, setStep] = useState<Step>('name');
  const [name, setName] = useState('');
  const [color, setColor] = useState(profile?.color ?? PALETTE[0].hex);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inviter, setInviter] = useState<string | null>(null);
  const [locationNote, setLocationNote] = useState<string | null>(null);

  useEffect(() => {
    getPendingInvite().then(async (code) => {
      if (code) setInviter((await followPreview(code).catch(() => null))?.username ?? null);
    });
  }, []);

  const index = STEPS.indexOf(step);
  const next = () => setStep(STEPS[Math.min(STEPS.length - 1, index + 1)]);

  async function saveName() {
    if (!profile) return;
    setError(null);
    const n = name.trim();
    if (!/^[A-Za-z0-9_.-]{3,20}$/.test(n)) {
      setError('3–20 letters, numbers, dots, dashes or underscores. No spaces.');
      return;
    }
    setBusy(true);
    try {
      await updateProfile(profile.id, { username: n, color });
      next();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function finish(askLocation: boolean) {
    if (!profile) return;
    setBusy(true);
    if (askLocation) {
      const result = await requestPermission();
      if (result === 'denied') {
        setBusy(false);
        setLocationNote(
          Platform.OS === 'web'
            ? 'Location is blocked for this site. On iPhone: Settings → Apps → Safari → Location → Ask or Allow. Then come back and tap again — or continue and fix it later.'
            : 'Location is off for LOOP. Turn it on in your phone’s Settings, or continue and do it later.',
        );
        return;
      }
    }
    try {
      await updateProfile(profile.id, { onboarded: true });
      // Flipping this switches the app to the map (and follows whoever's link brought you here).
      setProfile({ ...profile, username: name.trim() || profile.username, color, onboarded: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView contentContainerStyle={st.wrap} keyboardShouldPersistTaps="handled">
        <View style={st.dots} accessibilityLabel={`Step ${index + 1} of ${STEPS.length}`}>
          {STEPS.map((s, i) => (
            <View key={s} style={[st.dot, i <= index && { backgroundColor: C.text }]} />
          ))}
        </View>

        {step === 'name' ? (
          <Section
            title={inviter ? `Welcome! ${inviter} invited you` : 'Welcome, rider'}
            text="Pick the name and colour other riders will see on the map and the leaderboard."
          >
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="your_rider_name"
              placeholderTextColor={C.muted}
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={20}
              style={st.input}
              accessibilityLabel="Rider name"
              onSubmitEditing={saveName}
            />
            <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
              {PALETTE.map((p) => {
                const on = p.hex === color;
                return (
                  <Pressable
                    key={p.hex}
                    accessibilityRole="button"
                    accessibilityLabel={`${p.name} territory colour`}
                    accessibilityState={{ selected: on }}
                    onPress={() => setColor(p.hex)}
                    style={[st.swatch, { backgroundColor: p.hex }, on && st.swatchOn]}
                  />
                );
              })}
            </View>
            {error ? <Body style={{ color: C.danger }}>{error}</Body> : null}
            <Button label="Continue" onPress={saveName} busy={busy} />
          </Section>
        ) : null}

        {step === 'capture' ? (
          <Section title="Every hexagon you pass is yours" text={`Your path turns hexagons your colour as you go. Come back to a point you’ve passed (after at least ${GAME.minLoopLenM} m) and everything inside your loop is yours too.`}>
            <View style={st.scene}>
              <HexScene variant="capture" width={300} />
            </View>
            <Button label="Next" onPress={next} />
          </Section>
        ) : null}

        {step === 'steal' ? (
          <Section title="Take ground from rivals" text="Ride through or loop around someone else’s hexagons and they become yours. They can take them back the same way.">
            <View style={st.scene}>
              <HexScene variant="steal" width={300} />
            </View>
            <Button label="Next" onPress={next} />
          </Section>
        ) : null}

        {step === 'score' ? (
          <Section title="Hold it till midnight" text="The map resets every night at 00:00 UTC. Whoever holds the most hexagons then wins the day.">
            <View style={st.card}>
              <Row icon={<ClockIcon size={20} color={C.textSoft} />} text="One round per day, same rules for everyone." />
              <Row icon={<TrophyIcon size={20} color={C.textSoft} />} text={`Top 10 each day score ${POINTS.slice(0, 3).join(', ')} … ${POINTS[9]} points toward the monthly season.`} />
              <Row icon={<BikeIcon size={20} color={C.textSoft} />} text={`Loops bigger than ${GAME.maxAreaKm2} km² don’t count — ride smart, not just far.`} />
            </View>
            <Button label="Next" onPress={next} />
          </Section>
        ) : null}

        {step === 'setup' ? (
          <Section title="Before you start" text="LOOP records while it’s open on screen. Bike and On foot are separate games, each with its own map — switch at the top of the map.">
            <View style={st.card}>
              <Row icon={<BikeIcon size={20} color={C.textSoft} />} text="On the bike, use a handlebar mount. On foot, an armband or pocket works." />
              <Row
                icon={<LocateIcon size={20} color={C.textSoft} />}
                text={
                  Platform.OS === 'web'
                    ? 'Keep this page open with the screen on. If your screen locks, recording pauses.'
                    : 'Keep LOOP open with the screen on. It stays awake by itself while you’re out.'
                }
              />
              {Platform.OS === 'web' ? (
                <Row icon={<ClockIcon size={20} color={C.textSoft} />} text="If the screen still dims, set Auto-Lock to Never while you’re out (iPhone: Settings → Display & Brightness)." />
              ) : null}
            </View>
            <Button label="Next" onPress={next} />
          </Section>
        ) : null}

        {step === 'location' ? (
          <Section
            title="Allow location"
            text="LOOP uses your location to draw your trail and capture hexagons. Other riders see your territory, never your live position or your routes."
          >
            {locationNote ? <Body style={{ color: '#FF8A4C' }}>{locationNote}</Body> : null}
            {error ? <Body style={{ color: C.danger }}>{error}</Body> : null}
            <Button label="Allow location" onPress={() => finish(true)} busy={busy} />
            <Button label={locationNote ? 'Continue without location' : 'Not now'} variant="secondary" onPress={() => finish(false)} disabled={busy} />
          </Section>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function Section({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <View style={{ gap: 16 }}>
      <View style={{ gap: 8 }}>
        <Display style={{ fontSize: 28, letterSpacing: -0.5 }}>{title}</Display>
        <Body style={{ color: C.textSoft, fontSize: 17, lineHeight: 23 }}>{text}</Body>
      </View>
      {children}
    </View>
  );
}

function Row({ icon, text }: { icon: ReactNode; text: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
      <View style={{ paddingTop: 1 }}>{icon}</View>
      <Text style={{ flex: 1, fontFamily: F.body, fontSize: 17, lineHeight: 21, color: C.text }}>{text}</Text>
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { flexGrow: 1, padding: 24, gap: 28, maxWidth: 520, width: '100%', alignSelf: 'center' },
  dots: { flexDirection: 'row', gap: 6 },
  dot: { flex: 1, height: 4, borderRadius: 2, backgroundColor: C.border },
  input: {
    height: 56,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.panel,
    color: C.text,
    paddingHorizontal: 16,
    fontFamily: F.bodyMedium,
    fontSize: 17,
  },
  swatch: { width: 44, height: 44, borderRadius: 22, borderWidth: 3, borderColor: 'transparent' },
  swatchOn: { borderColor: C.bg, outlineColor: C.text, outlineWidth: 2, outlineOffset: 2 },
  scene: { alignItems: 'center', paddingVertical: 8, borderRadius: 16, backgroundColor: C.panel, borderWidth: 1, borderColor: C.border },
  card: { gap: 14, padding: 16, borderRadius: 16, backgroundColor: C.panel, borderWidth: 1, borderColor: C.border },
});


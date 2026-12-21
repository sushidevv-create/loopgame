// First-run flow: name + age → how the game works → riding setup → location.
import { useEffect, useState, type ReactNode } from 'react';
import { Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { HexScene } from '../components/HexScene';
import { ClockIcon, FootIcon, LocateIcon, TrophyIcon } from '../components/Icons';
import { Body, Button, Display } from '../components/ui';
import { followPreview, setBirthYear, updateProfile } from '../lib/api';
import { useAuth } from '../lib/auth';
import { getPendingInvite } from '../lib/invite';
import { requestPermission } from '../lib/location';
import { C, F, GAME, POINTS } from '../lib/theme';

const STEPS = ['name', 'capture', 'steal', 'score', 'setup', 'location'] as const;
type Step = (typeof STEPS)[number];

export default function Onboarding() {
  const { profile, setProfile } = useAuth();
  const [step, setStep] = useState<Step>('name');
  const [name, setName] = useState('');
  const [year, setYear] = useState('');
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
    const y = Number(year);
    const now = new Date().getFullYear();
    if (!/^\d{4}$/.test(year.trim()) || y < 1900 || y > now) {
      setError('Enter the year you were born, like 1996.');
      return;
    }
    if (now - y < 13) {
      setError('LOOP is for people 13 and older.');
      return;
    }
    setBusy(true);
    try {
      await updateProfile(profile.id, { username: n });
      await setBirthYear(y);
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
      setProfile({ ...profile, username: name.trim() || profile.username, onboarded: true });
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
            title={inviter ? `Welcome! ${inviter} invited you` : 'Welcome'}
            text="Pick the name other players see on the map and the leaderboard. You’ll choose your colour when you start a walk."
          >
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="your_name"
              placeholderTextColor={C.muted}
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={20}
              style={st.input}
              accessibilityLabel="Your name"
              onSubmitEditing={saveName}
            />
            <TextInput
              value={year}
              onChangeText={(t) => setYear(t.replace(/[^0-9]/g, ''))}
              placeholder="Year you were born"
              placeholderTextColor={C.muted}
              keyboardType="number-pad"
              maxLength={4}
              style={st.input}
              accessibilityLabel="Year you were born"
              onSubmitEditing={saveName}
            />
            <Body style={{ color: C.muted, fontSize: 14, lineHeight: 19 }}>LOOP is for people 13 and older. If you’re under 18, your profile starts private.</Body>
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
          <Section title="Take ground from rivals" text="Walk through or loop around someone else’s hexagons and they become yours. They can take them back the same way.">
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
              <Row icon={<FootIcon size={20} color={C.textSoft} />} text={`Loops bigger than ${GAME.maxAreaKm2} km² don’t count. Walk smart, not just far.`} />
            </View>
            <Button label="Next" onPress={next} />
          </Section>
        ) : null}

        {step === 'setup' ? (
          <Section title="Before you start" text="LOOP records your walk while it’s open on screen. Hexagons are about 50 m across, a street block or two.">
            <View style={st.card}>
              <Row icon={<FootIcon size={20} color={C.textSoft} />} text="A pocket or an armband works fine." />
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
            text="LOOP uses your location to draw your path and take hexagons. No one sees where you are while you walk. After you finish, people who can see your walks see a simplified map, with the start and end hidden."
          >
            {locationNote ? <Body style={{ color: C.warn }}>{locationNote}</Body> : null}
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
      <Text style={{ flex: 1, ...F.body, fontSize: 17, lineHeight: 21, color: C.text }}>{text}</Text>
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
    ...F.bodyMedium,
    fontSize: 17,
  },
  scene: { alignItems: 'center', paddingVertical: 8, borderRadius: 16, backgroundColor: C.panel, borderWidth: 1, borderColor: C.border },
  card: { gap: 14, padding: 16, borderRadius: 16, backgroundColor: C.panel, borderWidth: 1, borderColor: C.border },
});


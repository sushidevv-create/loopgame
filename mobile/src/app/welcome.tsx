import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { HexScene } from '../components/HexScene';
import { Body, Button, Display, Muted } from '../components/ui';
import { clubPreview } from '../lib/api';
import { signInWithGoogle, takeSignInError } from '../lib/auth';
import { notify } from '../lib/dialog';
import { getPendingInvite } from '../lib/invite';
import { C, F } from '../lib/theme';

/** Google sign-in works on the website; the phone apps use email until they get their own Google setup. */
const GOOGLE = Platform.OS === 'web';

export default function Welcome() {
  const [invite, setInvite] = useState<{ name: string; members: number } | null>(null);
  const [googleBusy, setGoogleBusy] = useState(false);

  useEffect(() => {
    const err = takeSignInError();
    if (err) notify('Couldn’t sign in with Google', err);
  }, []);

  async function google() {
    setGoogleBusy(true);
    try {
      await signInWithGoogle(); // leaves the page on success
    } catch (e) {
      setGoogleBusy(false);
      notify('Couldn’t open Google sign-in', e instanceof Error ? e.message : String(e));
    }
  }

  useFocusEffect(
    useCallback(() => {
      (async () => {
        const code = await getPendingInvite();
        if (!code) return setInvite(null);
        setInvite(await clubPreview(code).catch(() => null));
      })();
    }, []),
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView contentContainerStyle={st.wrap}>
        <View style={{ gap: 8 }}>
          <Display style={{ fontSize: 44, letterSpacing: -1 }}>
            LOOP<Text style={{ color: C.accent }}>.</Text>
          </Display>
          <Body style={{ color: C.textSoft, fontSize: 17, lineHeight: 24 }}>
            Every hexagon you ride, run or walk through becomes yours. Close a loop to take everything inside. Hold the most ground by midnight to win
            the day.
          </Body>
        </View>

        <View style={st.scene}>
          <HexScene variant="animated" width={300} />
        </View>

        {invite ? (
          <View style={st.invite}>
            <Muted style={{ color: '#C9D1B8' }}>You’re invited to join</Muted>
            <Display style={{ fontSize: 22 }}>{invite.name}</Display>
            <Muted style={{ color: '#C9D1B8' }}>
              {invite.members} rider{invite.members === 1 ? '' : 's'} on its leaderboard
            </Muted>
          </View>
        ) : null}

        <View style={{ gap: 10 }}>
          {GOOGLE ? (
            <>
              <Button label={invite ? `Join ${invite.name} with Google` : 'Continue with Google'} onPress={google} busy={googleBusy} />
              <Pressable accessibilityRole="button" onPress={() => router.push('/login')} style={st.alt}>
                <Text style={st.altText}>Use email instead</Text>
              </Pressable>
            </>
          ) : (
            <Button label={invite ? `Join ${invite.name}` : 'Get started'} onPress={() => router.push('/login')} />
          )}
          <Muted style={{ textAlign: 'center' }}>Free. Works in your phone’s browser, no app store needed.</Muted>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  wrap: { flexGrow: 1, padding: 24, paddingTop: 40, gap: 28, justifyContent: 'space-between', maxWidth: 520, width: '100%', alignSelf: 'center' },
  scene: { alignItems: 'center', paddingVertical: 8 },
  alt: { alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 },
  altText: { color: C.textSoft, fontFamily: F.bodyMedium, fontSize: 17, textDecorationLine: 'underline' },
  invite: {
    padding: 16,
    borderRadius: 16,
    backgroundColor: C.toastBg,
    borderWidth: 1,
    borderColor: C.toastBorder,
    gap: 2,
  },
});

import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { HexScene } from '../components/HexScene';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Body, Button, Muted } from '../components/ui';
import { followPreview } from '../lib/api';
import { AppleButton, appleSignInAvailable, signInWithApple } from '../lib/appleSignIn';
import { signInWithGoogle, takeSignInError } from '../lib/auth';
import { notify } from '../lib/dialog';
import { getPendingInvite } from '../lib/invite';
import { C, F, TYPE } from '../lib/theme';

/** Google sign-in works on the website; the phone apps use email until they get their own Google setup. */
const GOOGLE = Platform.OS === 'web';

export default function Welcome() {
  const { width } = useWindowDimensions();
  const [invite, setInvite] = useState<{ username: string; color: string; followers: number } | null>(null);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [apple, setApple] = useState(false);
  const [appleBusy, setAppleBusy] = useState(false);

  useEffect(() => {
    appleSignInAvailable().then(setApple);
  }, []);

  async function appleSignIn() {
    setAppleBusy(true);
    try {
      await signInWithApple(); // the app moves on by itself once signed in
    } catch (e) {
      notify('Couldn’t sign in with Apple', e instanceof Error ? e.message : String(e));
    } finally {
      setAppleBusy(false);
    }
  }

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
        setInvite(await followPreview(code).catch(() => null));
      })();
    }, []),
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView contentContainerStyle={st.wrap}>
        <Text style={st.logo} accessibilityRole="header">
          LOOP<Text style={{ color: C.accentText }}>.</Text>
        </Text>

        {/* One loop of hexagons: the game at a glance (decorative). */}
        <View style={st.art} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <HexScene variant="capture" width={Math.min(width, 520)} />
        </View>

        <View style={st.bottom}>
          <Text style={st.headline}>Make your move.</Text>
          <Body style={st.lede}>Walk through a hexagon to take it. Close a loop to take what’s inside.</Body>

          {invite ? (
            <View style={st.invite}>
              <Muted style={{ color: C.toastDetail }}>Invited by</Muted>
              <Text style={{ ...F.bodyBold, fontSize: 20, color: C.text }}>{invite.username}</Text>
              <Muted style={{ color: C.toastDetail }}>You’ll follow them when you join, and race them on the Following board.</Muted>
            </View>
          ) : null}

          <View style={{ gap: 10, alignSelf: 'stretch', marginTop: 6 }}>
            {apple ? <AppleButton onPress={appleBusy ? () => {} : appleSignIn} /> : null}
            {GOOGLE ? <Button label="Continue with Google" variant="record" onPress={google} busy={googleBusy} style={st.cta} /> : null}
            {apple || GOOGLE ? (
              <Pressable accessibilityRole="button" onPress={() => router.push('/login')} style={st.alt}>
                <Text style={st.altText}>Use email instead</Text>
              </Pressable>
            ) : (
              <Button label="Get started" variant="record" onPress={() => router.push('/login')} style={st.cta} />
            )}
            <View style={st.foot}>
              <Muted>Free for ages 13 and up.</Muted>
              <Pressable accessibilityRole="link" onPress={() => router.push('/privacy')} style={st.privacy}>
                <Text style={st.privacyText}>Privacy</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  wrap: { flexGrow: 1, padding: 24, paddingTop: 24, gap: 24, justifyContent: 'space-between', maxWidth: 520, width: '100%', alignSelf: 'center' },
  logo: { ...F.display, fontSize: 40, letterSpacing: -1.5, color: C.text, textAlign: 'center' },
  art: { alignItems: 'center', backgroundColor: C.thumbBg, marginHorizontal: -24, paddingVertical: 16 },
  bottom: { alignItems: 'center', gap: 14 },
  headline: { ...TYPE.welcome, color: C.text, textAlign: 'center' },
  foot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  privacy: { minHeight: 44, minWidth: 44, justifyContent: 'center', paddingHorizontal: 6 },
  privacyText: { ...F.bodySemi, fontSize: 15, color: C.accentText, textDecorationLine: 'underline' },
  lede: { color: C.textSoft, fontSize: 16, lineHeight: 23, textAlign: 'center', maxWidth: 340 },
  cta: { borderRadius: 28 },
  alt: { alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 },
  altText: { color: C.textSoft, ...F.bodyMedium, fontSize: 17, textDecorationLine: 'underline' },
  invite: {
    padding: 16,
    borderRadius: 20,
    alignSelf: 'stretch',
    backgroundColor: C.toastBg,
    borderWidth: 1,
    borderColor: C.toastBorder,
    gap: 2,
  },
});

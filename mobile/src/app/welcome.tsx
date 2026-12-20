import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Image, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Body, Button, Muted } from '../components/ui';
import { followPreview } from '../lib/api';
import { AppleButton, appleSignInAvailable, signInWithApple } from '../lib/appleSignIn';
import { signInWithGoogle, takeSignInError } from '../lib/auth';
import { notify } from '../lib/dialog';
import { getPendingInvite } from '../lib/invite';
import { C, F, SCHEME } from '../lib/theme';

/** Google sign-in works on the website; the phone apps use email until they get their own Google setup. */
const GOOGLE = Platform.OS === 'web';

export default function Welcome() {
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
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      {/* A city map covered in territory: the game at a glance. */}
      <Image source={require('../../assets/welcome-map.jpg')} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityIgnoresInvertColors />
      {/* The map picture is dark; in light mode it's washed out so the logo and text stay readable. */}
      {SCHEME === 'light' ? <View style={[StyleSheet.absoluteFill, { backgroundColor: C.bg, opacity: 0.78 }]} /> : null}
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 100 100">
        <Defs>
          <LinearGradient id="scrim" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={C.bg} stopOpacity={0.7} />
            <Stop offset="0.22" stopColor={C.bg} stopOpacity={0} />
            <Stop offset="0.5" stopColor={C.bg} stopOpacity={0.15} />
            <Stop offset="0.68" stopColor={C.bg} stopOpacity={0.85} />
            <Stop offset="0.8" stopColor={C.bg} stopOpacity={1} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100" height="100" fill="url(#scrim)" />
      </Svg>
      <SafeAreaView style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={st.wrap}>
          <Text style={st.logo} accessibilityRole="header">
            LOOP<Text style={{ color: SCHEME === 'light' ? C.accentText : C.accent }}>.</Text>
          </Text>

          <View style={st.bottom}>
            <View style={st.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              {['#FF8A4C', '#5AA9FF', '#A78BFA', '#2DD4BF'].map((c, i) => (
                <View key={c} style={[st.dotAvatar, { backgroundColor: c, marginLeft: i ? -10 : 0 }]} />
              ))}
            </View>
            <Text style={st.headline}>Make your move.</Text>
            <Body style={st.lede}>Every hexagon you walk through becomes yours. Close a loop to take everything inside. Hold the most ground by midnight to win the day.</Body>

            {invite ? (
              <View style={st.invite}>
                <Muted style={{ color: C.toastDetail }}>Invited by</Muted>
                <Text style={{ ...F.bodyBold, fontSize: 20, color: C.text }}>{invite.username}</Text>
                <Muted style={{ color: C.toastDetail }}>You’ll follow them when you join, and race them on the Following board.</Muted>
              </View>
            ) : null}

            <View style={{ gap: 10, alignSelf: 'stretch', marginTop: 6 }}>
              {apple ? <AppleButton onPress={appleBusy ? () => {} : appleSignIn} /> : null}
              {GOOGLE ? (
                <Button label="Continue with Google" variant="record" onPress={google} busy={googleBusy} style={st.cta} />
              ) : null}
              {apple || GOOGLE ? (
                <Pressable accessibilityRole="button" onPress={() => router.push('/login')} style={st.alt}>
                  <Text style={st.altText}>Use email instead</Text>
                </Pressable>
              ) : (
                <Button label="Get started" variant="record" onPress={() => router.push('/login')} style={st.cta} />
              )}
              <Muted style={{ textAlign: 'center' }}>
                Free. For ages 13 and up.{' '}
                <Text accessibilityRole="link" onPress={() => router.push('/privacy')} style={{ textDecorationLine: 'underline' }}>
                  Privacy
                </Text>
              </Muted>
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { flexGrow: 1, padding: 24, paddingTop: 48, gap: 28, justifyContent: 'space-between', maxWidth: 520, width: '100%', alignSelf: 'center' },
  logo: { ...F.display, fontSize: 44, letterSpacing: -1.5, color: C.text, textAlign: 'center' },
  bottom: { alignItems: 'center', gap: 14 },
  dots: { flexDirection: 'row' },
  dotAvatar: { width: 34, height: 34, borderRadius: 17, borderWidth: 2, borderColor: C.bg },
  headline: { ...F.display, fontSize: 36, letterSpacing: -0.8, color: C.text, textAlign: 'center' },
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

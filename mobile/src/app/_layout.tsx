import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from '@expo-google-fonts/inter';
import { SpaceGrotesk_500Medium, SpaceGrotesk_700Bold } from '@expo-google-fonts/space-grotesk';
import { useFonts } from 'expo-font';
import { router, Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
// Registers the background ride-location task at start-up (iPhone screen-off recording).
import '../lib/location';
import { Body, Button, Display } from '../components/ui';
import { followByCode } from '../lib/api';
import { AuthProvider, signOutOrReset, useAuth } from '../lib/auth';
import { DEMO } from '../lib/demo/flag';
import { SportProvider } from '../lib/sport';
import { notify } from '../lib/dialog';
import { clearPendingInvite, getPendingInvite } from '../lib/invite';
import { isConfigured } from '../lib/supabase';
import { C } from '../lib/theme';

function NotConfigured() {
  return (
    <View style={{ flex: 1, backgroundColor: C.bg, justifyContent: 'center', padding: 24, gap: 12 }}>
      <Display style={{ fontSize: 24 }}>Almost there</Display>
      <Body style={{ color: C.textSoft }}>
        The app isn’t connected to your backend yet. Copy .env.example to .env, paste your Supabase URL and
        publishable key, then restart.
      </Body>
    </View>
  );
}

/** Follows the rider whose link was opened before sign-in, once the new rider is set up. */
function usePendingInvite(ready: boolean) {
  useEffect(() => {
    if (!ready) return;
    (async () => {
      const code = await getPendingInvite();
      if (!code) return;
      await clearPendingInvite();
      try {
        const who = await followByCode(code);
        notify(`You follow ${who.username}`, 'Their rides show on Home, and you’re on the same Following board.');
        router.push({ pathname: '/rider/[id]', params: { id: who.id } });
      } catch (e) {
        notify('Couldn’t follow from that link', e instanceof Error ? e.message : String(e));
      }
    })();
  }, [ready]);
}

function Root() {
  const { session, profile, loading, error, refreshProfile } = useAuth();
  const signedIn = !!session;
  const onboarded = !!profile?.onboarded;
  usePendingInvite(signedIn && onboarded);

  if (!isConfigured && !DEMO) return <NotConfigured />;
  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: C.bg, justifyContent: 'center' }}>
        <ActivityIndicator color={C.textSoft} />
      </View>
    );
  }
  if (signedIn && error) {
    return (
      <View style={{ flex: 1, backgroundColor: C.bg, justifyContent: 'center', padding: 24, gap: 12 }}>
        <Display style={{ fontSize: 22 }}>Can’t reach LOOP</Display>
        <Body style={{ color: C.textSoft }}>{error}</Body>
        <Button label="Try again" onPress={refreshProfile} />
        {DEMO ? null : <Button label="Sign out" variant="secondary" onPress={signOutOrReset} />}
      </View>
    );
  }

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.bg } }}>
      <Stack.Protected guard={signedIn && onboarded} redirectTo={signedIn ? 'onboarding' : 'welcome'}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="ride" options={{ presentation: 'fullScreenModal', gestureEnabled: false }} />
        <Stack.Screen name="rider/[id]" />
        <Stack.Screen name="follows" />
        <Stack.Screen name="search" />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && !onboarded} redirectTo={signedIn ? '(tabs)' : 'welcome'}>
        <Stack.Screen name="onboarding" />
      </Stack.Protected>
      <Stack.Protected guard={!signedIn} redirectTo={onboarded ? '(tabs)' : 'onboarding'}>
        <Stack.Screen name="welcome" />
        <Stack.Screen name="login" />
      </Stack.Protected>
      <Stack.Screen name="join/[code]" />
    </Stack>
  );
}

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    SpaceGrotesk_500Medium,
    SpaceGrotesk_700Bold,
  });
  if (!fontsLoaded) return <View style={{ flex: 1, backgroundColor: C.bg }} />;
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <SportProvider>
          <StatusBar style="light" />
          <Root />
        </SportProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}

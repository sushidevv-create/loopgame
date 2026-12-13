// Invite link: https://your-site/join/<code>
// Signed-in riders join straight away; everyone else keeps the code and joins after sign-up.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Body, Button, Display } from '../../components/ui';
import { joinClub } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { savePendingInvite } from '../../lib/invite';
import { C } from '../../lib/theme';

export default function Join() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const { session, profile } = useAuth();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!code) return;
    (async () => {
      if (session && profile?.onboarded) {
        try {
          await joinClub(code);
          router.replace('/leaderboard');
        } catch (e) {
          setError(e instanceof Error ? e.message : String(e));
        }
        return;
      }
      await savePendingInvite(code);
      router.replace(session ? '/onboarding' : '/welcome');
    })();
  }, [code, session, profile?.onboarded]);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg, justifyContent: 'center', padding: 24, gap: 12 }}>
      {error ? (
        <>
          <Display style={{ fontSize: 22 }}>Couldn’t join the club</Display>
          <Body style={{ color: C.textSoft }}>{error}</Body>
          <Button label="Go to the map" onPress={() => router.replace('/')} />
        </>
      ) : (
        <ActivityIndicator color={C.accent} />
      )}
    </View>
  );
}

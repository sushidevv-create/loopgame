// Follow link: https://your-site/join/<code> (old club links lead to the club's creator).
// Signed-in riders follow straight away; everyone else keeps the code and follows after sign-up.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Body, Button, Display } from '../../components/ui';
import { followByCode } from '../../lib/api';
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
          const who = await followByCode(code);
          router.replace({ pathname: '/rider/[id]', params: { id: who.id } });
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
          <Display style={{ fontSize: 22 }}>That link didn’t work</Display>
          <Body style={{ color: C.textSoft }}>{error}</Body>
          <Button label="Go to the map" onPress={() => router.replace('/')} />
        </>
      ) : (
        <ActivityIndicator color={C.textSoft} />
      )}
    </View>
  );
}

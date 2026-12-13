import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { HexScene } from '../components/HexScene';
import { Body, Button, Display, Muted } from '../components/ui';
import { clubPreview } from '../lib/api';
import { getPendingInvite } from '../lib/invite';
import { C } from '../lib/theme';

export default function Welcome() {
  const [invite, setInvite] = useState<{ name: string; members: number } | null>(null);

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
            Ride a loop on your bike and everything inside it becomes yours. Hold the most ground by midnight to win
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
              {invite.members} rider{invite.members === 1 ? '' : 's'} · club leaderboard
            </Muted>
          </View>
        ) : null}

        <View style={{ gap: 10 }}>
          <Button label={invite ? `Join ${invite.name}` : 'Get started'} onPress={() => router.push('/login')} />
          <Muted style={{ textAlign: 'center' }}>Free · works in your phone’s browser · no app to install</Muted>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  wrap: { flexGrow: 1, padding: 24, paddingTop: 40, gap: 28, justifyContent: 'space-between', maxWidth: 520, width: '100%', alignSelf: 'center' },
  scene: { alignItems: 'center', paddingVertical: 8 },
  invite: {
    padding: 16,
    borderRadius: 16,
    backgroundColor: C.toastBg,
    borderWidth: 1,
    borderColor: C.toastBorder,
    gap: 2,
  },
});

// Delete account: type your name to confirm. Removes your profile, walks, hexes and follows for good.
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PageHeader } from '../components/PageHeader';
import { Body, Button, Display, Muted } from '../components/ui';
import { deleteMyAccount } from '../lib/api';
import { signOutOrReset, useAuth } from '../lib/auth';
import { DEMO } from '../lib/demo/flag';
import { notify } from '../lib/dialog';
import { C, F } from '../lib/theme';

export default function DeleteAccount() {
  const { profile } = useAuth();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const name = profile?.username ?? '';
  const ok = !!name && typed.trim().toLowerCase() === name.toLowerCase();

  async function remove() {
    if (!ok) return;
    setBusy(true);
    try {
      await deleteMyAccount();
      if (DEMO) await signOutOrReset();
      // Signing out sends the app back to Welcome by itself.
    } catch (e) {
      setBusy(false);
      notify('Couldn’t delete your account', e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      <PageHeader title="Delete account" />
      <ScrollView contentContainerStyle={st.wrap} keyboardShouldPersistTaps="handled">
        <Display style={{ fontSize: 26 }}>Delete your account?</Display>
        <Body style={{ color: C.textSoft }}>
          This removes your profile, walks, hexes, followers and points for good. Other players stop seeing you straight away.
        </Body>
        <View style={st.box}>
          <Muted style={{ fontSize: 15 }}>To confirm, type</Muted>
          <Text style={{ ...F.bodyBold, fontSize: 17, color: C.text }}>{name}</Text>
          <TextInput
            value={typed}
            onChangeText={setTyped}
            placeholder="Your name"
            placeholderTextColor={C.muted}
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel="Type your name to confirm"
            style={st.input}
          />
        </View>
        <Muted>You can’t undo this.</Muted>
        <Button label="Delete my account" onPress={remove} busy={busy} disabled={!ok} variant="danger" />
        <Button label="Keep my account" variant="secondary" onPress={() => (router.canGoBack() ? router.back() : router.replace('/profile'))} />
      </ScrollView>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  wrap: { padding: 24, gap: 16, maxWidth: 640, width: '100%', alignSelf: 'center' },
  box: { padding: 16, gap: 6, borderRadius: 18, backgroundColor: C.panel, borderWidth: 1, borderColor: C.border },
  input: { marginTop: 6, height: 50, borderRadius: 14, borderWidth: 1, borderColor: C.border, backgroundColor: C.bg, color: C.text, paddingHorizontal: 14, ...F.body, fontSize: 17 },
});

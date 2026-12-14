// Report a player: pick a reason, optionally add a note and block them too.
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PageHeader } from '../../components/PageHeader';
import { Body, Button } from '../../components/ui';
import { reportRider, type ReportReason } from '../../lib/api';
import { notify } from '../../lib/dialog';
import { C, F } from '../../lib/theme';

const REASONS: { key: ReportReason; label: string }[] = [
  { key: 'name', label: 'Offensive name or photo' },
  { key: 'harassment', label: 'Harassing me or others' },
  { key: 'cheating', label: 'Cheating, like driving' },
  { key: 'location', label: 'Sharing someone’s location' },
  { key: 'other', label: 'Something else' },
];

export default function ReportScreen() {
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  const who = name || 'this player';
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState('');
  const [block, setBlock] = useState(true);
  const [busy, setBusy] = useState(false);

  async function send() {
    if (!id || !reason) return;
    setBusy(true);
    try {
      await reportRider(id, reason, note.trim(), block);
      notify('Report sent', block ? `Thanks. ${who} is blocked, and we’ll look at your report within 24 hours.` : 'Thanks. We’ll look at it within 24 hours.');
      if (block) router.dismissTo('/');
      else if (router.canGoBack()) router.back();
      else router.replace('/');
    } catch (e) {
      notify('Couldn’t send the report', e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      <PageHeader title={`Report ${who}`} />
      <ScrollView contentContainerStyle={st.wrap} keyboardShouldPersistTaps="handled">
        <Body style={{ color: C.textSoft }}>What’s wrong? We review every report within 24 hours. {who} won’t know it was you.</Body>
        <View accessibilityRole="radiogroup">
          {REASONS.map((r) => {
            const on = reason === r.key;
            return (
              <Pressable key={r.key} accessibilityRole="radio" accessibilityState={{ checked: on }} aria-checked={on} onPress={() => setReason(r.key)} style={st.row}>
                <View style={[st.radio, on && { borderColor: C.text }]}>{on ? <View style={st.radioDot} /> : null}</View>
                <Text style={st.rowText}>{r.label}</Text>
              </Pressable>
            );
          })}
        </View>
        <TextInput
          value={note}
          onChangeText={setNote}
          placeholder="Anything else we should know? (optional)"
          placeholderTextColor={C.muted}
          multiline
          maxLength={500}
          accessibilityLabel="Details"
          style={st.note}
        />
        <View style={st.switchRow}>
          <Text style={[st.rowText, { flex: 1 }]}>Also block {who}</Text>
          <Switch value={block} onValueChange={setBlock} accessibilityLabel={`Also block ${who}`} trackColor={{ true: C.accent, false: C.raised }} thumbColor="#FFFFFF" />
        </View>
        <Button label="Send report" onPress={send} busy={busy} disabled={!reason} />
      </ScrollView>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  wrap: { padding: 16, gap: 16, maxWidth: 640, width: '100%', alignSelf: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, borderBottomWidth: 1, borderColor: C.border },
  rowText: { ...F.body, fontSize: 17, color: C.text },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: C.borderStrong, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: C.text },
  note: { minHeight: 96, borderRadius: 16, borderWidth: 1, borderColor: C.border, backgroundColor: C.panel, color: C.text, padding: 14, ...F.body, fontSize: 17, textAlignVertical: 'top' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
});

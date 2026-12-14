// Players you blocked, with Unblock.
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PageHeader } from '../components/PageHeader';
import { Body, Button } from '../components/ui';
import { getBlocks, unblockRider } from '../lib/api';
import { confirm, notify } from '../lib/dialog';
import { C, F } from '../lib/theme';

type Row = { id: string; username: string; color: string };

export default function Blocked() {
  const [rows, setRows] = useState<Row[] | null>(null);

  const load = useCallback(() => {
    getBlocks()
      .then(setRows)
      .catch((e) => notify('Couldn’t load blocked players', e instanceof Error ? e.message : String(e)));
  }, []);
  useFocusEffect(load);

  async function unblock(r: Row) {
    if (!(await confirm(`Unblock ${r.username}?`, 'They can find you and ask to follow you again.', 'Unblock'))) return;
    try {
      await unblockRider(r.id);
      load();
    } catch (e) {
      notify('Couldn’t unblock', e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: C.bg }}>
      <PageHeader title="Blocked players" />
      <FlatList
        data={rows ?? []}
        keyExtractor={(r) => r.id}
        contentContainerStyle={st.list}
        ListEmptyComponent={rows ? <Body style={{ color: C.textSoft, textAlign: 'center', marginTop: 24 }}>You haven’t blocked anyone.</Body> : undefined}
        renderItem={({ item }) => (
          <View style={st.row}>
            <View style={[st.avatar, { backgroundColor: item.color }]}>
              <Text style={st.avatarText}>{item.username.charAt(0).toUpperCase()}</Text>
            </View>
            <Text style={st.name} numberOfLines={1}>
              {item.username}
            </Text>
            <Button label="Unblock" variant="secondary" onPress={() => unblock(item)} style={{ height: 44, paddingHorizontal: 16 }} />
          </View>
        )}
      />
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  list: { padding: 16, maxWidth: 640, width: '100%', alignSelf: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, borderBottomWidth: 1, borderColor: C.border },
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  avatarText: { ...F.bodyBold, fontSize: 17, color: '#0E1116' },
  name: { flex: 1, ...F.bodySemi, fontSize: 17, color: C.text },
});

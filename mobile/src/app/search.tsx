// Find riders: search by name, follow from the list, or share your own follow link.
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BackIcon, SearchIcon, ShareIcon } from '../components/Icons';
import { RiderListItem } from '../components/RiderListItem';
import { Body, Display, Muted } from '../components/ui';
import { getMyFollowCode, searchRiders, type RiderRow } from '../lib/api';
import { useAuth } from '../lib/auth';
import { notify } from '../lib/dialog';
import { shareProfile } from '../lib/invite';
import { C, F } from '../lib/theme';

export default function SearchScreen() {
  const { profile } = useAuth();
  const [q, setQ] = useState('');
  // Results are kept with the search they answer, so a shorter search shows nothing.
  const [result, setResult] = useState<{ q: string; rows: RiderRow[] } | null>(null);
  const t = q.trim();
  const searched = !!result && result.q === t;
  const rows = searched ? result.rows : [];

  useEffect(() => {
    if (t.length < 2) return;
    let alive = true;
    const id = setTimeout(() => {
      searchRiders(t)
        .then((r) => {
          if (alive) setResult({ q: t, rows: r });
        })
        .catch((e) => notify('Search didn’t work', e instanceof Error ? e.message : String(e)));
    }, 250);
    return () => {
      alive = false;
      clearTimeout(id);
    };
  }, [t]);

  async function share() {
    if (!profile) return;
    try {
      const code = await getMyFollowCode();
      if ((await shareProfile(profile.username, code)) === 'copied') notify('Link copied', 'Anyone who opens it follows you.');
    } catch (e) {
      notify('Couldn’t share your profile', e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={st.head}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} style={st.back}>
          <BackIcon color={C.text} />
        </Pressable>
        <Display style={{ fontSize: 22 }}>Find riders</Display>
      </View>
      <View style={st.wrap}>
        <View style={st.search}>
          <SearchIcon size={20} color={C.muted} />
          <TextInput
            value={q}
            onChangeText={setQ}
            autoFocus
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="Search by rider name"
            placeholderTextColor={C.muted}
            accessibilityLabel="Search riders"
            style={st.input}
          />
        </View>
      </View>
      <FlatList
        data={rows}
        keyExtractor={(r) => r.id}
        contentContainerStyle={st.list}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          <View style={{ gap: 16, marginTop: 12 }}>
            {searched ? <Body style={{ color: C.textSoft, textAlign: 'center' }}>No riders called “{q.trim()}”.</Body> : null}
            <Pressable accessibilityRole="button" onPress={share} style={st.invite}>
              <ShareIcon color={C.text} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ fontFamily: F.bodySemi, fontSize: 17, color: C.text }}>Share your profile link</Text>
                <Muted style={{ color: C.textSoft }}>Friends who open it follow you, even before they’ve joined.</Muted>
              </View>
            </Pressable>
          </View>
        }
        renderItem={({ item }) => <RiderListItem rider={item} />}
      />
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 8, maxWidth: 640, width: '100%', alignSelf: 'center' },
  back: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: C.panel, borderWidth: 1, borderColor: C.border },
  wrap: { paddingHorizontal: 16, paddingTop: 12, maxWidth: 640, width: '100%', alignSelf: 'center' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 48, paddingHorizontal: 14, borderRadius: 14, backgroundColor: C.panel, borderWidth: 1, borderColor: C.border },
  input: { flex: 1, minWidth: 0, height: 46, color: C.text, fontFamily: F.body, fontSize: 17 },
  list: { paddingHorizontal: 16, paddingBottom: 40, maxWidth: 640, width: '100%', alignSelf: 'center' },
  invite: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 14, backgroundColor: C.panel, borderWidth: 1, borderColor: C.border },
});

// "Join a club": public clubs you're not in. Tapping Ask to join sends a request the owner answers.
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { cancelJoinRequest, listPublicClubs, requestJoinClub, type PublicClub } from '../lib/api';
import { notify } from '../lib/dialog';
import { C, F } from '../lib/theme';
import { Body, Display, Muted } from './ui';

type Props = {
  /** Changes whenever the Profile screen reloads, so the list refreshes with it. */
  refreshKey: number;
};

export function JoinClubs({ refreshKey }: Props) {
  const [search, setSearch] = useState('');
  const [clubs, setClubs] = useState<PublicClub[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async (q: string) => {
    try {
      setClubs(await listPublicClubs(q));
    } catch (e) {
      setClubs([]);
      notify('Couldn’t load clubs', e instanceof Error ? e.message : String(e));
    }
  }, []);

  // Search as you type, with a short pause so every key press isn't a request.
  useEffect(() => {
    const id = setTimeout(() => load(search), search ? 300 : 0);
    return () => clearTimeout(id);
  }, [search, load, refreshKey]);

  async function toggle(c: PublicClub) {
    setBusyId(c.id);
    try {
      if (c.requested) await cancelJoinRequest(c.id);
      else await requestJoinClub(c.id);
      await load(search);
    } catch (e) {
      notify(c.requested ? 'Couldn’t cancel' : 'Couldn’t send the request', e instanceof Error ? e.message : String(e));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <View style={{ gap: 10 }}>
      <Body style={st.title}>Join a club</Body>
      <TextInput
        value={search}
        onChangeText={setSearch}
        placeholder="Search clubs"
        placeholderTextColor={C.muted}
        autoCapitalize="none"
        autoCorrect={false}
        style={st.input}
        accessibilityLabel="Search clubs"
      />
      {clubs === null ? <Muted>Loading clubs…</Muted> : null}
      {clubs?.length === 0 ? (
        <Muted>{search ? 'No public clubs match that name.' : 'No public clubs yet. Start one below and list it publicly.'}</Muted>
      ) : null}
      {clubs?.map((c) => (
        <View key={c.id} style={st.row}>
          <View style={st.initial}>
            <Text style={st.initialText}>{c.name.charAt(0).toUpperCase()}</Text>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Display style={{ fontSize: 16 }} numberOfLines={1}>
              {c.name}
            </Display>
            <Muted>
              {c.members} rider{c.members === 1 ? '' : 's'}
              {c.requested ? ', waiting for the owner' : ''}
            </Muted>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={c.requested ? `Cancel request to join ${c.name}` : `Ask to join ${c.name}`}
            disabled={busyId === c.id}
            onPress={() => toggle(c)}
            style={[st.btn, c.requested && st.btnGhost]}
          >
            <Text style={c.requested ? st.btnGhostText : st.btnText}>{c.requested ? 'Requested' : 'Ask to join'}</Text>
          </Pressable>
        </View>
      ))}
    </View>
  );
}

const st = StyleSheet.create({
  title: { fontFamily: F.bodySemi, fontSize: 13, color: C.textSoft },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 16, backgroundColor: C.panel, borderWidth: 1, borderColor: C.border },
  initial: { width: 40, height: 40, borderRadius: 10, backgroundColor: C.bg, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center' },
  initialText: { fontFamily: F.display, fontSize: 18, color: C.accent },
  btn: { minHeight: 44, paddingHorizontal: 14, borderRadius: 12, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center' },
  btnText: { fontFamily: F.bodyBold, fontSize: 14, color: C.accentInk },
  btnGhost: { backgroundColor: 'transparent', borderWidth: 1, borderColor: C.border },
  btnGhostText: { fontFamily: F.bodySemi, fontSize: 14, color: C.textSoft },
  input: {
    height: 44,
    borderRadius: 12,
    paddingHorizontal: 12,
    backgroundColor: C.panel,
    borderWidth: 1,
    borderColor: C.border,
    color: C.text,
    fontFamily: F.body,
    fontSize: 15,
  },
});

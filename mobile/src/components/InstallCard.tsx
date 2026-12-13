import { useSyncExternalStore } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { notify } from '../lib/dialog';
import { installState, onInstallChange, promptInstall } from '../lib/install';
import { C, F } from '../lib/theme';
import { CloseIcon, ShareIcon } from './Icons';
import { Body, Button, Muted } from './ui';

/** "Add LOOP to your home screen" — opens full screen like an app. Hidden once installed. */
export function InstallCard({ onDismiss }: { onDismiss?: () => void }) {
  const state = useSyncExternalStore(onInstallChange, installState, () => 'unsupported' as const);
  if (state === 'installed' || state === 'unsupported') return null;

  async function install() {
    const ok = await promptInstall();
    if (ok) notify('LOOP is on your home screen', 'Open it from there next time: full screen, no browser bar.');
  }

  return (
    <View style={st.card}>
      <View style={st.row}>
        <Body style={{ fontFamily: F.bodySemi, flex: 1 }}>Add LOOP to your home screen</Body>
        {onDismiss ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Hide this tip" onPress={onDismiss} style={st.close}>
            <CloseIcon color={C.textSoft} />
          </Pressable>
        ) : null}
      </View>
      {state === 'prompt' ? (
        <>
          <Muted style={st.text}>It opens full screen like an app, with its own icon.</Muted>
          <Button label="Install" onPress={install} style={{ height: 44 }} />
        </>
      ) : state === 'ios' ? (
        <View style={[st.row, { flexWrap: 'wrap', gap: 4 }]}>
          <Muted style={st.text}>Tap</Muted>
          <View style={st.key}>
            <ShareIcon size={14} color={C.text} />
            <Text style={st.keyText}>Share</Text>
          </View>
          <Muted style={st.text}>in Safari’s toolbar, then</Muted>
          <View style={st.key}>
            <Text style={st.keyText}>Add to Home Screen</Text>
          </View>
        </View>
      ) : (
        <Muted style={st.text}>Open your browser’s menu (⋮) and tap “Install app” or “Add to Home screen”.</Muted>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  card: { padding: 14, borderRadius: 10, backgroundColor: C.overlay, borderWidth: 1, borderColor: C.border, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  text: { fontSize: 13, color: C.textSoft },
  close: { width: 44, height: 44, marginVertical: -12, marginRight: -10, alignItems: 'center', justifyContent: 'center' },
  key: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, backgroundColor: C.border },
  keyText: { fontFamily: F.bodySemi, fontSize: 12, color: C.text },
});

// A bottom sheet of actions (works on phones and the web).
import type { ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, F } from '../lib/theme';
import { Button } from './ui';

export type SheetAction = { icon: ReactNode; title: string; detail: string; danger?: boolean; onPress: () => void };

export function Sheet({ open, title, actions, onClose }: { open: boolean; title: string; actions: SheetAction[]; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable accessibilityLabel="Close" style={st.scrim} onPress={onClose} />
      <View accessibilityViewIsModal style={[st.sheet, { paddingBottom: insets.bottom + 16 }]}>
        <View style={st.grip} />
        <Text style={st.title} accessibilityRole="header">
          {title}
        </Text>
        {actions.map((a) => (
          <Pressable key={a.title} accessibilityRole="button" onPress={a.onPress} style={st.row}>
            {a.icon}
            <View style={{ flex: 1 }}>
              <Text style={[st.rowTitle, a.danger && { color: C.danger }]}>{a.title}</Text>
              <Text style={st.rowDetail}>{a.detail}</Text>
            </View>
          </Pressable>
        ))}
        <View style={{ paddingHorizontal: 16, paddingTop: 14 }}>
          <Button label="Cancel" variant="secondary" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  scrim: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)' },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    maxWidth: 640,
    width: '100%',
    alignSelf: 'center',
    backgroundColor: C.panel,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    borderColor: C.border,
    paddingTop: 10,
  },
  grip: { width: 40, height: 5, borderRadius: 3, backgroundColor: C.border, alignSelf: 'center', marginBottom: 12 },
  title: { ...F.display, fontSize: 20, color: C.text, paddingHorizontal: 16, paddingBottom: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 64, paddingHorizontal: 16, paddingVertical: 10, borderTopWidth: 1, borderColor: C.border },
  rowTitle: { ...F.bodySemi, fontSize: 17, color: C.text },
  rowDetail: { ...F.body, fontSize: 14, color: C.muted, marginTop: 2 },
});

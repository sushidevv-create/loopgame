import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { C } from '../lib/theme';
import { BackIcon } from './Icons';
import { Display } from './ui';

/** Back button and a title, for pages opened on top of the tabs. */
export function PageHeader({ title }: { title: string }) {
  return (
    <View style={st.head}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} style={st.back}>
        <BackIcon color={C.text} />
      </Pressable>
      <Display style={{ fontSize: 22, flex: 1 }} numberOfLines={1}>
        {title}
      </Display>
    </View>
  );
}

const st = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 8, maxWidth: 640, width: '100%', alignSelf: 'center' },
  back: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: C.panel, borderWidth: 1, borderColor: C.border },
});

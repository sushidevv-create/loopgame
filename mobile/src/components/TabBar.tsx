import { router, type Tabs } from 'expo-router';
import type { ComponentProps, ReactElement } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, F, PRESSED } from '../lib/theme';
import { Glass } from './Glass';
import { HomeIcon, MapIcon, TrophyIcon, UserIcon } from './Icons';

type BottomTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

const ICONS: Record<string, (p: { color: string }) => ReactElement> = {
  index: HomeIcon,
  map: MapIcon,
  leaderboard: TrophyIcon,
  profile: UserIcon,
};

/** Height the floating bar takes above the home indicator; lists pad their bottom by this. */
export const TAB_BAR_SPACE = 92;

export function useTabBarSpace() {
  return useSafeAreaInsets().bottom + TAB_BAR_SPACE;
}

/**
 * Floating glass tab bar for navigation (Home, Map, Leaderboard, You), with the Record action as a
 * separate lime button beside it — a tab bar is for moving around, not for actions.
 */
export function TabBar({ state, descriptors, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[st.wrap, { paddingBottom: Math.max(insets.bottom, 16) }]} pointerEvents="box-none">
      <View style={st.row} pointerEvents="box-none">
        <Glass style={st.bar}>
          {state.routes.map((route, i) => {
            const Icon = ICONS[route.name];
            if (!Icon) return null;
            const focused = state.index === i;
            const label = descriptors[route.key].options.title ?? route.name;
            return (
              <Pressable
                key={route.key}
                accessibilityRole="tab"
                accessibilityState={{ selected: focused }}
                accessibilityLabel={label}
                // Like iOS: switch on touch-down, not on release. onPress stays for VoiceOver and keyboards.
                onPressIn={() => navigateToTab(route.key)}
                onPress={() => navigateToTab(route.key)}
                style={({ pressed }) => [st.tab, focused && st.tabOn, pressed && PRESSED]}
              >
                <Icon color={focused ? C.accentText : C.muted} />
                {focused ? (
                  <Text style={st.label} numberOfLines={1}>
                    {label}
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </Glass>
        <Pressable accessibilityRole="button" accessibilityLabel="Record" onPress={() => router.push('/record')} style={({ pressed }) => [st.record, pressed && PRESSED]}>
          <View style={st.recordDot} />
        </Pressable>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, maxWidth: 560, width: '100%', alignSelf: 'center' },
  bar: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 64, borderRadius: 32, paddingHorizontal: 8 },
  tab: { height: 48, minWidth: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8, paddingHorizontal: 12 },
  tabOn: { backgroundColor: C.tabOn, borderWidth: 1, borderColor: C.borderStrong, paddingHorizontal: 16 },
  label: { ...F.bodySemi, fontSize: 15, color: C.text },
  record: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: C.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recordDot: { width: 20, height: 20, borderRadius: 10, backgroundColor: C.accentInk },
});

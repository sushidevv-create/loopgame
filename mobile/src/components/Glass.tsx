import { BlurView } from 'expo-blur';
import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useReduceTransparency } from '../hooks/useReduceTransparency';
import { C, SCHEME } from '../lib/theme';

/**
 * A translucent control surface that floats over the map or a list (tab bar, ride sheet).
 * Blur is for controls only, never for content. Solid when Reduce Transparency is on.
 */
export function Glass({ children, style }: { children?: ReactNode; style?: StyleProp<ViewStyle> }) {
  const solid = useReduceTransparency();
  if (solid) return <View style={[st.base, { backgroundColor: C.panel }, style]}>{children}</View>;
  return (
    <View style={[st.base, style]}>
      <BlurView intensity={40} tint={SCHEME === 'light' ? 'light' : 'dark'} style={StyleSheet.absoluteFill} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: C.glass }]} />
      {children}
    </View>
  );
}

const st = StyleSheet.create({
  base: { overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: C.glassEdge },
});

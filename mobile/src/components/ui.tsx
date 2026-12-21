import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { C, F, T } from '../lib/theme';
import { AlertIcon, CheckIcon } from './Icons';

type TP = { children: ReactNode; style?: StyleProp<TextStyle>; numberOfLines?: number };

export const Display = ({ children, style, numberOfLines }: TP) => (
  <Text numberOfLines={numberOfLines} style={[{ ...F.display, color: C.text }, style]}>
    {children}
  </Text>
);

export const Body = ({ children, style, numberOfLines }: TP) => (
  <Text numberOfLines={numberOfLines} style={[{ ...F.body, color: C.text, fontSize: T.body, lineHeight: 22 }, style]}>
    {children}
  </Text>
);

export const Muted = ({ children, style, numberOfLines }: TP) => (
  <Text numberOfLines={numberOfLines} style={[{ ...F.body, color: C.muted, fontSize: T.label, lineHeight: 18 }, style]}>
    {children}
  </Text>
);

export function Pill({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[s.pill, style]}>{children}</View>;
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[s.card, style]}>{children}</View>;
}

export function Dot({ color, size = 8 }: { color: string; size?: number }) {
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }} />;
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  icon,
  busy,
  disabled,
  style,
}: {
  label: string;
  onPress: () => void;
  /** record = lime, only for starting a ride. primary = white, for everything else. */
  variant?: 'record' | 'primary' | 'secondary' | 'danger';
  icon?: ReactNode;
  busy?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const filled = variant !== 'secondary';
  const ink = variant === 'record' ? C.accentInk : variant === 'danger' ? C.dangerInk : variant === 'primary' ? C.actionInk : C.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled || busy}
      style={({ pressed }) => [
        s.button,
        variant === 'record' ? s.buttonRecord : variant === 'danger' ? { backgroundColor: C.danger } : filled ? s.buttonPrimary : s.buttonSecondary,
        pressed && { opacity: 0.7 },
        disabled && { opacity: 0.4 },
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={ink} />
      ) : (
        <>
          {icon}
          <Text style={[s.buttonText, { color: ink }]}>{label}</Text>
        </>
      )}
    </Pressable>
  );
}

export function Toast({ title, detail, kind = 'good' }: { title: string; detail?: string; kind?: 'good' | 'warn' }) {
  const good = kind === 'good';
  return (
    <View style={[s.toast, !good && { backgroundColor: C.warnBg, borderColor: C.warnBorder }]}>
      <View style={[s.toastIcon, !good && { backgroundColor: C.warn }]}>
        {good ? <CheckIcon color={C.accentInk} /> : <AlertIcon color={C.warnInk} />}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ ...F.bodyBold, color: C.text, fontSize: T.body, lineHeight: 22 }}>{title}</Text>
        {detail ? <Text style={{ ...F.body, color: C.toastDetail, fontSize: T.label }}>{detail}</Text> : null}
      </View>
    </View>
  );
}

export const s = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: C.overlay,
    borderWidth: 1,
    borderColor: C.border,
  },
  card: {
    backgroundColor: C.overlay,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 20,
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  button: {
    height: 56,
    borderRadius: 28,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 16,
  },
  buttonRecord: { backgroundColor: C.accent, borderWidth: 1, borderColor: C.accentEdge },
  buttonPrimary: { backgroundColor: C.action },
  buttonSecondary: { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: C.borderStrong },
  buttonText: { ...F.bodyBold, fontSize: 17 },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 16,
    backgroundColor: C.toastBg,
    borderWidth: 1,
    borderColor: C.toastBorder,
  },
  toastIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: C.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

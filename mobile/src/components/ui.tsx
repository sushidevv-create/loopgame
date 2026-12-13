import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { C, F } from '../lib/theme';
import { AlertIcon, CheckIcon } from './Icons';

type TP = { children: ReactNode; style?: StyleProp<TextStyle>; numberOfLines?: number };

export const Display = ({ children, style, numberOfLines }: TP) => (
  <Text numberOfLines={numberOfLines} style={[{ fontFamily: F.display, color: C.text }, style]}>
    {children}
  </Text>
);

export const Body = ({ children, style, numberOfLines }: TP) => (
  <Text numberOfLines={numberOfLines} style={[{ fontFamily: F.body, color: C.text, fontSize: 15, lineHeight: 21 }, style]}>
    {children}
  </Text>
);

export const Muted = ({ children, style, numberOfLines }: TP) => (
  <Text numberOfLines={numberOfLines} style={[{ fontFamily: F.body, color: C.muted, fontSize: 13, lineHeight: 18 }, style]}>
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
  variant?: 'primary' | 'secondary';
  icon?: ReactNode;
  busy?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const primary = variant === 'primary';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled || busy}
      style={({ pressed }) => [
        s.button,
        primary ? s.buttonPrimary : s.buttonSecondary,
        (pressed || disabled) && { opacity: 0.7 },
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={primary ? C.accentInk : C.text} />
      ) : (
        <>
          {icon}
          <Text style={[s.buttonText, { color: primary ? C.accentInk : C.text }]}>{label}</Text>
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
        {good ? <CheckIcon color={C.accentInk} /> : <AlertIcon color={C.accentInk} />}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: F.display, color: C.text, fontSize: 17 }}>{title}</Text>
        {detail ? <Text style={{ fontFamily: F.body, color: C.textSoft, fontSize: 13 }}>{detail}</Text> : null}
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
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  button: {
    height: 56,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 16,
  },
  buttonPrimary: { backgroundColor: C.accent },
  buttonSecondary: { backgroundColor: C.panel, borderWidth: 1.5, borderColor: C.text },
  buttonText: { fontFamily: F.display, fontSize: 19, letterSpacing: 0.2 },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: C.toastBg,
    borderWidth: 1.5,
    borderColor: C.toastBorder,
  },
  toastIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: C.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

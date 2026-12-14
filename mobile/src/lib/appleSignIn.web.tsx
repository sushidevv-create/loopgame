import type { StyleProp, ViewStyle } from 'react-native';

// The website uses Google or email; Sign in with Apple is offered in the iPhone app only.
export async function appleSignInAvailable(): Promise<boolean> {
  return false;
}

export async function signInWithApple(): Promise<boolean> {
  return false;
}

export function AppleButton(_props: { onPress: () => void; style?: StyleProp<ViewStyle> }) {
  return null;
}

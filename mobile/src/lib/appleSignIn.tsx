// Sign in with Apple (iPhone only). Apple checks it's you; Supabase turns Apple's token into a LOOP session.
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import { Platform, type StyleProp, type ViewStyle } from 'react-native';
import { supabase } from './supabase';

/** True on iPhones that support Sign in with Apple. */
export async function appleSignInAvailable(): Promise<boolean> {
  if (Platform.OS !== 'ios') return false;
  return AppleAuthentication.isAvailableAsync().catch(() => false);
}

/** Returns false if the player cancelled. */
export async function signInWithApple(): Promise<boolean> {
  // Apple gets the hashed nonce, Supabase the raw one, so a stolen token can't be replayed.
  const rawNonce = Crypto.randomUUID();
  const hashed = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);
  let credential: AppleAuthentication.AppleAuthenticationCredential;
  try {
    credential = await AppleAuthentication.signInAsync({
      requestedScopes: [AppleAuthentication.AppleAuthenticationScope.EMAIL],
      nonce: hashed,
    });
  } catch (e) {
    if ((e as { code?: string }).code === 'ERR_REQUEST_CANCELED') return false;
    throw e;
  }
  if (!credential.identityToken) throw new Error('Apple didn’t send a sign-in token. Try again.');
  const { error } = await supabase.auth.signInWithIdToken({ provider: 'apple', token: credential.identityToken, nonce: rawNonce });
  if (error) throw new Error(error.message);
  return true;
}

/** Apple's own button, as App Review expects. */
export function AppleButton({ onPress, style }: { onPress: () => void; style?: StyleProp<ViewStyle> }) {
  return (
    <AppleAuthentication.AppleAuthenticationButton
      buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
      buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE}
      cornerRadius={28}
      onPress={onPress}
      style={[{ height: 56, alignSelf: 'stretch' }, style]}
    />
  );
}

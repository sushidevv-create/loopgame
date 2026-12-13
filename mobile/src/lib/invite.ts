import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Clipboard from 'expo-clipboard';
import { Platform, Share } from 'react-native';

const PENDING = 'loop.pendingInvite';

/** An invite code opened before the rider was signed in / set up; used once they are. */
export const savePendingInvite = (code: string) => AsyncStorage.setItem(PENDING, code.trim().toLowerCase());
export const getPendingInvite = () => AsyncStorage.getItem(PENDING);
export const clearPendingInvite = () => AsyncStorage.removeItem(PENDING);

/** Base address of the website, used in invite links. */
export function siteUrl(): string {
  if (Platform.OS === 'web' && typeof window !== 'undefined') return window.location.origin;
  return (process.env.EXPO_PUBLIC_SITE_URL ?? '').replace(/\/$/, '');
}

export const inviteUrl = (code: string) => `${siteUrl()}/join/${code}`;

/** Opens the phone's share sheet, or copies the link where sharing isn't available. */
export async function shareInvite(clubName: string, code: string): Promise<'shared' | 'copied'> {
  const url = inviteUrl(code);
  const text = `Join ${clubName} on LOOP — ride loops, capture the map: ${url}`;
  if (Platform.OS === 'web') {
    const nav = typeof navigator !== 'undefined' ? navigator : undefined;
    if (nav?.share) {
      try {
        await nav.share({ title: `Join ${clubName} on LOOP`, text: `Join ${clubName} on LOOP — ride loops, capture the map.`, url });
        return 'shared';
      } catch {
        // cancelled or not allowed: fall back to copying
      }
    }
    await Clipboard.setStringAsync(url);
    return 'copied';
  }
  await Share.share({ message: text });
  return 'shared';
}

export async function copyInvite(code: string) {
  await Clipboard.setStringAsync(inviteUrl(code));
}

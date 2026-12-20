// A player's picture: their photo if they've added one, otherwise their first letter on their colour.
import { useEffect, useState } from 'react';
import { Image, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { avatarUrl, getAvatars } from '../lib/api';
import { C, F } from '../lib/theme';

// Photo paths are looked up in batches (one request for everyone on a screen) and kept for the visit.
const known = new Map<string, string | null>();
const listeners = new Map<string, Set<() => void>>();
let queue = new Set<string>();
let timer: ReturnType<typeof setTimeout> | null = null;

function flush() {
  timer = null;
  const ids = [...queue];
  queue = new Set();
  getAvatars(ids)
    .then((found) => {
      for (const id of ids) {
        known.set(id, found[id] ?? null);
        listeners.get(id)?.forEach((f) => f());
      }
    })
    .catch(() => ids.forEach((id) => queue.delete(id)));
}

/** Call after you change your own photo, so every avatar on screen updates. */
export function setKnownAvatar(id: string, path: string | null) {
  known.set(id, path);
  listeners.get(id)?.forEach((f) => f());
}

function useAvatarPath(id: string | undefined) {
  const [, bump] = useState(0);
  useEffect(() => {
    if (!id) return;
    const on = () => bump((n) => n + 1);
    if (!listeners.has(id)) listeners.set(id, new Set());
    listeners.get(id)!.add(on);
    if (!known.has(id) && !queue.has(id)) {
      queue.add(id);
      timer ??= setTimeout(flush, 30);
    }
    return () => {
      listeners.get(id)?.delete(on);
    };
  }, [id]);
  return id ? (known.get(id) ?? null) : null;
}

type Props = { id?: string; name: string; color: string; size: number; style?: StyleProp<ViewStyle> };

export function Avatar({ id, name, color, size, style }: Props) {
  const path = useAvatarPath(id);
  const box = { width: size, height: size, borderRadius: size / 2 };
  if (path) {
    return <Image source={{ uri: avatarUrl(path) }} style={[box, { backgroundColor: color }, style as object]} accessibilityIgnoresInvertColors />;
  }
  return (
    <View style={[box, { backgroundColor: color, alignItems: 'center', justifyContent: 'center' }, style]}>
      <Text style={{ ...(size >= 64 ? F.display : F.bodyBold), fontSize: Math.round(size * (size >= 64 ? 0.45 : 0.43)), color: C.accentInk }}>
        {(name || '?').charAt(0).toUpperCase()}
      </Text>
    </View>
  );
}

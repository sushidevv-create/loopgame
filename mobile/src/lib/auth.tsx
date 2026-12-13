import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';
import { getProfile, type Profile } from './api';
import { FIRST_CAPTURE_KEY } from './flags';
import { DEMO, DEMO_ME } from './demo/flag';
import { supabase, isConfigured } from './supabase';

/** Demo mode has no sign-in: the player is always "signed in" on this phone. */
const DEMO_SESSION = { user: { id: DEMO_ME } } as unknown as Session;

type AuthState = {
  session: Session | null;
  profile: Profile | null;
  /** True until we know who is signed in and have their profile. */
  loading: boolean;
  /** Set when the profile couldn't be loaded (offline). */
  error: string | null;
  refreshProfile: () => Promise<void>;
  setProfile: (p: Profile) => void;
};

const AuthContext = createContext<AuthState>({
  session: null,
  profile: null,
  loading: true,
  error: null,
  refreshProfile: async () => {},
  setProfile: () => {},
});

type Loaded = { userId: string; profile: Profile | null; error: string | null };

async function fetchProfile(userId: string): Promise<Loaded> {
  try {
    // The profile row is created by a database trigger at sign-up; retry briefly in case it lags.
    let p: Profile | null = null;
    for (let i = 0; i < 3 && !p; i++) {
      p = await getProfile(userId);
      if (!p) await new Promise((r) => setTimeout(r, 600));
    }
    return { userId, profile: p, error: p ? null : 'Your rider profile is missing. Sign out and in again.' };
  } catch (e) {
    return { userId, profile: null, error: e instanceof Error ? e.message : String(e) };
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(DEMO ? DEMO_SESSION : null);
  const [sessionKnown, setSessionKnown] = useState(DEMO || !isConfigured);
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useEffect(() => {
    if (DEMO || !isConfigured) return;
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setSessionKnown(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      setSessionKnown(true);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const userId = session?.user.id ?? null;

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    fetchProfile(userId).then((l) => {
      if (!cancelled) setLoaded(l);
    });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const refreshProfile = useCallback(async () => {
    if (userId) setLoaded(await fetchProfile(userId));
  }, [userId]);

  const setProfile = useCallback(
    (p: Profile) => {
      if (userId) setLoaded({ userId, profile: p, error: null });
    },
    [userId],
  );

  const current = loaded && loaded.userId === userId ? loaded : null;
  const loading = !sessionKnown || (!!userId && !current);

  return (
    <AuthContext.Provider
      value={{ session, profile: current?.profile ?? null, loading, error: current?.error ?? null, refreshProfile, setProfile }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
export const useUserId = () => useContext(AuthContext).session?.user.id ?? null;

/** Signs out — or, in demo mode, starts the demo over on this phone. */
export async function signOutOrReset() {
  if (!DEMO) {
    await supabase.auth.signOut();
    return;
  }
  const { resetDemo } = await import('./demo/backend');
  await resetDemo();
  await AsyncStorage.multiRemove([FIRST_CAPTURE_KEY]);
  if (Platform.OS === 'web' && typeof window !== 'undefined') window.location.replace('/');
}

/** Sends the rider to Google to sign in; they come back to the site already signed in. Web only for now. */
export async function signInWithGoogle() {
  const redirectTo = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin + '/' : undefined;
  const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo } });
  if (error) throw new Error(error.message);
}

/** Read once at start-up, before the router moves away from the address Google sent the rider back to. */
const returnedError = (() => {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search + '&' + window.location.hash.replace(/^#/, ''));
  const message = params.get('error_description') || params.get('error');
  if (!message) return null;
  window.history.replaceState(null, '', window.location.pathname);
  return message.replace(/\+/g, ' ');
})();
let errorTaken = false;

/** A sign-in that came back from Google with an error (e.g. the rider cancelled), shown once. */
export function takeSignInError(): string | null {
  if (errorTaken) return null;
  errorTaken = true;
  return returnedError;
}

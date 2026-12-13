import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';

/** False until the .env file has been filled in (see README). */
export const isConfigured = url.startsWith('https://') && key.length > 10;

export const supabase = createClient(isConfigured ? url : 'https://not-configured.supabase.co', isConfigured ? key : 'missing', {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    // Google sign-in returns to the website with a one-time code in the address; exchange it on load.
    detectSessionInUrl: Platform.OS === 'web',
    flowType: 'pkce',
  },
});

// Keep the session fresh only while the app is in the foreground.
AppState.addEventListener('change', (state) => {
  if (state === 'active') supabase.auth.startAutoRefresh();
  else supabase.auth.stopAutoRefresh();
});

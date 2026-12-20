import { useState } from 'react';
import { router } from 'expo-router';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Body, Button, Display, Muted } from '../components/ui';
import { supabase } from '../lib/supabase';
import { C, F, SCHEME } from '../lib/theme';

export default function Login() {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function sendCode() {
    setError(null);
    const e = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(e)) return setError('Enter a valid email address.');
    setBusy(true);
    const { error } = await supabase.auth.signInWithOtp({ email: e, options: { shouldCreateUser: true } });
    setBusy(false);
    if (error) return setError(error.message);
    setStep('code');
  }

  async function verify() {
    setError(null);
    setBusy(true);
    const { error } = await supabase.auth.verifyOtp({ email: email.trim().toLowerCase(), token: code.trim(), type: 'email' });
    setBusy(false);
    if (error) setError(error.message);
    // On success the auth listener swaps to the map automatically.
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={st.wrap}>
        <View style={{ gap: 8 }}>
          <Display style={{ fontSize: 44, letterSpacing: -1 }}>
            LOOP<Text style={{ color: SCHEME === 'light' ? C.accentText : C.accent }}>.</Text>
          </Display>
          <Body style={{ color: C.textSoft, fontSize: 17 }}>Walk loops. Capture the map. Hold it till midnight.</Body>
          {router.canGoBack() ? (
            <Pressable accessibilityRole="button" onPress={() => router.back()} style={{ paddingVertical: 8 }}>
              <Muted style={{ fontSize: 17 }}>← Back</Muted>
            </Pressable>
          ) : null}
        </View>

        <View style={{ gap: 12 }}>
          {step === 'email' ? (
            <>
              <Muted>Sign in with your email — we’ll send you a 6-digit code.</Muted>
              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder="you@example.com"
                placeholderTextColor={C.muted}
                autoCapitalize="none"
                autoComplete="email"
                keyboardType="email-address"
                style={st.input}
                accessibilityLabel="Email"
                onSubmitEditing={sendCode}
              />
              <Button label="Send code" onPress={sendCode} busy={busy} />
            </>
          ) : (
            <>
              <Muted>Enter the code we sent to {email.trim()}.</Muted>
              <TextInput
                value={code}
                onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, 6))}
                placeholder="123456"
                placeholderTextColor={C.muted}
                keyboardType="number-pad"
                autoComplete="one-time-code"
                style={[st.input, { ...F.display, letterSpacing: 8, fontSize: 24 }]}
                accessibilityLabel="Code"
                onSubmitEditing={verify}
              />
              <Button label="Sign in" onPress={verify} busy={busy} disabled={code.length < 6} />
              <Button label="Use another email" variant="secondary" onPress={() => setStep('email')} />
            </>
          )}
          {error ? <Body style={{ color: C.danger }}>{error}</Body> : null}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  wrap: { flex: 1, padding: 24, justifyContent: 'space-between', paddingVertical: 48, maxWidth: 520, width: '100%', alignSelf: 'center' },
  input: {
    height: 56,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.panel,
    color: C.text,
    paddingHorizontal: 16,
    ...F.bodyMedium,
    fontSize: 17,
  },
});

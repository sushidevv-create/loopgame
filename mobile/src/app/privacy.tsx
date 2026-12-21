// Privacy policy, readable before sign-in (the App Store links here).
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PageHeader } from '../components/PageHeader';
import { Body, Muted } from '../components/ui';
import { C, F } from '../lib/theme';

/** Where players can write about their data. */
export const PRIVACY_CONTACT = 'devwenn7@gmail.com';
const UPDATED = '20 December 2026';

const SECTIONS: { title: string; body: string[] }[] = [
  {
    title: 'What LOOP keeps',
    body: [
      'Your sign-in: your email address, or the private relay address Apple gives us if you sign in with Apple.',
      'Your profile: the name and colour you pick, your photo if you add one, the year you were born, whether your profile is private, and how much of your walks you hide.',
      'Your walks: the GPS points recorded while a walk is running, and the hexagons, distance and time that come from them. On iPhone, also your step count during the walk (unless you turn the step check off), used only to tell walking from riding a bus or car.',
      'Your people: who you follow, who follows you, who you blocked and any reports you send.',
      'Feedback you send from the app.',
    ],
  },
  {
    title: 'What other players see',
    body: [
      'Your name, colour and photo (if you add one), on the map, leaderboards and search. Photos are shrunk and re-saved on your phone first, which removes any location stored inside them.',
      'The hexagons you hold today, on the map. Others see the ones you take once your walk ends, never while you’re walking.',
      'If your profile is private (the default), only followers you approve see your walks. If it’s public, anyone signed in can.',
      'On activity cards, others see a simplified shape of a walk. Your full GPS trace is only shown to you.',
      'You choose how much of the start and end of each walk to hide (200 m unless you change it, up to 5 km, in You → Stats). Others don’t see that part of the walk, or your hexagons there.',
    ],
  },
  {
    title: 'What LOOP doesn’t do',
    body: [
      'No ads and no ad tracking.',
      'We don’t sell your data or share it with anyone to market to you.',
      'Location is only used while a walk is running. LOOP never shows where a player is right now.',
    ],
  },
  {
    title: 'Who stores it',
    body: [
      'Supabase stores the database and photos and handles sign-in. Vercel hosts the website. They process data only to run LOOP.',
      'Photos are stored at a hard-to-guess web address. LOOP only shows them to signed-in players, but anyone given that exact address could open it.',
      'Google or Apple handle sign-in if you choose them, under their own privacy policies.',
    ],
  },
  {
    title: 'Age',
    body: ['LOOP is for people 13 and older. If you’re under 18, your profile starts private.'],
  },
  {
    title: 'Your choices',
    body: [
      'Change your name, colour, photo, privacy and hiding distance any time in You.',
      'Block or report any player from their profile.',
      'Delete your account in You → Stats → Delete account. That removes your profile, walks, hexes, follows and points for good. Reports you sent are kept without your name, so we can still act on them.',
    ],
  },
];

export default function Privacy() {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      <PageHeader title="Privacy" />
      <ScrollView contentContainerStyle={st.wrap}>
        <Muted>Last updated {UPDATED}</Muted>
        {SECTIONS.map((s) => (
          <View key={s.title} style={{ gap: 8 }}>
            <Text style={st.h} accessibilityRole="header">
              {s.title}
            </Text>
            {s.body.map((b) => (
              <Body key={b} style={{ color: C.textSoft }}>
                {b}
              </Body>
            ))}
          </View>
        ))}
        <View style={{ gap: 8 }}>
          <Text style={st.h} accessibilityRole="header">
            Questions
          </Text>
          <Body style={{ color: C.textSoft }}>Email {PRIVACY_CONTACT}.</Body>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  wrap: { padding: 24, gap: 22, maxWidth: 640, width: '100%', alignSelf: 'center', paddingBottom: 60 },
  h: { ...F.bodyBold, fontSize: 19, color: C.text },
});

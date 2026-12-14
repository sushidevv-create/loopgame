import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Sport } from '../lib/api.types';
import { SPORT_LABEL, useSport } from '../lib/sport';
import { C, F } from '../lib/theme';
import { BikeIcon, FootIcon } from './Icons';

/** Bike / On foot: two separate games, each with its own map and leaderboards. */
export function SportSwitch({ compact = false }: { compact?: boolean }) {
  const { sport, setSport } = useSport();
  return (
    <View style={st.wrap} accessibilityRole="tablist">
      {(['bike', 'foot'] as Sport[]).map((s) => {
        const on = s === sport;
        const color = on ? C.accentInk : C.textSoft;
        return (
          <Pressable
            key={s}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${SPORT_LABEL[s]} map`}
            onPress={() => setSport(s)}
            style={[st.item, compact && st.compact, on && st.on]}
          >
            {s === 'bike' ? <BikeIcon size={18} color={color} /> : <FootIcon size={18} color={color} />}
            <Text style={[st.label, { color }]}>{SPORT_LABEL[s]}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { flexDirection: 'row', backgroundColor: C.overlay, borderRadius: 999, borderWidth: 1, borderColor: C.border, padding: 3, alignSelf: 'flex-start' },
  item: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, minHeight: 44, borderRadius: 999 },
  compact: { minHeight: 44, paddingHorizontal: 12 },
  on: { backgroundColor: C.action },
  label: { fontFamily: F.bodySemi, fontSize: 17 },
});

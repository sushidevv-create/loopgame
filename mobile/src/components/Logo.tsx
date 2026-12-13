import { Text, View } from 'react-native';
import Svg, { Polygon } from 'react-native-svg';
import { C, F } from '../lib/theme';

/** LOOP's mark: the word, followed by the orienteering start triangle in course magenta. */
export function Logo({ size = 26 }: { size?: number }) {
  const t = size * 0.62;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: size * 0.18 }} accessibilityRole="header" accessibilityLabel="LOOP">
      <Text style={{ fontFamily: F.display, fontSize: size, color: C.text, letterSpacing: size * 0.02, lineHeight: size * 1.05 }}>LOOP</Text>
      <Svg width={t} height={t} viewBox="0 0 20 20">
        <Polygon points="10,2 18.5,17 1.5,17" fill="none" stroke={C.accent} strokeWidth={3} strokeLinejoin="round" />
      </Svg>
    </View>
  );
}

// Placeholder for the Record tab: the tab button opens /record instead of showing this screen.
import { Redirect } from 'expo-router';

export default function StartTab() {
  return <Redirect href="/record" />;
}

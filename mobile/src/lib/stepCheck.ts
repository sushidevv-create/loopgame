// The step check setting (iPhone): on unless the player turns it off, e.g. if they use a wheelchair.
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'loop.stepCheck';

export async function stepCheckOn(): Promise<boolean> {
  return (await AsyncStorage.getItem(KEY).catch(() => null)) !== 'off';
}

export async function setStepCheck(on: boolean) {
  await AsyncStorage.setItem(KEY, on ? 'on' : 'off');
}

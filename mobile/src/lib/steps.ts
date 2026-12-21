// Step counting during a walk (iPhone). The server uses it to tell walking from a slow bus or car,
// and to count you again quickly after you get off. Without it, walks use speed only.
// iOS keeps counting with the phone locked, and getStepCountAsync reads that history, so it works
// in the background too. Android stops counting in the background, so it isn't used there yet.
import { Platform } from 'react-native';
import { Pedometer } from 'expo-sensors';
import { stepCheckOn } from './stepCheck';

export type StepCounter = {
  /** Steps since the walk started, or null if the phone can't say right now. */
  read: () => Promise<number | null>;
};

export async function startStepCounter(): Promise<StepCounter | null> {
  if (Platform.OS !== 'ios' || !(await stepCheckOn())) return null;
  try {
    if (!(await Pedometer.isAvailableAsync())) return null;
    if (!(await Pedometer.requestPermissionsAsync()).granted) return null;
  } catch {
    return null;
  }
  const start = new Date();
  return {
    read: async () => {
      try {
        return (await Pedometer.getStepCountAsync(start, new Date())).steps;
      } catch {
        return null;
      }
    },
  };
}

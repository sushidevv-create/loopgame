// Browsers can't count steps: walks on the website use speed only.
export type StepCounter = {
  read: () => Promise<number | null>;
};

export async function startStepCounter(): Promise<StepCounter | null> {
  return null;
}

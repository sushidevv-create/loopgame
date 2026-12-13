// "Add to Home Screen" only applies to the website. The phone apps are already installed.
export type InstallState = 'installed' | 'prompt' | 'ios' | 'manual' | 'unsupported';

export const installState = (): InstallState => 'installed';
export const promptInstall = async (): Promise<boolean> => false;
export const onInstallChange = (_fn: () => void): (() => void) => () => {};

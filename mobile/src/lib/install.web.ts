// "Add to Home Screen": lets riders install LOOP like an app (own icon, full screen, no browser bar).
//  - Android Chrome / Edge / Samsung: the browser offers an install prompt we can trigger from a button.
//  - iPhone / iPad: no prompt exists; we show the two taps (Share → Add to Home Screen).
//  - Elsewhere: point to the browser menu.
export type InstallState = 'installed' | 'prompt' | 'ios' | 'manual' | 'unsupported';

type PromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };

let deferred: PromptEvent | null = null;
let justInstalled = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());

// Registered when the app loads: the browser fires this once, early.
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // keep the browser's own mini-bar quiet; we offer a clear button instead
    deferred = e as PromptEvent;
    emit();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    justInstalled = true;
    emit();
  });
}

function standalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return window.matchMedia?.('(display-mode: standalone)').matches || nav.standalone === true;
}

const isIOS = () =>
  typeof navigator !== 'undefined' &&
  (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
const isMobile = () => typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);

export function installState(): InstallState {
  if (standalone() || justInstalled) return 'installed';
  if (deferred) return 'prompt';
  if (isIOS()) return 'ios';
  return isMobile() ? 'manual' : 'unsupported';
}

/** Shows the browser's install dialog. True if the rider accepted. */
export async function promptInstall(): Promise<boolean> {
  const e = deferred;
  if (!e) return false;
  deferred = null; // a prompt can only be used once
  await e.prompt();
  const { outcome } = await e.userChoice;
  emit();
  return outcome === 'accepted';
}

export function onInstallChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

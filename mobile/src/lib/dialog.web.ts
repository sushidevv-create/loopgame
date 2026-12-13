// React Native's Alert does nothing in a browser, so use the browser's own dialogs.

export function notify(title: string, message?: string) {
  window.alert(message ? `${title}\n\n${message}` : title);
}

export async function confirm(title: string, message: string, _okLabel = 'OK', _destructive = false): Promise<boolean> {
  return window.confirm(`${title}\n\n${message}`);
}

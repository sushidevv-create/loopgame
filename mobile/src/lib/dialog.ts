import { Alert } from 'react-native';

/** Simple message box (native). See dialog.web.ts for the browser version. */
export function notify(title: string, message?: string) {
  Alert.alert(title, message);
}

/** Yes/no question (native). Resolves true when the rider confirms. */
export function confirm(title: string, message: string, okLabel = 'OK', destructive = false): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(
      title,
      message,
      [
        { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
        { text: okLabel, style: destructive ? 'destructive' : 'default', onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}

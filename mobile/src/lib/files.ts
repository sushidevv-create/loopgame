import type { DocumentPickerAsset } from 'expo-document-picker';
import { File } from 'expo-file-system';
import { toBase64 } from './base64';

/** Reads a picked file as text (native). See files.web.ts. */
export function readPickedText(asset: DocumentPickerAsset): Promise<string> {
  return new File(asset.uri).text();
}

export async function readPickedBase64(asset: DocumentPickerAsset): Promise<string> {
  return toBase64(new Uint8Array(await new File(asset.uri).arrayBuffer()));
}

import type { DocumentPickerAsset } from 'expo-document-picker';
import { toBase64 } from './base64';

export async function readPickedText(asset: DocumentPickerAsset): Promise<string> {
  if (asset.file) return asset.file.text();
  return (await fetch(asset.uri)).text();
}

export async function readPickedBase64(asset: DocumentPickerAsset): Promise<string> {
  const buf = asset.file ? await asset.file.arrayBuffer() : await (await fetch(asset.uri)).arrayBuffer();
  return toBase64(new Uint8Array(buf));
}

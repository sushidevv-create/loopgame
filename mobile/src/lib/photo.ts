// Choosing a profile photo: pick from the library, crop to a square, shrink to 512 px and re-save as
// JPEG. Re-saving drops everything stored inside the original photo, including where it was taken.
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

export type PickedPhoto = { base64: string; uri: string };

/** Null if the player cancelled. */
export async function pickProfilePhoto(): Promise<PickedPhoto | null> {
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 1 });
  if (res.canceled || !res.assets?.length) return null;
  const a = res.assets[0];
  const side = Math.min(a.width || 512, a.height || 512);
  let ctx = ImageManipulator.manipulate(a.uri);
  if (a.width && a.height && a.width !== a.height) {
    ctx = ctx.crop({ originX: Math.floor((a.width - side) / 2), originY: Math.floor((a.height - side) / 2), width: side, height: side });
  }
  const img = await ctx.resize({ width: 512, height: 512 }).renderAsync();
  const saved = await img.saveAsync({ format: SaveFormat.JPEG, compress: 0.8, base64: true });
  if (!saved.base64) throw new Error('Couldn’t read that photo. Try another one.');
  return { base64: saved.base64, uri: saved.uri };
}

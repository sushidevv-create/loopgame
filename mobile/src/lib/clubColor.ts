import { PALETTE } from './theme';

/** A steady colour per club (from its id), for cover strips and badges. */
export function clubColor(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length].hex;
}

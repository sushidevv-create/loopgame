export type LatLng = { latitude: number; longitude: number };

/** Visible map area, same shape as react-native-maps' Region. */
export type MapRegion = { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number };

export const WORLD: MapRegion = { latitude: 30, longitude: 0, latitudeDelta: 100, longitudeDelta: 100 };

export const regionAround = (p: LatLng, delta = 0.03): MapRegion => ({ ...p, latitudeDelta: delta, longitudeDelta: delta });

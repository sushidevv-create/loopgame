// Dark Google Maps style (Android). iOS uses Apple Maps' own dark mode.
export const DARK_MAP_STYLE = [
  { elementType: 'geometry', stylers: [{ color: '#12151b' }] },
  { elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#8a93a0' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#0e1116' }] },
  { featureType: 'poi', stylers: [{ visibility: 'off' }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#1c222c' }] },
  { featureType: 'road', elementType: 'geometry.stroke', stylers: [{ color: '#0e1116' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#262c36' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#15304a' }] },
  { featureType: 'landscape.natural', elementType: 'geometry', stylers: [{ color: '#141a14' }] },
];

// Pale "map paper" Google Maps style (Android), so territory colours and the magenta course stand out.
// iOS uses Apple Maps in light mode.
export const PAPER_MAP_STYLE = [
  { elementType: 'geometry', stylers: [{ color: '#eef1ea' }] },
  { elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#5b6876' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#f8faf6' }] },
  { featureType: 'poi', stylers: [{ visibility: 'off' }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#ffffff' }] },
  { featureType: 'road', elementType: 'geometry.stroke', stylers: [{ color: '#d6dbd2' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#f3f0e6' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#c7dcec' }] },
  { featureType: 'landscape.natural', elementType: 'geometry', stylers: [{ color: '#e4ecdc' }] },
];

import type { ColorValue } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

type P = { size?: number; color?: ColorValue; strokeWidth?: number };

const base = (size: number, color: ColorValue, sw: number) => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none' as const,
  stroke: color,
  strokeWidth: sw,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
});

export const MapIcon = ({ size = 22, color = '#fff', strokeWidth = 2 }: P) => (
  <Svg {...base(size, color, strokeWidth)}>
    <Path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2z" />
    <Path d="M9 4v14M15 6v14" />
  </Svg>
);

export const TrophyIcon = ({ size = 22, color = '#fff', strokeWidth = 2 }: P) => (
  <Svg {...base(size, color, strokeWidth)}>
    <Path d="M8 21h8M12 17v4M7 4h10v4a5 5 0 0 1-10 0V4z" />
    <Path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3" />
  </Svg>
);

export const UserIcon = ({ size = 22, color = '#fff', strokeWidth = 2 }: P) => (
  <Svg {...base(size, color, strokeWidth)}>
    <Circle cx={12} cy={8} r={4} />
    <Path d="M4 21c0-4 4-6 8-6s8 2 8 6" />
  </Svg>
);

export const BikeIcon = ({ size = 24, color = '#fff', strokeWidth = 2 }: P) => (
  <Svg {...base(size, color, strokeWidth)}>
    <Circle cx={5.5} cy={17} r={3.5} />
    <Circle cx={18.5} cy={17} r={3.5} />
    <Path d="M5.5 17 9 9h6l3.5 8M9 9 7.5 6H5M15 9l-3.5 8" />
  </Svg>
);

/** A runner: the on-foot game (running and walking). */
export const FootIcon = ({ size = 24, color = '#fff', strokeWidth = 2 }: P) => (
  <Svg {...base(size, color, strokeWidth)}>
    <Circle cx={15} cy={4} r={2} />
    <Path d="M13.5 7.5 11 13M8 10l4-2 4 3M11 13l3 3-1 5M11 13l-3 4H5" />
  </Svg>
);

/** iPhone's Share symbol: a box with an arrow up. */
export const ShareIcon = ({ size = 18, color = '#fff', strokeWidth = 2 }: P) => (
  <Svg {...base(size, color, strokeWidth)}>
    <Path d="M12 3v12M8 7l4-4 4 4" />
    <Path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" />
  </Svg>
);

export const CloseIcon = ({ size = 18, color = '#fff', strokeWidth = 2 }: P) => (
  <Svg {...base(size, color, strokeWidth)}>
    <Path d="M6 6l12 12M18 6 6 18" />
  </Svg>
);

export const ClockIcon = ({ size = 14, color = '#fff', strokeWidth = 2 }: P) => (
  <Svg {...base(size, color, strokeWidth)}>
    <Circle cx={12} cy={13} r={8} />
    <Path d="M12 9v4l2 2M9 2h6" />
  </Svg>
);

export const CheckIcon = ({ size = 18, color = '#fff', strokeWidth = 3 }: P) => (
  <Svg {...base(size, color, strokeWidth)}>
    <Path d="M5 12l5 5 9-10" />
  </Svg>
);

export const UploadIcon = ({ size = 18, color = '#fff', strokeWidth = 2 }: P) => (
  <Svg {...base(size, color, strokeWidth)}>
    <Path d="M12 16V4M7 9l5-5 5 5M4 20h16" />
  </Svg>
);

export const AlertIcon = ({ size = 18, color = '#fff', strokeWidth = 2.5 }: P) => (
  <Svg {...base(size, color, strokeWidth)}>
    <Path d="M12 8v5M12 17h.01" />
    <Circle cx={12} cy={12} r={9} />
  </Svg>
);

export const LocateIcon = ({ size = 20, color = '#fff', strokeWidth = 2 }: P) => (
  <Svg {...base(size, color, strokeWidth)}>
    <Circle cx={12} cy={12} r={4} />
    <Path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
  </Svg>
);

export const HomeIcon = ({ size = 22, color = '#fff', strokeWidth = 2 }: P) => (
  <Svg {...base(size, color, strokeWidth)}>
    <Path d="M3 10.5 12 3l9 7.5" />
    <Path d="M5 9.5V21h5v-6h4v6h5V9.5" />
  </Svg>
);

export const UsersIcon = ({ size = 22, color = '#fff', strokeWidth = 2 }: P) => (
  <Svg {...base(size, color, strokeWidth)}>
    <Circle cx="9" cy="8" r="3.5" />
    <Path d="M2.5 20c.6-3.4 3.2-5.5 6.5-5.5s5.9 2.1 6.5 5.5" />
    <Path d="M16 4.8a3.5 3.5 0 0 1 0 6.4" />
    <Path d="M18 14.8c1.9.7 3.2 2.5 3.5 5.2" />
  </Svg>
);

export const SearchIcon = ({ size = 22, color = '#fff', strokeWidth = 2 }: P) => (
  <Svg {...base(size, color, strokeWidth)}>
    <Circle cx={11} cy={11} r={7} />
    <Path d="m20 20-3.5-3.5" />
  </Svg>
);

export const BackIcon = ({ size = 22, color = '#fff', strokeWidth = 2 }: P) => (
  <Svg {...base(size, color, strokeWidth)}>
    <Path d="M19 12H5M11 18l-6-6 6-6" />
  </Svg>
);

export const LockIcon = ({ size = 16, color = '#fff', strokeWidth = 2 }: P) => (
  <Svg {...base(size, color, strokeWidth)}>
    <Path d="M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4" />
  </Svg>
);

export const UserPlusIcon = ({ size = 18, color = '#fff', strokeWidth = 2 }: P) => (
  <Svg {...base(size, color, strokeWidth)}>
    <Circle cx={9} cy={8} r={4} />
    <Path d="M2 21c0-4 3-6 7-6s7 2 7 6M19 8v6M16 11h6" />
  </Svg>
);

export const SpeedIcon = ({ size = 14, color = '#fff', strokeWidth = 2 }: P) => (
  <Svg {...base(size, color, strokeWidth)}>
    <Path d="M12 14l4-4M3.5 17a9 9 0 1 1 17 0" />
  </Svg>
);

export const HexIcon = ({ size = 14, color = '#fff', strokeWidth = 2 }: P) => (
  <Svg {...base(size, color, strokeWidth)}>
    <Path d="M12 2.5 20.5 7.3v9.4L12 21.5l-8.5-4.8V7.3z" />
  </Svg>
);

export const MoreIcon = ({ size = 22, color = '#fff', strokeWidth = 2 }: P) => (
  <Svg {...base(size, color, strokeWidth)}>
    <Circle cx={5} cy={12} r={1.4} />
    <Circle cx={12} cy={12} r={1.4} />
    <Circle cx={19} cy={12} r={1.4} />
  </Svg>
);

export const FlagIcon = ({ size = 22, color = '#fff', strokeWidth = 2 }: P) => (
  <Svg {...base(size, color, strokeWidth)}>
    <Path d="M5 21V4h11l-2 4 2 4H5" />
  </Svg>
);

export const BlockIcon = ({ size = 22, color = '#fff', strokeWidth = 2 }: P) => (
  <Svg {...base(size, color, strokeWidth)}>
    <Circle cx={12} cy={12} r={9} />
    <Path d="M5.6 5.6l12.8 12.8" />
  </Svg>
);

export const CameraIcon = ({ size = 18, color = '#fff', strokeWidth = 2 }: P) => (
  <Svg {...base(size, color, strokeWidth)}>
    <Path d="M4 8h3l2-3h6l2 3h3v11H4z" />
    <Circle cx={12} cy={13} r={3.5} />
  </Svg>
);

export const ChevronIcon = ({ size = 18, color = '#fff', strokeWidth = 2 }: P) => (
  <Svg {...base(size, color, strokeWidth)}>
    <Path d="m9 5 7 7-7 7" />
  </Svg>
);

export const PauseIcon = ({ size = 18, color = '#fff' }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path d="M6 4h4v16H6zM14 4h4v16h-4z" fill={color} />
  </Svg>
);

export const PlayIcon = ({ size = 18, color = '#fff' }: P) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path d="M7 4v16l13-8z" fill={color} />
  </Svg>
);

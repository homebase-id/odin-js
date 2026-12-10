// Curated backdrop images, served from public/cards/wallpapers (sources and licences in its manifest.json).
// average is the whole image's mean colour; extreme its block (1/27 of the width) furthest towards the text:
// the lightest under white text, the darkest under black. Mirrored in chat-kmp CardWallpapers.kt.
export type Wallpaper = { id: string; tone: 'dark' | 'light'; average: string; extreme: string };

export const WALLPAPERS: readonly Wallpaper[] = [
  { id: 'pool', tone: 'dark', average: '#837F94', extreme: '#B1B0A8' },
  { id: 'ridge', tone: 'dark', average: '#988879', extreme: '#AEB0BF' },
  { id: 'summit', tone: 'dark', average: '#787C85', extreme: '#AEB1BB' },
  { id: 'concrete', tone: 'dark', average: '#97969A', extreme: '#B0B0B5' },
  { id: 'skatepark', tone: 'dark', average: '#6D6156', extreme: '#B2B3AC' },
  { id: 'bridge', tone: 'dark', average: '#07435D', extreme: '#568494' },
  { id: 'palms', tone: 'dark', average: '#697A5B', extreme: '#B2B4A3' },
  { id: 'fern', tone: 'dark', average: '#3A5653', extreme: '#B5B197' },
  { id: 'sunset', tone: 'dark', average: '#6C5870', extreme: '#C7AB86' },
  { id: 'waves', tone: 'dark', average: '#3C5560', extreme: '#B6ADB8' },
  { id: 'sky', tone: 'dark', average: '#884677', extreme: '#CEA7AA' },
  { id: 'clouds', tone: 'dark', average: '#5D6D86', extreme: '#B2B0AD' },
  { id: 'aurora', tone: 'dark', average: '#414F4B', extreme: '#8FBDA1' },
  { id: 'borealis', tone: 'dark', average: '#5F708D', extreme: '#A3BA84' },
  { id: 'dunes', tone: 'dark', average: '#684A28', extreme: '#9E7A4F' },
  { id: 'sand', tone: 'dark', average: '#6C5C57', extreme: '#BDACA1' },
  { id: 'grass', tone: 'dark', average: '#5D8C4F', extreme: '#A5B68B' },
  { id: 'paper', tone: 'light', average: '#E2E1DD', extreme: '#D4D3CF' },
  { id: 'pastel', tone: 'light', average: '#E3D9E1', extreme: '#EDCBC7' },
  { id: 'sage', tone: 'light', average: '#DCE4D3', extreme: '#CADBD1' },
  { id: 'ember', tone: 'dark', average: '#53226C', extreme: '#AB4B5B' },
  { id: 'lagoon', tone: 'dark', average: '#083E4E', extreme: '#0A6672' },
  { id: 'dusk', tone: 'dark', average: '#382155', extreme: '#883F69' },
  { id: 'noir', tone: 'dark', average: '#141618', extreme: '#27282F' },
];

export const wallpaperUrl = (id: string) => `/cards/wallpapers/${id}.webp`;

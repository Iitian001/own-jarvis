export type ThemeId = 'halcyon' | 'vigil' | 'crimson' | 'daylight';
/** Core palette in sRGB hex. UI tokens live in tokens.css under [data-theme]. */
export interface CoreTheme { bg: string; bg2: string; deep: string; mid: string; hot: string; alt: string; attn: string; fracture: number; ink: boolean; bloom: number }
export const THEMES: Record<ThemeId, CoreTheme> = {
  halcyon:  { bg: '#060b0d', bg2: '#0c1a1d', deep: '#0e5a60', mid: '#ee9a2a', hot: '#fff0cc', alt: '#2ab3ad', attn: '#ff5638', fracture: 0, ink: false, bloom: .5 },
  vigil:    { bg: '#07080b', bg2: '#11141b', deep: '#30405a', mid: '#a9bccd', hot: '#f6fbff', alt: '#59e0a7', attn: '#ff8a1f', fracture: 0, ink: false, bloom: .42 },
  crimson:  { bg: '#080304', bg2: '#190508', deep: '#5a0713', mid: '#ff1a16', hot: '#ffb48f', alt: '#a80d1c', attn: '#ffd23f', fracture: 1, ink: false, bloom: .55 },
  daylight: { bg: '#ecebe4', bg2: '#f7f6f1', deep: '#14363b', mid: '#5b8286', hot: '#0b2024', alt: '#c0692a', attn: '#c8321a', fracture: 0, ink: true, bloom: 0 },
};

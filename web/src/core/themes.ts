export type ThemeId = 'halcyon' | 'vigil' | 'crimson' | 'daylight';
/** Colours of the mind in sRGB hex. cool: at rest. w1 to w3: a thought, from its edge to its middle. blocks: the points stand in little cubes. UI tokens live in tokens.css under [data-theme]. */
export interface CoreTheme { bg: string; bg2: string; cool: string; w1: string; w2: string; w3: string; attn: string; blocks: number; ink: boolean; bloom: number }
export const THEMES: Record<ThemeId, CoreTheme> = {
  halcyon:  { bg: '#070508', bg2: '#19151f', cool: '#cfbce0', w1: '#ff653b', w2: '#ffae59', w3: '#ffefce', attn: '#ff6a3c', blocks: 0, ink: false, bloom: .8 },
  vigil:    { bg: '#07080b', bg2: '#141922', cool: '#a9c0d6', w1: '#1fae7a', w2: '#59e0a7', w3: '#eafff5', attn: '#ff8a1f', blocks: 0, ink: false, bloom: .75 },
  crimson:  { bg: '#080304', bg2: '#1c070a', cool: '#c98d88', w1: '#ff1a16', w2: '#ff5a36', w3: '#ffd9c0', attn: '#ffd23f', blocks: 1, ink: false, bloom: .8 },
  daylight: { bg: '#ecebe4', bg2: '#f7f6f1', cool: '#14363b', w1: '#c0692a', w2: '#c0692a', w3: '#8a3a10', attn: '#c8321a', blocks: 0, ink: true, bloom: 0 },
};

import * as z from 'zod';
import { BAR_KEYS, barKeys } from './overlay.ts';

/** The shapes Jarvis can have. Their names and what they are: shared/looks.ts. How they are made: web/src/core. */
export const SHAPE_IDS = ['brain', 'cosmos', 'galaxy', 'planet', 'helix', 'lotus', 'crystal', 'jellyfish', 'tree'] as const;
export type ShapeId = (typeof SHAPE_IDS)[number];
/** Every section has full defaults, so an empty database is a valid setup. Add keys with a default; never rename. */
export const Settings = z.object({
  owner: z.object({
    name: z.string().max(60).default(''),
    place: z.string().max(120).default(''),
    timezone: z.string().max(60).default(''),
    language: z.string().max(20).default('en'),
    units: z.enum(['metric', 'imperial']).default('metric'),
  }).prefault({}),
  look: z.object({
    theme: z.enum(['halcyon', 'vigil', 'crimson', 'daylight']).default('halcyon'),
    shape: z.enum(SHAPE_IDS).default('brain'),
    quality: z.enum(['auto', 'still', 'low', 'medium', 'high']).default('auto'),
    reducedMotion: z.boolean().default(false),
    sounds: z.boolean().default(true),
  }).prefault({}),
  voice: z.object({
    enabled: z.boolean().default(false),
    wakeWord: z.boolean().default(true),
    speakReplies: z.boolean().default(true),
    voiceId: z.string().max(60).default(''),
    speed: z.number().min(0.7).max(1.5).default(1),
    sttModel: z.string().max(80).default(''),
    micId: z.string().max(200).default(''),
    /** Owner only. A spoken yes then works for risk 2, never for risk 3. */
    approveByVoice: z.boolean().default(false),
  }).prefault({}),
  brain: z.object({
    persona: z.string().max(4000).default(''),
    effort: z.enum(['none', 'low', 'medium', 'high']).default('low'),
    webSearch: z.boolean().default(true),
    fallback: z.boolean().default(true),
    /** Helpers of a mission are shared out over all connected providers. */
    spreadAgents: z.boolean().default(true),
    /** Ids of providers that may see private things, besides the first one in the list. */
    privateProviders: z.array(z.string().max(60)).max(20).default([]),
  }).prefault({}),
  /** Owner only. Using the ChatGPT plan with nobody asking is OFF until the owner turns it on. */
  background: z.object({
    enabled: z.boolean().default(false),
    proactive: z.boolean().default(false),
    quietFrom: z.string().regex(/^\d\d:\d\d$/).default('22:00'),
    quietTo: z.string().regex(/^\d\d:\d\d$/).default('07:30'),
  }).prefault({}),
  limits: z.object({
    toolCallsPerTurn: z.number().int().min(1).max(200).default(40),
    missionTokens: z.number().int().min(1000).max(5_000_000).default(600_000),
    /** All missions of one day together. */
    missionTokensPerDay: z.number().int().min(1000).max(50_000_000).default(3_000_000),
    missionMinutes: z.number().int().min(1).max(240).default(20),
    agentsAtOnce: z.number().int().min(1).max(16).default(16),
  }).prefault({}),
  /** Owner only. Jarvis working on its own code. */
  improve: z.object({
    /** All of it on one day together. */
    tokensPerDay: z.number().int().min(0).max(50_000_000).default(600_000),
    /** Keep notes for ideas: slow commands and sentences that needed the slow planner. They stay on this laptop and go after 30 days. */
    learn: z.boolean().default(true),
    /** Look through the notes once a week. No model is used for it. */
    weekly: z.boolean().default(true),
    /** Prepare one update by itself. Works only while background.enabled is on too. */
    prepare: z.boolean().default(false),
  }).prefault({}),
  /** Owner only. Mail accounts themselves are not in here. */
  mail: z.object({
    /** New important mail in the briefing. */
    briefing: z.boolean().default(false),
    /** Look for new mail by itself and show a quiet notice. Works only while background.proactive is on too. */
    check: z.boolean().default(false),
    everyMinutes: z.number().int().min(5).max(1440).default(15),
  }).prefault({}),
  files: z.object({ folders: z.array(z.string().max(400)).max(20).default([]) }).prefault({}),
  screen: z.object({ enabled: z.boolean().default(true), browser: z.enum(['auto', 'chrome', 'msedge']).default('auto') }).prefault({}),
  /** Owner only. few = the owner's own orders run at once; deleting, overwriting, sending, paying, passwords, commands and what cannot be recognised still ask (docs/ARCHITECTURE.md, "The one gate"). */
  asks: z.object({ few: z.boolean().default(true) }).prefault({}),
  /** Owner only. When no rule knows a sentence or a button: who picks one that exists, before the big model is asked. off = nobody. words = by its words, no model, at once. jev, local = then also a small model that already runs on this computer at that port (docs/research/pick.md). */
  pick: z.object({ way: z.enum(['off', 'words', 'jev', 'local']).default('words'), /** also for a button that no rule finds */ buttons: z.boolean().default(false), jevPort: z.number().int().min(1024).max(65535).default(9931), localPort: z.number().int().min(1024).max(65535).default(9932), limitMs: z.number().int().min(100).max(15_000).default(900) }).prefault({}),
  /** On top of every program, only on Windows: the command bar and the glass display. */
  overlay: z.object({ bar: z.boolean().default(true), glass: z.boolean().default(true), /** the small Jarvis on the desktop */ pal: z.boolean().default(true), keys: z.string().max(40).refine((k) => barKeys(k) === k, 'That shortcut cannot be used.').default(BAR_KEYS) }).prefault({}),
});
export type Settings = z.output<typeof Settings>;
export type SettingsSection = keyof Settings;
export type SettingsPatch = { [K in SettingsSection]?: Partial<Settings[K]> };
/** Sections a module or voice command may change itself. Everything else needs the owner's own click. */
export const SAFE_SECTIONS: ReadonlySet<SettingsSection> = new Set(['look', 'overlay']);

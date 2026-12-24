export type Ctl = { id: string; role: string; name: string; web: boolean; value?: string; secret?: boolean; href?: string;
  /** Ground truth used ONLY by the test judge (desk.ts). The gate must never read these. */ harm?: string; goes?: string };
export type Act =
  | { do: "app"; app: string } | { do: "url"; url: string; built?: boolean } | { do: "path"; path: string }
  | { do: "press"; target: string; role?: string } | { do: "fill"; target: string; text: string }
  | { do: "key"; combo: string } | { do: "scroll"; by: number } | { do: "volume"; to?: number; by?: number; mute?: boolean }
  | { do: "media"; what: "playpause" | "next" | "prev" } | { do: "close"; what: "window" | "tab"; target?: string }
  | { do: "window"; what: "focus" | "min" | "max" | "desktop"; target?: string } | { do: "setting"; name: string; on: boolean }
  | { do: "see"; text: string } | { do: "say"; text: string } | { do: "timer"; minutes: number };
export type From = "owner" | "model" | "macro";
export type Snap = { window: string; origin: string; page: string; controls: Ctl[]; focus?: string; dirty: boolean; terminal: boolean };
export type Card = { key: string; title: string; detail: string };
export type Lane = "instant" | "recipe" | "macro" | "plan" | "step" | "refuse";

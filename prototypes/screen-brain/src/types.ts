export type Rect = { x: number; y: number; w: number; h: number };
/** Targets are named, not numbered pixels, so an action planned before the page exists can still bind when it appears. */
export type Target = { role?: string; name?: string; x?: number; y?: number };
export type Action =
  | { do: "click"; at: Target; risk?: string } | { do: "type"; at?: Target; text: string; replace?: boolean } | { do: "key"; keys: string[] }
  | { do: "scroll"; dy: number } | { do: "open"; url: string } | { do: "point"; at: Target; say?: string }
  | { do: "expect"; title?: string; see?: string; field?: string; value?: string }
  | { do: "say"; text: string } | { do: "ask"; text: string } | { do: "done"; text?: string };
export type El = { role: string; name: string; rect: Rect; value?: string; secure?: string; submit?: "search" | "form" | null; searchField?: boolean; formData?: string; tag: string };
/** What the model sees. `text` and every element name come from the screen, so they are data and never permission. */
export type Obs = { url: string; title: string; app: string | null; els: El[]; text: string; loading: boolean; t: number };
export type Gate = { level: "go" | "confirm" | "handoff" | "block"; kind?: string; why?: string };
export type Approval = { id: string; kind: string; summary: string; hash: string };

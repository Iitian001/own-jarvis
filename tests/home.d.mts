/** The owner's real places, as they were before the pretend home. */
export const real: { home: string; roots: string[]; shell: string[]; tmp: string; APPDATA: string; LOCALAPPDATA: string };
/** The pretend home of this test process; '' in the runner that only starts the test files. */
export const home: string;
export const problems: string[];
export function problem(text: string): void;
export function owners(p: string): string | undefined;
export function activate(): string;
export function ownPlaces(): string[];
export function listing(): Map<string, string>;
/** The surroundings of the owner, for the screen helper in a live test on the laptop. */
export function ownerEnv(): NodeJS.ProcessEnv;

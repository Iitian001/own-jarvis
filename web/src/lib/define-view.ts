import type { ComponentType } from 'react';
/** A tab on the desk. Default-export one from web/src/views/<name>/view.tsx and it appears by itself. */
export type View = { id: string; title: string; /** Lower comes first. */ order: number; Component: ComponentType; /** Words for the command palette. */ keywords?: string[]; /** Keep out of the tab bar; open it by name. */ hidden?: boolean };
export const defineView = (v: View): View => v;

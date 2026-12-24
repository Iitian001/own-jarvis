import type { View } from './define-view.ts';
/* Kept apart from define-view.ts: views import that file, and this one imports the views. */
const found = import.meta.glob<{ default: View }>('../views/*/view.tsx', { eager: true });
export const views: View[] = Object.values(found).map((m) => m.default).sort((a, b) => a.order - b.order);

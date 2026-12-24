// For tests that load a part of the page outside of a browser: a style file is nothing there.
import { register } from 'node:module';
register(`data:text/javascript,${encodeURIComponent("export async function load(url, c, next) { return /\\.css(\\?|$)/.test(url) ? { format: 'module', source: 'export default {};', shortCircuit: true } : next(url, c); }")}`);

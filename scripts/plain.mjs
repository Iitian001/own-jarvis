// Makes an error text safe to copy to somebody else: no folder, and so no name of the owner. Used by "npm run doctor".
import os from 'node:os';
const all = (t, what, by) => (what.length > 2 ? t.replace(new RegExp(what.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), by) : t);
export function plain(e, home = os.homedir(), user = os.userInfo().username) {
  let t = String(e?.message ?? e).split(/\r?\n/)[0]; t = all(t, home, '~');
  // Names of folders may hold spaces, so a path in quotes goes up to the quote and one without up to the end of the text.
  t = t.replace(/(['"])(?:~|\\\\|[A-Za-z]:|\/)[^'"]*\1/g, '(a file)').replace(/(?:\\\\|\b[A-Za-z]:[\\/]|~[\\/]|(?<![\w:/])\/(?=\w+\/)).*$/, '(a file)');
  return all(t, user, '(you)').slice(0, 300);
}

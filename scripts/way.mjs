// The way to the internet: which proxy this laptop uses, and one plain sentence for what went wrong. Plain Node, no packages.
import { execFile, spawnSync } from 'node:child_process';

const KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings';
/** What Windows has under Settings, Network, Proxy (the answer of "reg query"). The browser uses the same. null = no proxy. */
export function readProxy(text) {
  const get = (n) => new RegExp(`^\\s+${n}\\s+REG_\\w+\\s+(.*?)\\s*$`, 'mi').exec(text)?.[1] ?? ''; if (Number(get('ProxyEnable')) !== 1) return null;
  const all = get('ProxyServer').split(';').map((x) => x.trim()).filter(Boolean), named = (n) => all.find((x) => x.toLowerCase().startsWith(`${n}=`))?.slice(n.length + 1), at = named('https') ?? named('http') ?? all.find((x) => !x.includes('=')); if (!at) return null;
  let u; try { u = new URL(/^\w+:\/\//.test(at) ? at : `http://${at}`); } catch { return null; } if (!/^https?:$/.test(u.protocol) || !u.hostname) return null;
  return { url: u.origin === 'null' ? '' : u.href.replace(/\/$/, ''), no: get('ProxyOverride').split(';').map((x) => x.trim()).filter((x) => /^[\w.*-]+$/.test(x) && !/\.\*$/.test(x)).map((x) => x.replace(/^\*(?=\.)/, '')) };
}
const HERE = ['localhost', '127.0.0.1', '::1'];
/** The proxy to use now: from the environment, else from Windows. */
export function systemProxy(env = process.env, ask = () => (process.platform === 'win32' ? (spawnSync('reg', ['query', KEY], { encoding: 'utf8', windowsHide: true, timeout: 5000 }).stdout ?? '') : '')) {
  const set = env.HTTPS_PROXY || env.https_proxy || env.HTTP_PROXY || env.http_proxy; if (set) return { url: set, no: (env.NO_PROXY || env.no_proxy || '').split(',').map((x) => x.trim()).filter(Boolean) }; return readProxy(ask());
}
/** For git and npm, for this one run. Their own settings stay as they are, and win. */
export const wayEnv = (p = systemProxy()) => (p ? { HTTPS_PROXY: p.url, HTTP_PROXY: p.url, NO_PROXY: [...new Set([...HERE, ...p.no])].join(',') } : {});

/** For the server (server/core/way.ts): Node's own fetch then goes through the proxy too. Read again at every start of the server. */
export const serverWay = (p = systemProxy()) => (p ? { ...wayEnv(p), NODE_USE_ENV_PROXY: '1', JARVIS_PROXY: p.url, JARVIS_NO_PROXY: [...HERE, ...p.no].join(',') } : {});

/** Can this address be reached, the way the server would do it? '' = yes, else one sentence. Sends nothing but the question itself; any real answer counts, also "no such page". */
export const reach = (url, p = systemProxy()) => new Promise((done) => {
  const code = "fetch(process.argv[1],{method:'HEAD',redirect:'manual',signal:AbortSignal.timeout(12000)}).then((r)=>{if(r.status===407||r.status===511)throw Error('proxy auth 407')}).catch((e)=>{for(let x=e;x;x=x.cause)console.log(x.code??'',x.message);process.exitCode=1})"; // never process.exit() here: on Windows Node 24 breaks off when it is ended while the connection still closes, and that looked like "no internet" (laptop, 28 Dec 2026)
  execFile(process.execPath, ['-e', code, url], { env: { ...process.env, ...serverWay(p), NODE_NO_WARNINGS: '1' }, windowsHide: true, timeout: 20_000, encoding: 'utf8' }, (e, out) => done(e ? netWords(out || 'timed out') ?? 'It did not answer in the right way.' : ''));
});

/** One plain sentence for an error of git, npm or Node, or undefined when the network is not the reason. */
export function netWords(e) {
  const seen = []; for (let x = e, i = 0; x && i < 6; x = x.cause, i++) seen.push(typeof x === 'string' ? x : `${x.code ?? ''} ${x.message ?? ''} ${(x.errors ?? []).map((y) => y.code ?? '').join(' ')}`); const t = seen.join(' ').replace(/if you are behind a proxy[\s\S]*?npm help config'?/gi, '') /* npm says that every time */, is = (re) => re.test(t);
  if (is(/ENOSPC|no space left|disk is full/i)) return 'The disk is full. Make some room, then try again.';
  if (is(/returned error: (?:4(?!07)|5)\d\d/)) return undefined; // the server itself said no
  if (is(/\b407\b|proxy auth/i)) return 'The proxy of this network wants a name and a password, and Jarvis cannot give them. Use another network, for example the hotspot of your phone.';
  if (is(/SELF_SIGNED|UNABLE_TO_(?:GET|VERIFY)|ERR_TLS|^CERT_|\bCERT_|EMAXREDIRECT|EINTEGRITY|WRONG_VERSION|wrong version number|EPROTO|self[- ]signed|certificate|SEC_E_|schannel|SSL_ERROR|unexpected redirect|url base from redirection|find remote ref/i)) return 'This network does not let me through safely. If it wants a sign-in, open any page in your browser and sign in there. If that does not help, use another network, for example the hotspot of your phone.';
  if (is(/ERR_PROXY|proxy (?:connect|tunnel|response)|(?:resolve|from|via|connect to) proxy|connect tunnel/i)) return 'The proxy of this network did not let me through. Check Settings, Network, Proxy in Windows, or use another network.';
  if (is(/ENOTFOUND|EAI_|ENETUNREACH|ENETDOWN|EHOSTUNREACH|could not resolve|ENOTCACHED/i)) return 'There is no internet right now. Connect, then try again.';
  if (is(/ETIMEDOUT|TIMEOUT|timed out|ECONNRESET|ECONNABORTED|ECONNREFUSED|EPIPE|UND_ERR|socket hang up|early EOF|hung up|RPC failed|Operation too slow|Failed to connect|Recv failure|unable to access|network|terminated|TAR_|Z_BUF|cut off|stalled/i)) return 'The internet is too slow or breaks off. Try again, or use another network.';
  return undefined;
}

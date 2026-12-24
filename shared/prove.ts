/**
 * Page and server show each other that they know the session key, without ever sending it. If Jarvis stops and another program takes its port,
 * that program gets one question and, at most, a pass that ended together with the Jarvis it was made for.
 * Both know `secret` = SHA-256 of the key. The port is part of every answer, so nobody can fetch the right one from a Jarvis on another port.
 */
export const proofText = {
  /** What the server signs: "I know your key", for this one question. */
  server: (port: number | string, nonce: string, start: string): string => `jarvis server|${port}|${nonce}|${start}`,
  /** What the page signs. Good until the server stops, because `start` is new each time. */
  page: (port: number | string, start: string): string => `jarvis page|${port}|${start}`,
};
export type ProveAsk = { id: string; nonce: string };
export type ProveAnswer = { start: string; proof: string };

const bytes = (s: string) => new TextEncoder().encode(s), hex = (b: ArrayBuffer): string => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const same = (a: string, b: string): boolean => { let d = a.length ^ b.length; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i % (b.length || 1)); return d === 0; };

/**
 * The page's side. `send` posts to /prove and gives back the status and the JSON.
 * 'ok': use `pass` in the x-jarvis-key header and in the socket's first message. 'signed-out': Jarvis does not know this key. 'stranger': whoever answers there is not Jarvis; tell it nothing.
 */
export async function prove(key: string, port: number | string, send: (ask: ProveAsk) => Promise<{ status: number; body: unknown }>): Promise<{ is: 'ok'; pass: string } | { is: 'signed-out' | 'stranger' }> {
  const secret = await crypto.subtle.digest('SHA-256', bytes(key)), id = hex(await crypto.subtle.digest('SHA-256', secret)), k = await crypto.subtle.importKey('raw', secret, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sign = async (t: string) => hex(await crypto.subtle.sign('HMAC', k, bytes(t))), nonce = hex(crypto.getRandomValues(new Uint8Array(32)).buffer);
  const { status, body } = await send({ id, nonce }), b = body as Partial<ProveAnswer> | null;
  if (status === 401) return { is: 'signed-out' };
  if (status !== 200 || typeof b?.start !== 'string' || typeof b.proof !== 'string' || !same(b.proof, await sign(proofText.server(port, nonce, b.start)))) return { is: 'stranger' };
  return { is: 'ok', pass: `${id}.${await sign(proofText.page(port, b.start))}` };
}

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { netWords, readProxy, systemProxy, wayEnv } from '../../scripts/way.mjs';

const reg = (on: number, server: string, no = '') => `\r\nHKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings\r\n    ProxyEnable    REG_DWORD    0x${on}\r\n    ProxyServer    REG_SZ    ${server}\r\n${no ? `    ProxyOverride    REG_SZ    ${no}\r\n` : ''}\r\n`;
test('the proxy that Windows uses', () => {
  assert.deepEqual(readProxy(reg(1, '172.16.1.1:3128', '*.college.edu;10.*;<local>')), { url: 'http://172.16.1.1:3128', no: ['.college.edu'] }); assert.equal(readProxy(reg(0, '172.16.1.1:3128')), null, 'switched off'); assert.equal(readProxy(''), null);
  assert.equal(readProxy(reg(1, 'http=a.edu:80;https=b.edu:8080;ftp=c.edu:21'))!.url, 'http://b.edu:8080'); assert.equal(readProxy(reg(1, 'socks=127.0.0.1:1080')), null); assert.equal(readProxy(reg(1, 'http://proxy.edu:8080/'))!.url, 'http://proxy.edu:8080');
});
test('git and npm get it for one run; this computer itself never goes through it', () => {
  assert.deepEqual(wayEnv(null), {}); assert.equal(wayEnv({ url: 'http://p:1', no: ['.edu'] }).NO_PROXY, 'localhost,127.0.0.1,::1,.edu'); assert.equal(systemProxy({ https_proxy: 'http://mine:1' }, () => reg(1, 'other:2'))!.url, 'http://mine:1'); assert.equal(systemProxy({}, () => reg(1, 'other:2'))!.url, 'http://other:2');
});
test('one plain sentence for what went wrong', () => {
  const e = (code: string, message = '') => Object.assign(new Error('fetch failed'), { cause: Object.assign(new Error(message), { code }) });
  for (const [x, want] of [
    [e('ENOTFOUND'), /no internet/], [e('EAI_AGAIN'), /no internet/], ["fatal: unable to access 'https://github.com/x/': Could not resolve host: github.com", /no internet/],
    [e('ERR_TLS_CERT_ALTNAME_INVALID'), /sign in there/], [e('DEPTH_ZERO_SELF_SIGNED_CERT'), /sign in there/], [e('UNABLE_TO_GET_ISSUER_CERT_LOCALLY'), /hotspot/], ['schannel: CertGetCertificateChain trust error CERT_TRUST_IS_UNTRUSTED_ROOT', /hotspot/], [e('ERR_SSL_WRONG_VERSION_NUMBER'), /sign in there/],
    [e('ECONNRESET'), /slow or breaks off/], [e('UND_ERR_CONNECT_TIMEOUT'), /slow or breaks off/], ['npm error code EIDLETIMEOUT', /slow or breaks off/], ['npm error network If you are behind a proxy, please make sure that the\nnpm error network \'proxy\' config is set properly.  See: \'npm help config\'\nnpm error code ECONNRESET', /slow or breaks off/],
    ['Received HTTP code 407 from proxy after CONNECT', /name and a password/], [e('ERR_PROXY_TUNNEL'), /proxy of this network/], ['write error: No space left on device', /disk is full/],
  ] as const) assert.match(netWords(x) ?? 'nothing', want, String(x));
  assert.equal(netWords("fatal: unable to access 'https://github.com/x/': The requested URL returned error: 403"), undefined); assert.equal(netWords(new TypeError('x is not a function')), undefined);
});

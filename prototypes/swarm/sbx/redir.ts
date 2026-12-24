// allowed host redirects to a non-allowed host
try { const r = await fetch('http://github.com/', {redirect:'follow'}); console.log('followed ->', r.url, r.status) } catch (e) { console.log('redirect blocked:', (e as Error).name, (e as Error).message.slice(0,120)) }
try { const r = await fetch('https://httpbin.org/redirect-to?url=https://example.com/'); console.log('followed ->', r.url, r.status) } catch (e) { console.log('redirect blocked:', (e as Error).name, (e as Error).message.slice(0,140)) }

const r = await fetch('https://api.github.com/rate_limit'); console.log('allowed host', r.status);
try { await fetch('https://github.com/'); console.log('OTHER HOST ALLOWED') } catch (e) { console.log('blocked other host:', (e as Error).name) }
try { await Deno.readTextFile('/proc/self/environ'); console.log('ENVIRON READ') } catch (e) { console.log('blocked environ:', (e as Error).name) }

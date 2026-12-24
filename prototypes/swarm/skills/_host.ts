const {code,args}=JSON.parse(await new Response(Deno.stdin.readable).text());
const log=console.log; console.log=console.info=(...a)=>console.error(...a);
const m=await import('data:application/typescript;base64,'+btoa(String.fromCharCode(...new TextEncoder().encode(code))));
const r=await m.default(args); log(JSON.stringify({ok:true,r:r??null})); Deno.exit(0);

const code = await Deno.readTextFile(Deno.args[0]);
await import('data:application/typescript;base64,' + btoa(code));

import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
async function go(name,t,opts){const c=new Client({name:'jarvis',version:'0.1.0'},opts);const t0=performance.now();try{await c.connect(t);const {tools}=await c.listTools();
console.log(name,'connected',(performance.now()-t0).toFixed(0)+'ms','proto',c.getNegotiatedProtocolVersion?.(),'server',c.getServerVersion?.()?.name,'tools',tools.length,tools.slice(0,4).map(x=>x.name+JSON.stringify(x.annotations??{})));return c}catch(e){console.log(name,'FAIL',e.message)}}
const ev=['node_modules/@modelcontextprotocol/server-everything/dist/index.js','stdio'];
let c=await go('everything(legacy,default)',new StdioClientTransport({command:'node',args:ev,stderr:'ignore'}));
if(c){console.log((await c.callTool({name:'echo',arguments:{message:'hi'}})).content);await c.close()}
c=await go('everything(auto)',new StdioClientTransport({command:'node',args:ev,stderr:'ignore'}),{versionNegotiation:{mode:'auto'}});await c?.close();
c=await go('modern(default)',new StdioClientTransport({command:'node',args:['server-modern.mjs']}));await c?.close();
c=await go('modern(auto)',new StdioClientTransport({command:'node',args:['server-modern.mjs']}),{versionNegotiation:{mode:'auto'}});if(c)console.log((await c.callTool({name:'note_delete',arguments:{id:3}})).content);await c?.close();
c=await go('exa http(auto)',new StreamableHTTPClientTransport(new URL('https://mcp.exa.ai/mcp')),{versionNegotiation:{mode:'auto'}});
if(c){const r=await c.callTool({name:'web_search_exa',arguments:{query:'Node.js 26 release notes sqlite',numResults:3}});console.log(r.isError,r.content[0].text.slice(0,300));await c.close()}
process.exit(0)

/** TESTS ONLY: what the ChatGPT plan route takes and refuses, from OpenAI's pages "Preview limitations" and "Errors and recovery". */
export const LIMIT = 'subscription_sharing_usage_limit_exceeded', UNSUPPORTED = 'subscription_sharing_unsupported_capability';
/** Named on the page as not supported. */
const REFUSED = ['background', 'conversation', 'max_output_tokens', 'max_tool_calls', 'metadata', 'moderation', 'multi_agent', 'prompt', 'prompt_cache_retention', 'safety_identifier', 'temperature', 'top_logprobs', 'top_p', 'truncation', 'user', 'previous_response_id', 'service_tier'];
/** What Jarvis is known to need. Anything new must be looked up before it is added here. */
const KNOWN = new Set(['model', 'instructions', 'input', 'tools', 'store', 'stream', 'include', 'reasoning', 'prompt_cache_key', 'text']);
const HOSTED = ['image_generation', 'file_search', 'code_interpreter', 'computer', 'computer_use', 'computer_use_preview', 'mcp', 'tool_search', 'programmatic_tool_calling'];
/** Returns the field that is wrong, or undefined. */
export function planProblem(b: any): string | undefined {
  if (!b || typeof b !== 'object') return 'body'; if (b.store !== false) return 'store'; if (b.stream !== true) return 'stream'; if (!Array.isArray(b.input)) return 'input';
  for (const k of Object.keys(b)) if (REFUSED.includes(k) || !KNOWN.has(k)) return k;
  for (const t of b.tools ?? []) { if (t.type === 'function' || t.type === 'custom' || HOSTED.includes(t.type)) return `tools.${t.name ?? t.type}`; if (t.type === 'namespace' && (!t.name || !t.tools?.length || t.tools.some((x: any) => x.type !== 'function' && x.type !== 'custom'))) return 'tools.namespace'; }
  const calls = new Set<string>(), answered = new Set<string>();
  for (const i of b.input) {
    if (i.role === 'system') return 'input.role'; if (i.type === 'item_reference') return 'input.item_reference'; if (i.content && Array.isArray(i.content) && i.content.some((c: any) => /audio|video/.test(c.type))) return 'input.content';
    if (i.type === 'function_call') { if (!i.namespace) return 'input.namespace'; calls.add(i.call_id); } if (i.type === 'function_call_output') { if (!calls.has(i.call_id)) return 'input.call_id'; answered.add(i.call_id); }
  }
  return [...calls].some((c) => !answered.has(c)) ? 'input.function_call_output' : undefined;
}

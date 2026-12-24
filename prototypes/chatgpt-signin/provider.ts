import type { CodexOptions } from "./codex-app-server.js";
/** Custom Responses provider, the shape OpenAI documents for Sign in with ChatGPT (base_url differs only for the fake). */
export const responsesProvider = (id: string, name: string, baseUrl: string, envKey: string): CodexOptions["config"] => ({
  model_provider: id,
  [`model_providers.${id}.name`]: name,
  [`model_providers.${id}.base_url`]: baseUrl,
  [`model_providers.${id}.env_key`]: envKey,
  [`model_providers.${id}.wire_api`]: "responses",
  [`model_providers.${id}.requires_openai_auth`]: false,
  [`model_providers.${id}.supports_websockets`]: false,
});
/** Strip coding-agent behaviour so the thread carries only Jarvis's own persona and tools. */
export const assistantOnly: NonNullable<CodexOptions["config"]> = {
  "features.shell_tool": false, "features.unified_exec": false, "features.view_image": false, 
  "features.goals": false, "features.apps": false, "features.plugins": false, "features.hooks": false, "features.image_generation": false,
  "features.sleep_tool": false, "features.tool_suggest": false, "features.memories": false, "features.shell_snapshot": false,
  "features.browser_use": false, "features.computer_use": false, "features.in_app_browser": false,
  "features.multi_agent_v2": false, "agents.enabled": false, "features.defer_async_user_messaging": false, "features.model_catalog_lookup": false,
  // GPT-6.x models are "code mode only": without this, our tools are only reachable from JavaScript inside Codex's `exec` tool.
  "features.code_mode.direct_only_tool_namespaces": ["jarvis"],
  "skills.bundled.enabled": false, "skills.include_instructions": false,
  web_search: "disabled", project_doc_max_bytes: 0, check_for_update_on_startup: false,
};

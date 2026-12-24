import { serve } from "./src/fake-responses.ts"; import { script } from "./commands.ts";
const s = await serve(script); process.send!(s.port); process.on("message", () => process.send!(s.stats)); process.on("disconnect", () => process.exit());

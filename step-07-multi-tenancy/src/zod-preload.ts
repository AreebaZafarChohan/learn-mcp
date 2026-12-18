/**
 * Work around an esbuild initialization-order issue that can cause
 * "ZodLazy is not a constructor" during Cloudflare Worker startup.
 *
 * Importing Zod here forces its initialization before the MCP dependency
 * graph evaluates its top-level lazy schemas.
 *
 * Keep this module imported first in src/index.ts.
 */
import { z } from "zod";

export const ZOD_PRELOADED = z.object({});

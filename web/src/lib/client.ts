import type { z } from "zod";
import type { paths } from "./contract";
import { requestJson } from "./api";

type JsonResult<Path extends keyof paths> = paths[Path]["get"] extends {
  responses: { 200: { content: { "application/json": infer Result } } };
} ? Result : never;

/** Check generated GET types at compile time and validate incoming JSON at runtime. */
export function getJson<Path extends keyof paths>(path: Path, schema: z.ZodType<JsonResult<Path>>) {
  return requestJson(path, schema);
}

import { z } from "zod";
import type { JsonSchema } from "./schema-json.ts";

/** The JSON Schema keyword that marks an args field secret. */
export const SECRET_FLAG = "x-omkit-secret";

/**
 * Mark an args field secret: its value is registered as a secret before the body runs (masked
 * as `‹secret:FIELD›` everywhere in the record), it is asked for with a secret prompt, and the
 * generated skill tells an assistant not to pass it. Keeps any meta the schema already has,
 * such as a `.describe()` text.
 *
 * Zod keeps its metadata registry on `globalThis`, so the flag is seen even when the project's
 * copy of Zod is not omkit's.
 */
export function secret<S extends z.ZodType>(schema: S): S {
  return schema.meta({ ...(schema.meta() ?? {}), [SECRET_FLAG]: true }) as S;
}

/** The top-level property names flagged secret in a converted args schema. */
export function secretFields(jsonSchema: JsonSchema | undefined): string[] {
  const properties = jsonSchema?.properties;
  if (typeof properties !== "object" || properties === null) return [];
  return Object.entries(properties as Record<string, JsonSchema | undefined>)
    .filter(([, field]) => field?.[SECRET_FLAG] === true)
    .map(([name]) => name);
}

/**
 * The secret fields of an om's args schema. Converted with types JSON Schema can't hold (a
 * `z.date()`) as "anything", so one such field never hides another field's secret flag.
 */
export function schemaSecretFields(schema: z.ZodType): string[] {
  try {
    return secretFields(
      z.toJSONSchema(schema, { io: "input", unrepresentable: "any" }) as JsonSchema
    );
  } catch {
    return [];
  }
}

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

/**
 * A place in an args value that holds a secret: property names from the top, with `*` for every
 * item of an array or every value of a record. The empty path is the whole value.
 */
export type SecretPath = readonly string[];

/** Deeper than this, a schema is taken to be recursive and isn't walked further. */
const MAX_DEPTH = 32;

/**
 * Every place a converted args schema flags secret: top-level fields, fields of nested objects,
 * array items, record values, and each branch of a union — so `secret(z.string()).nullable()`,
 * whose flag sits inside an `anyOf`, counts too.
 */
export function secretPaths(jsonSchema: JsonSchema | undefined): SecretPath[] {
  const found = new Map<string, SecretPath>();
  const defs = { ...asRecord(jsonSchema?.definitions), ...asRecord(jsonSchema?.$defs) };
  const visit = (node: unknown, at: readonly string[], depth: number): void => {
    if (depth > MAX_DEPTH || typeof node !== "object" || node === null) return;
    const schema = node as JsonSchema;
    if (schema[SECRET_FLAG] === true) {
      found.set(at.join("\u0000"), at);
      return;
    }
    if (typeof schema.$ref === "string") visit(defs[refName(schema.$ref)], at, depth + 1);
    for (const key of ["anyOf", "oneOf", "allOf"] as const) {
      const branches = schema[key];
      if (Array.isArray(branches)) for (const branch of branches) visit(branch, at, depth + 1);
    }
    for (const [name, field] of Object.entries(asRecord(schema.properties))) {
      visit(field, [...at, name], depth + 1);
    }
    visit(schema.additionalProperties, [...at, "*"], depth + 1);
    visit(schema.items, [...at, "*"], depth + 1);
    const prefix = schema.prefixItems;
    if (Array.isArray(prefix))
      prefix.forEach((item, i) => visit(item, [...at, String(i)], depth + 1));
  };
  visit(jsonSchema, [], 0);
  return [...found.values()];
}

/** The top-level property names flagged secret in a converted args schema. */
export function secretFields(jsonSchema: JsonSchema | undefined): string[] {
  return secretPaths(jsonSchema).flatMap((p) => (p.length === 1 ? [p[0]!] : []));
}

/** How a path reads in a placeholder, a warning and the skill file: `creds.deployKey`. */
export const pathLabel = (path: SecretPath): string => (path.length > 0 ? path.join(".") : "args");

/**
 * The values `paths` point at in `args`, each labelled by its path. A path that points at an
 * object or an array yields every value inside it; a missing or null value yields nothing.
 */
export function secretValues(
  paths: readonly SecretPath[],
  args: unknown
): Array<{ label: string; value: unknown }> {
  return paths.flatMap((path) =>
    valuesAt(args, path)
      .flatMap((v) => leaves(v, 0))
      .map((value) => ({ label: pathLabel(path), value }))
  );
}

function valuesAt(value: unknown, path: SecretPath): unknown[] {
  let current: unknown[] = [value];
  for (const segment of path) {
    current = current.flatMap((v) => {
      if (typeof v !== "object" || v === null) return [];
      if (segment === "*") return Array.isArray(v) ? v : Object.values(v);
      return Object.hasOwn(v, segment) ? [(v as Record<string, unknown>)[segment]] : [];
    });
  }
  return current;
}

function leaves(value: unknown, depth: number): unknown[] {
  if (value === undefined || value === null) return [];
  if (typeof value !== "object") return [value];
  if (depth > MAX_DEPTH) return [];
  const items = Array.isArray(value) ? value : Object.values(value);
  return items.flatMap((item) => leaves(item, depth + 1));
}

const asRecord = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

/** `#/$defs/Name` or `#/definitions/Name` → `Name`. */
const refName = (ref: string): string => ref.slice(ref.lastIndexOf("/") + 1);

/**
 * The secret paths of an args schema. Converted with types JSON Schema can't hold (a
 * `z.date()`) as "anything", so one such field never hides another field's secret flag.
 */
export function schemaSecretPaths(schema: z.ZodType): SecretPath[] {
  try {
    return secretPaths(
      z.toJSONSchema(schema, { io: "input", unrepresentable: "any" }) as JsonSchema
    );
  } catch {
    return [];
  }
}

import { z } from 'zod';

type JsonSchema = {
  type?: string | string[];
  properties?: Record<string, JsonSchema>;
  items?: JsonSchema;
  required?: string[];
  enum?: unknown[];
  description?: string;
  anyOf?: JsonSchema[];
  oneOf?: JsonSchema[];
  additionalProperties?: boolean | JsonSchema;
};

export function jsonSchemaToZod(schema: unknown): z.ZodTypeAny {
  if (!schema || typeof schema !== 'object') {
    return z.record(z.string(), z.unknown()).optional();
  }

  const s = schema as JsonSchema;

  if (s.oneOf?.length) {
    const variants = s.oneOf.map(jsonSchemaToZod);
    if (variants.length === 1) return variants[0];
    return z.union(variants as [z.ZodTypeAny, z.ZodTypeAny, ...z.ZodTypeAny[]]);
  }

  if (s.anyOf?.length) {
    const variants = s.anyOf.map(jsonSchemaToZod);
    if (variants.length === 1) return variants[0];
    return z.union(variants as [z.ZodTypeAny, z.ZodTypeAny, ...z.ZodTypeAny[]]);
  }

  const type = Array.isArray(s.type) ? s.type[0] : s.type;

  switch (type) {
    case 'string': {
      let str = z.string();
      if (s.enum?.length) {
        const values = s.enum.filter((v): v is string => typeof v === 'string');
        if (values.length) {
          return z.enum(values as [string, ...string[]]);
        }
      }
      if (s.description) str = str.describe(s.description);
      return str;
    }
    case 'number':
    case 'integer': {
      let num = z.number();
      if (s.description) num = num.describe(s.description);
      return num;
    }
    case 'boolean': {
      let bool = z.boolean();
      if (s.description) bool = bool.describe(s.description);
      return bool;
    }
    case 'array': {
      const itemSchema = s.items ? jsonSchemaToZod(s.items) : z.unknown();
      let arr = z.array(itemSchema);
      if (s.description) arr = arr.describe(s.description);
      return arr;
    }
    case 'object':
    default:
      return objectSchemaToZod(s);
  }
}

function objectSchemaToZod(schema: JsonSchema): z.ZodObject<any> {
  const properties = schema.properties || {};
  const required = new Set(schema.required || []);
  const shape: Record<string, z.ZodTypeAny> = {};

  for (const [key, propSchema] of Object.entries(properties)) {
    let field = jsonSchemaToZod(propSchema);
    if (!required.has(key)) {
      field = field.optional();
    }
    shape[key] = field;
  }

  if (Object.keys(shape).length === 0) {
    return z.object({}).passthrough();
  }

  return z.object(shape).passthrough();
}
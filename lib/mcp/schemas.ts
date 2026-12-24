import { z } from 'zod';

export const identifierSchema = z.string().trim().min(1).max(128);
export const paginationSchema = z.object({
  limit: z.number().int().min(1).max(100).default(50),
  offset: z.number().int().min(0).default(0),
});

export const emptyInputSchema = z.object({}).strict();

export function parseInput<TSchema extends z.ZodType>(schema: TSchema, input: unknown): z.output<TSchema> {
  return schema.parse(input);
}

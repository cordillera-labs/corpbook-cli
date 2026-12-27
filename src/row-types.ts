/** The row type of a list route, taken from the contract's response schema. */
import type { z } from 'zod';

/** The element type of the array a contract's response schema describes. */
export type RowOf<Contract extends { readonly response: z.ZodType }> =
  z.output<Contract['response']> extends readonly (infer Row)[] ? Row : never;

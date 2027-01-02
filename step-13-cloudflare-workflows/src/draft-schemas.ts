/**
 * Input and output schemas for the draft order tools.
 *
 * The draft is the user's `UserState` object state, so it is shaped like a
 * create_order: one line per product, each with the total quantity, and the
 * same limits. No identity fields: the company and user come from the
 * verified tenant.
 */

import { z } from "zod";
import { CREATE_ORDER_MAX_LINES, CREATE_ORDER_MAX_QUANTITY } from "./orders-tools";

const IDENTIFIER_MAX = 128;

/** One draft line, like a create_order line. */
export const draftLineSchema = z
  .object({
    productId: z
      .string()
      .min(1, "A product ID is required.")
      .max(IDENTIFIER_MAX),
    quantity: z
      .number()
      .int("Quantity must be a whole number.")
      .min(1, "Quantity must be at least 1.")
      .max(
        CREATE_ORDER_MAX_QUANTITY,
        `Quantity must be ${CREATE_ORDER_MAX_QUANTITY} or fewer.`,
      ),
  })
  .strict();

/** `add_to_draft` input. `customerId` and `orderDate` are optional; they
 *  only replace the values the caller explicitly gave. */
export const addToDraftInputSchema = z
  .object({
    customerId: z
      .string()
      .min(1, "A customer ID is required.")
      .max(IDENTIFIER_MAX)
      .optional(),
    orderDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD.")
      .optional(),
    lines: z
      .array(draftLineSchema)
      .min(1, "A draft needs at least one line.")
      .max(
        CREATE_ORDER_MAX_LINES,
        `A draft holds at most ${CREATE_ORDER_MAX_LINES} lines.`,
      ),
  })
  .strict();

/** The tools that take no input: the draft is read from the object. */
export const draftViewInputSchema = z.object({}).strict();
export const draftClearInputSchema = z.object({}).strict();
export const draftSubmitInputSchema = z.object({}).strict();

/** The draft as returned, without the internal `updatedAt`. */
export const draftOutputSchema = z.object({
  customerId: z.string().nullable(),
  orderDate: z.string().nullable(),
  lines: z.array(draftLineSchema),
});

/** The output of `view_draft`: the draft, or null when there is none. */
export const draftViewOutputSchema = z.object({
  draft: draftOutputSchema.nullable(),
});

/** The output of `clear_draft`. */
export const draftClearOutputSchema = z.object({
  cleared: z.boolean(),
});

export type DraftLineInput = z.infer<typeof draftLineSchema>;
export type AddToDraftInput = z.infer<typeof addToDraftInputSchema>;
export type DraftOutput = z.infer<typeof draftOutputSchema>;

/**
 * The Step 13 queue names, kept in one place.
 *
 * The step number is part of each name so a later step that copies this code
 * gets its own queue and cannot take over Step 13's consumer. A queue can have
 * only one consumer Worker.
 */
export const ORDER_IMPORT_QUEUE_NAME = "learn-mcp-step-13-order-imports";
export const ORDER_IMPORT_DLQ_NAME = "learn-mcp-step-13-order-imports-dlq";

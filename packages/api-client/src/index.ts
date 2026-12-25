/**
 * API types for the web app, generated from the API's OpenAPI document
 * (`pnpm api-client:generate`). Don't hand-write API response types.
 */
import type { components, operations, paths } from './schema';

export type { components, operations, paths };

/** A DTO from the OpenAPI document, e.g. `Schema<'StaffUserDto'>`. */
export type Schema<Name extends keyof components['schemas']> = components['schemas'][Name];

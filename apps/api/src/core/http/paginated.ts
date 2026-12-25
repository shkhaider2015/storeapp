export interface PageMeta {
  page: number;
  pageSize: number;
  total: number;
}

/** Return this from a list handler; the envelope becomes `{ data: items, meta }`. */
export class Paginated<T> {
  constructor(
    readonly items: T[],
    readonly meta: PageMeta,
  ) {}
}

/** Return this from a cursor-paginated list; the envelope becomes `{ data: items, meta: { nextCursor } }`. */
export class CursorPage<T> {
  constructor(
    readonly items: T[],
    readonly nextCursor: string | null,
  ) {}
}

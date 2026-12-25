# @storeapp/api-client

Types generated from the API's OpenAPI document. **Never edit `openapi.json` or
`src/schema.d.ts` by hand.** After changing an API DTO or controller, run from the repo root:

```bash
pnpm api-client:generate
```

It builds the API, writes `openapi.json` (Nest preview mode: no database or Redis needed)
and regenerates `src/schema.d.ts` with `openapi-typescript`. CI fails when the committed
files differ from a fresh generation.

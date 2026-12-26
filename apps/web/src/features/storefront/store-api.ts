import { baseApi, type Envelope, unwrap } from '@/lib/api/base-api';
import { type Suggestions } from './types';

/** What the storefront reads from the browser; pages read the rest on the server. */
export const storeApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    searchSuggestions: build.query<Suggestions, string>({
      query: (q) => ({ url: '/store/search/suggest', params: { q } }),
      transformResponse: (r: Envelope<Suggestions>) => unwrap(r),
    }),
  }),
});

export const { useSearchSuggestionsQuery } = storeApi;

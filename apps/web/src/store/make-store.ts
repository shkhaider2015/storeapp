import { combineReducers, configureStore } from '@reduxjs/toolkit';
import { authSlice } from '@/features/auth/auth-slice';
import { uiSlice, type UiState } from '@/features/ui/ui-slice';
import { baseApi } from '@/lib/api/base-api';

const rootReducer = combineReducers({
  [baseApi.reducerPath]: baseApi.reducer,
  auth: authSlice.reducer,
  ui: uiSlice.reducer,
});

export interface StoreOptions {
  ui?: Partial<UiState>;
}

/** A new store per request (server) and per page load (browser); never a singleton. */
export function makeStore(options: StoreOptions = {}) {
  return configureStore({
    reducer: rootReducer,
    preloadedState: {
      ui: { ...uiSlice.getInitialState(), ...options.ui },
    },
    middleware: (getDefault) => getDefault().concat(baseApi.middleware),
  });
}

export type AppStore = ReturnType<typeof makeStore>;
export type RootState = ReturnType<AppStore['getState']>;
export type AppDispatch = AppStore['dispatch'];

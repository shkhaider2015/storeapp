import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import { type ThemeMode } from '@/theme/css-vars';

/** UI-only state. Server data stays in RTK Query, never copied here. */
export interface UiState {
  themeMode: ThemeMode;
}

export const uiSlice = createSlice({
  name: 'ui',
  initialState: { themeMode: 'light' } as UiState,
  reducers: {
    themeModeChanged: (state, action: PayloadAction<ThemeMode>) => {
      state.themeMode = action.payload;
    },
  },
});

export const { themeModeChanged } = uiSlice.actions;

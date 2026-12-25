import { createSlice } from '@reduxjs/toolkit';

/** Set when the staff session is gone (refresh failed); the admin shell then signs out. */
export interface AuthState {
  sessionEnded: boolean;
}

const initialState: AuthState = { sessionEnded: false };

export const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    sessionEnded: (state) => {
      state.sessionEnded = true;
    },
    sessionStarted: (state) => {
      state.sessionEnded = false;
    },
  },
});

export const { sessionEnded, sessionStarted } = authSlice.actions;

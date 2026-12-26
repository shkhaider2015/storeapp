import { createSlice } from '@reduxjs/toolkit';

/** Sessions that are gone (the refresh failed); the page of that session then signs out. */
export interface AuthState {
  /** Staff. */
  sessionEnded: boolean;
  customerSessionEnded: boolean;
}

const initialState: AuthState = { sessionEnded: false, customerSessionEnded: false };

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
    customerSessionEnded: (state) => {
      state.customerSessionEnded = true;
    },
    customerSessionStarted: (state) => {
      state.customerSessionEnded = false;
    },
  },
});

export const { sessionEnded, sessionStarted, customerSessionEnded, customerSessionStarted } =
  authSlice.actions;

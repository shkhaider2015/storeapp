'use client';

import { useCallback } from 'react';
import { customerSessionStarted } from '@/features/auth/auth-slice';
import { baseApi } from '@/lib/api/base-api';
import { useAppDispatch } from '@/store/hooks';
import { accountApi, type CustomerProfile } from './account-api';

/** Call it when a session starts: nothing cached from an earlier one may survive. */
export function useCustomerSignedIn(): (customer: CustomerProfile) => void {
  const dispatch = useAppDispatch();
  return useCallback(
    (customer) => {
      dispatch(baseApi.util.resetApiState());
      dispatch(customerSessionStarted());
      dispatch(accountApi.util.upsertQueryData('customerProfile', undefined, customer));
    },
    [dispatch],
  );
}

'use client';

import { useEffect } from 'react';
import { useDispatch } from 'react-redux';
import { AUTH_EXPIRED_EVENT } from '@/lib/authEvents';
import { logout } from '@/store/slices/authSlice';

/**
 * Ends the session in the store the moment the API refuses it. Clearing
 * localStorage alone left the store holding the old user, so the login page
 * bounced straight back to the dashboard and the screen spun forever.
 */
export function SessionWatcher() {
  const dispatch = useDispatch();

  useEffect(() => {
    const end = () => dispatch(logout());
    window.addEventListener(AUTH_EXPIRED_EVENT, end);
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, end);
  }, [dispatch]);

  return null;
}

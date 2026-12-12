'use client';

import { useEffect } from 'react';
import { Provider } from 'react-redux';
import { ThemeProvider } from 'next-themes';
import { Toaster } from 'react-hot-toast';
import { store } from '@/store';
import { useAppDispatch } from '@/hooks/redux';
import { rehydrate } from '@/store/slices/authSlice';
import { ReviewPrompt } from './ReviewPrompt';
import { SessionWatcher } from './SessionWatcher';

/**
 * Loads the session saved in localStorage into the store once the page has
 * hydrated. Reading it while the store is created made the browser's first
 * render differ from the server's (a signed-in shell where the server had sent
 * the visitor shell), which is what React reported as hydration errors 418/423.
 */
function AuthHydrator() {
  const dispatch = useAppDispatch();

  useEffect(() => {
    let user = null;
    try {
      user = JSON.parse(localStorage.getItem('user') || 'null');
    } catch {
      user = null;
    }
    dispatch(rehydrate({ user, token: localStorage.getItem('token') }));
  }, [dispatch]);

  return null;
}

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <Provider store={store}>
      <AuthHydrator />
      <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false}>
        <SessionWatcher />
        {children}
        <Toaster
          position="top-center"
          toastOptions={{
            duration: 3000,
            style: {
              fontFamily: 'Cairo, sans-serif',
              direction: 'rtl',
            },
          }}
        />
        <ReviewPrompt />
      </ThemeProvider>
    </Provider>
  );
}

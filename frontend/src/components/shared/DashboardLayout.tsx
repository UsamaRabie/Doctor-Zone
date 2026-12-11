'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Header } from './Header';
import { Sidebar } from './Sidebar';
import { Footer } from './Footer';
import { PublicLayout } from './PublicLayout';
import { useAppSelector } from '@/hooks/redux';

interface DashboardLayoutProps {
  children: React.ReactNode;
  allowedRoles?: string[];
  // Pages that a visitor may browse without an account render in the public
  // shell instead of bouncing to the login screen.
  publicAccess?: boolean;
}

const homeFor = (role?: string) => {
  if (role === 'admin') return '/admin/dashboard';
  if (role === 'assistant') return '/appointments';
  return '/dashboard';
};

export function DashboardLayout({ children, allowedRoles, publicAccess = false }: DashboardLayoutProps) {
  const { user, token } = useAppSelector((state) => state.auth);
  const router = useRouter();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted) return;
    if (!token) {
      if (!publicAccess) router.push('/login');
      return;
    }
    // Wrong area for this role: send them to their own home rather than the
    // login screen, which reads as being signed out.
    if (allowedRoles && user && !allowedRoles.includes(user.role)) {
      router.replace(homeFor(user.role));
    }
  }, [token, user, allowedRoles, router, mounted, publicAccess]);

  if (publicAccess && !token) {
    return <PublicLayout>{children}</PublicLayout>;
  }

  if (!mounted || !token || !user) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary" />
      </div>
    );
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return null;
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950">
      <Header />
      <div className="flex">
        <Sidebar />
        <main className="flex-1 p-4 md:p-6 lg:p-8 overflow-hidden">
          {children}
        </main>
      </div>
      <Footer />
    </div>
  );
}

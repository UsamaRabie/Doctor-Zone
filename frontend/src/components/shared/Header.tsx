'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Menu, Bell, Moon, Sun, LogOut, User, ChevronDown } from 'lucide-react';
import { useAppSelector, useAppDispatch } from '@/hooks/redux';
import { logout } from '@/store/slices/authSlice';
import { toggleSidebar } from '@/store/slices/uiSlice';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';

export function Header() {
  const [showDropdown, setShowDropdown] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const { user } = useAppSelector((state) => state.auth);
  const { unreadCount } = useAppSelector((state) => state.notifications);
  const dispatch = useAppDispatch();
  const router = useRouter();

  const handleLogout = () => {
    dispatch(logout());
    router.push('/login');
  };

  const getDashboardLink = () => {
    if (!user) return '/login';
    switch (user.role) {
      case 'doctor': return '/dashboard';
      case 'patient': return '/dashboard';
      case 'admin': return '/admin/dashboard';
      default: return '/login';
    }
  };

  return (
    <header className="sticky top-0 z-40 w-full border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="flex h-16 items-center justify-between px-4 md:px-6">
        <div className="flex items-center gap-3">
          <button className="lg:hidden p-2 hover:bg-muted rounded-lg" onClick={() => dispatch(toggleSidebar())}>
            <Menu className="h-5 w-5" />
          </button>
          <Link href={getDashboardLink()} className="flex items-center gap-2">
            <span className="text-2xl">🩺</span>
            <span className="text-xl font-bold gradient-primary bg-clip-text text-transparent hidden sm:inline">
              Doctors Zone
            </span>
          </Link>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowNotifications(!showNotifications)}
            className="relative p-2 hover:bg-muted rounded-lg"
          >
            <Bell className="h-5 w-5" />
            {unreadCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 bg-red-500 text-white text-xs rounded-full h-4 w-4 flex items-center justify-center">
                {unreadCount}
              </span>
            )}
          </button>

          <button onClick={() => { document.documentElement.classList.toggle('dark'); localStorage.setItem('theme', document.documentElement.classList.contains('dark') ? 'dark' : 'light'); }} className="p-2 hover:bg-muted rounded-lg relative">
            <Sun className="h-5 w-5 rotate-0 scale-100 transition-all dark:rotate-90 dark:scale-0" />
            <Moon className="absolute inset-0 h-5 w-5 m-auto rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
          </button>

          {user ? (
            <div className="relative">
              <button
                onClick={() => setShowDropdown(!showDropdown)}
                className="flex items-center gap-2 p-1.5 hover:bg-muted rounded-lg"
              >
                <Avatar src={user.avatar} alt={user.name} fallback={user.name.charAt(0)} size="sm" />
                <span className="hidden md:inline text-sm font-medium">{user.name}</span>
                <ChevronDown className="h-4 w-4 hidden md:block" />
              </button>

              {showDropdown && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setShowDropdown(false)} />
                  <div className="absolute left-0 mt-2 w-56 bg-background border rounded-xl shadow-lg z-20 animate-scale-in py-1">
                    <div className="px-4 py-3 border-b">
                      <p className="text-sm font-medium">{user.name}</p>
                      <p className="text-xs text-muted-foreground">{user.email}</p>
                    </div>
                    <Link
                      href={`/${user.role}/profile`}
                      className="flex items-center gap-2 px-4 py-2.5 text-sm hover:bg-muted transition-colors"
                      onClick={() => setShowDropdown(false)}
                    >
                      <User className="h-4 w-4" />
                      الملف الشخصي
                    </Link>
                    <button
                      onClick={handleLogout}
                      className="flex items-center gap-2 px-4 py-2.5 text-sm hover:bg-muted transition-colors w-full text-red-500"
                    >
                      <LogOut className="h-4 w-4" />
                      تسجيل خروج
                    </button>
                  </div>
                </>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Button variant="ghost" onClick={() => router.push('/login')}>تسجيل دخول</Button>
              <Button onClick={() => router.push('/register')}>إنشاء حساب</Button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

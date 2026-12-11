'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard, Calendar, Users, UserCircle, Star, MessageSquare,
  Heart, Clock, DollarSign, FileText, Settings, Shield, Info, Activity, UsersRound, Sparkles, UserPlus,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAppSelector, useAppDispatch } from '@/hooks/redux';
import { setSidebarOpen } from '@/store/slices/uiSlice';

interface NavItem {
  label: string;
  href: string;
  icon: React.ReactNode;
}

const patientNav: NavItem[] = [
  { label: 'لوحة التحكم', href: '/dashboard', icon: <LayoutDashboard className="h-5 w-5" /> },
  { label: 'البحث عن أطباء', href: '/doctors', icon: <Users className="h-5 w-5" /> },
  { label: 'البحث الذكي', href: '/smart-search', icon: <Sparkles className="h-5 w-5" /> },
  { label: 'مواعيدي', href: '/appointments', icon: <Calendar className="h-5 w-5" /> },
  { label: 'أفراد العائلة', href: '/family', icon: <UsersRound className="h-5 w-5" /> },
  { label: 'ملفي الطبي', href: '/medical', icon: <Activity className="h-5 w-5" /> },
  { label: 'الأطباء المفضلون', href: '/favorites', icon: <Heart className="h-5 w-5" /> },
  { label: 'الرسائل', href: '/messages', icon: <MessageSquare className="h-5 w-5" /> },
  { label: 'الملف الشخصي', href: '/profile', icon: <UserCircle className="h-5 w-5" /> },
  { label: 'عن المنصة', href: '/about', icon: <Info className="h-5 w-5" /> },
];

const doctorNav: NavItem[] = [
  { label: 'لوحة التحكم', href: '/dashboard', icon: <LayoutDashboard className="h-5 w-5" /> },
  { label: 'المواعيد', href: '/appointments', icon: <Calendar className="h-5 w-5" /> },
  { label: 'جدول المواعيد', href: '/schedule', icon: <Clock className="h-5 w-5" /> },
  { label: 'المرضى', href: '/patients', icon: <Users className="h-5 w-5" /> },
  { label: 'المساعدون', href: '/assistants', icon: <UserPlus className="h-5 w-5" /> },
  { label: 'التقييمات', href: '/reviews', icon: <Star className="h-5 w-5" /> },
  { label: 'الأرباح', href: '/earnings', icon: <DollarSign className="h-5 w-5" /> },
  { label: 'الرسائل', href: '/messages', icon: <MessageSquare className="h-5 w-5" /> },
  { label: 'الملف الشخصي', href: '/profile', icon: <UserCircle className="h-5 w-5" /> },
  { label: 'عن المنصة', href: '/about', icon: <Info className="h-5 w-5" /> },
];

// An assistant works the doctor's appointment desk and looks patients up there:
// no schedule editing, no reviews, no earnings.
const assistantNav: NavItem[] = [
  { label: 'المواعيد', href: '/appointments', icon: <Calendar className="h-5 w-5" /> },
  { label: 'المرضى', href: '/patients', icon: <Users className="h-5 w-5" /> },
  { label: 'الملف الشخصي', href: '/profile', icon: <UserCircle className="h-5 w-5" /> },
  { label: 'عن المنصة', href: '/about', icon: <Info className="h-5 w-5" /> },
];

const adminNav: NavItem[] = [
  { label: 'لوحة التحكم', href: '/admin/dashboard', icon: <LayoutDashboard className="h-5 w-5" /> },
  { label: 'إدارة الأطباء', href: '/admin/doctors', icon: <Users className="h-5 w-5" /> },
  { label: 'إدارة المرضى', href: '/admin/patients', icon: <UserCircle className="h-5 w-5" /> },
  { label: 'المستخدمين', href: '/admin/users', icon: <Users className="h-5 w-5" /> },
  { label: 'التقارير', href: '/admin/analytics', icon: <FileText className="h-5 w-5" /> },
  { label: 'التقييمات', href: '/admin/reviews', icon: <Star className="h-5 w-5" /> },
  { label: 'الإعدادات', href: '/admin/settings', icon: <Settings className="h-5 w-5" /> },
  { label: 'عن المنصة', href: '/about', icon: <Info className="h-5 w-5" /> },
];

export function Sidebar() {
  const pathname = usePathname();
  const dispatch = useAppDispatch();
  const { user } = useAppSelector((state) => state.auth);
  const { sidebarOpen } = useAppSelector((state) => state.ui);

  const getNavItems = () => {
    if (!user) return [];
    switch (user.role) {
      case 'patient': return patientNav;
      case 'doctor': return doctorNav;
      case 'assistant': return assistantNav;
      case 'admin': return adminNav;
      default: return [];
    }
  };

  const navItems = getNavItems();

  return (
    <>
      {sidebarOpen && (
        <div className="fixed inset-0 bg-black/50 z-30 lg:hidden" onClick={() => dispatch(setSidebarOpen(false))} />
      )}
      <aside
        className={cn(
          'fixed top-16 right-0 z-30 h-[calc(100vh-4rem)] w-64 border-l bg-background transition-transform duration-300 lg:translate-x-0 lg:static lg:z-auto',
          sidebarOpen ? 'translate-x-0' : 'translate-x-full lg:translate-x-0'
        )}
      >
        <nav className="flex flex-col gap-1 p-4 overflow-y-auto h-full scrollbar-thin">
          {navItems.map((item) => {
            const isActive = pathname === item.href || pathname.startsWith(item.href + '/');
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => dispatch(setSidebarOpen(false))}
                className={cn(
                  'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-primary/10 text-primary'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                )}
              >
                {item.icon}
                <span>{item.label}</span>
              </Link>
            );
          })}

          <div className="mt-auto pt-4 border-t">
            <div className="flex items-center gap-3 px-3 py-2.5">
              <Shield className="h-5 w-5 text-muted-foreground" />
              <div className="text-xs text-muted-foreground">
                <p>Doctors Zone v1.0</p>
                <p>منصة حجوزات الأطباء</p>
              </div>
            </div>
          </div>
        </nav>
      </aside>
    </>
  );
}

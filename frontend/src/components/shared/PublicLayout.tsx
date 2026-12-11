'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Footer } from '@/components/shared/Footer';
import { useAppSelector } from '@/hooks/redux';

/**
 * The shell for pages a visitor can browse without an account: doctors and the
 * symptom search. A signed-in user gets the normal dashboard shell instead.
 */
export function PublicLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { token } = useAppSelector((state) => state.auth);

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950 flex flex-col">
      <header className="sticky top-0 z-50 w-full border-b bg-background/95 backdrop-blur">
        <div className="max-w-7xl mx-auto flex h-16 items-center justify-between px-4 md:px-6">
          <Link href="/" className="flex items-center gap-2">
            <span className="text-2xl">🩺</span>
            <span className="text-lg font-bold gradient-primary bg-clip-text text-transparent">Doctors Zone</span>
          </Link>
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            <Link href="/" className="text-muted-foreground hover:text-primary transition-colors">الرئيسية</Link>
            <Link href="/doctors" className="text-foreground hover:text-primary transition-colors">الأطباء</Link>
            <Link href="/smart-search" className="text-muted-foreground hover:text-primary transition-colors">البحث الذكي</Link>
            <Link href="/about" className="text-muted-foreground hover:text-primary transition-colors">عن المنصة</Link>
          </nav>
          <div className="flex items-center gap-2">
            {token ? (
              <Button onClick={() => router.push('/dashboard')}>لوحة التحكم</Button>
            ) : (
              <>
                <Button variant="ghost" onClick={() => router.push('/login')}>تسجيل دخول</Button>
                <Button onClick={() => router.push('/register')}>إنشاء حساب</Button>
              </>
            )}
          </div>
        </div>
      </header>
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 md:p-6 lg:p-8">{children}</main>
      <Footer />
    </div>
  );
}

export default PublicLayout;

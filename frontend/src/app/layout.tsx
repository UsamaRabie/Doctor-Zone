import type { Metadata } from 'next';
import './globals.css';
import { Providers } from '@/components/shared/Providers';

export const metadata: Metadata = {
  title: 'Doctors Zone | منصة حجوزات الأطباء',
  description: 'منصة Doctors Zone لحجز المواعيد الطبية أونلاين - احجز موعدك مع أفضل الأطباء',
  keywords: 'أطباء, حجوزات, مواعيد, طب, عيادات, صحة',
  icons: {
    icon: '/images/logo.svg',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning>
      <body className="font-cairo antialiased" dir="rtl">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}

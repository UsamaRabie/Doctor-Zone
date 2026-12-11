'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Calendar, Search, Shield, Star, ArrowLeft, ChevronLeft, UserCheck, Clock, MessageSquare } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Footer } from '@/components/shared/Footer';
import { useAppSelector } from '@/hooks/redux';
import { useEffect, useState } from 'react';
import { doctorApi } from '@/lib/api';

interface PublicStats {
  doctors: number;
  specialties: number;
  appointments: number;
  patients: number;
}

export default function HomePage() {
  const router = useRouter();
  const { token } = useAppSelector((state) => state.auth);
  const [stats, setStats] = useState<PublicStats | null>(null);

  useEffect(() => {
    if (token) router.push('/dashboard');
  }, [token, router]);

  // Real counts from the database. If they cannot be read, the section is
  // hidden rather than filled with a marketing number.
  useEffect(() => {
    doctorApi
      .getPublicStats()
      .then((res) => setStats(res.data.stats || null))
      .catch(() => setStats(null));
  }, []);

  const statCards = stats
    ? [
        { number: stats.doctors, label: 'طبيب معتمد' },
        { number: stats.specialties, label: 'تخصص طبي' },
        { number: stats.appointments, label: 'موعد محجوز' },
        { number: stats.patients, label: 'مريض مسجل' },
      ]
        .filter((stat) => stat.number > 0)
        .map((stat) => ({ ...stat, number: stat.number.toLocaleString('ar-EG') }))
    : [];

  return (
    <div className="min-h-screen">
      {/* Header */}
      <header className="sticky top-0 z-50 w-full border-b bg-background/95 backdrop-blur">
        <div className="max-w-7xl mx-auto flex h-16 items-center justify-between px-4 md:px-6">
          <Link href="/" className="flex items-center gap-2">
            <span className="text-3xl">🩺</span>
            <span className="text-xl font-bold gradient-primary bg-clip-text text-transparent">Doctors Zone</span>
          </Link>
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            <Link href="/" className="text-foreground hover:text-primary transition-colors">الرئيسية</Link>
            <Link href="/about" className="text-muted-foreground hover:text-primary transition-colors">عن المنصة</Link>
            <Link href="/doctors" className="text-muted-foreground hover:text-primary transition-colors">الأطباء</Link>
          </nav>
          <div className="flex items-center gap-3">
            <Button variant="ghost" onClick={() => router.push('/login')}>تسجيل دخول</Button>
            <Button onClick={() => router.push('/register')}>إنشاء حساب</Button>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 gradient-primary opacity-5" />
        <div className="max-w-7xl mx-auto px-4 py-20 md:py-32">
          <div className="max-w-3xl mx-auto text-center">
            <h1 className="text-4xl md:text-6xl font-bold mb-6 leading-tight">
              منصة <span className="gradient-primary bg-clip-text text-transparent">Doctors Zone</span>
              <br />لحجز المواعيد الطبية
            </h1>
            <p className="text-lg md:text-xl text-muted-foreground mb-10 leading-relaxed">
              ابحث عن أفضل الأطباء في جميع التخصصات، واحجز موعدك بسهولة، وتابع مواعيدك من مكان واحد
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
              <Button size="lg" className="w-48 h-12 text-base" onClick={() => router.push('/register')}>
                اشترك الآن <ChevronLeft className="h-5 w-5 mr-1" />
              </Button>
              <Button size="lg" variant="outline" className="w-48 h-12 text-base" onClick={() => router.push('/doctors')}>
                تصفح الأطباء <Search className="h-5 w-5 mr-1" />
              </Button>
            </div>
          </div>
        </div>
      </section>

      {/* Stats */}
      {statCards.length > 0 && (
      <section className="border-y bg-muted/30">
        <div className="max-w-7xl mx-auto px-4 py-12">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-8 text-center">
            {statCards.map((stat) => (
              <div key={stat.label}>
                <p className="text-3xl md:text-4xl font-bold gradient-primary bg-clip-text text-transparent">{stat.number}</p>
                <p className="text-sm text-muted-foreground mt-1">{stat.label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
      )}

      {/* Features */}
      <section className="max-w-7xl mx-auto px-4 py-16 md:py-24">
        <div className="text-center mb-12 md:mb-16">
          <h2 className="text-3xl md:text-4xl font-bold mb-4">لماذا Doctors Zone؟</h2>
          <p className="text-muted-foreground text-lg max-w-2xl mx-auto">نقدم لك أفضل تجربة لحجز المواعيد الطبية أونلاين</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 md:gap-8">
          {[
            { icon: <Search className="h-8 w-8" />, title: 'بحث متقدم', desc: 'ابحث عن الأطباء حسب التخصص، الموقع، سعر الكشف، والتقييم' },
            { icon: <Calendar className="h-8 w-8" />, title: 'حجز موعد', desc: 'احجز موعدك مع الطبيب المناسب في الوقت الذي يناسبك' },
            { icon: <UserCheck className="h-8 w-8" />, title: 'أطباء معتمدون', desc: 'جميع الأطباء موثقون ومعتمدون من قبل المنصة' },
            { icon: <Star className="h-8 w-8" />, title: 'تقييمات حقيقية', desc: 'اقرأ تقييمات المرضى السابقين واختر أفضل طبيب' },
            { icon: <MessageSquare className="h-8 w-8" />, title: 'تواصل مباشر', desc: 'تواصل مع طبيبك مباشرة عبر الرسائل النصية' },
            { icon: <Shield className="h-8 w-8" />, title: 'خصوصية وأمان', desc: 'بياناتك محمية ومشفرة بأعلى معايير الأمان' },
          ].map((feature) => (
            <div key={feature.title} className="p-6 md:p-8 rounded-2xl border hover:border-primary/50 transition-colors bg-card">
              <div className="h-14 w-14 rounded-xl bg-primary/10 text-primary flex items-center justify-center mb-5">{feature.icon}</div>
              <h3 className="text-lg font-semibold mb-2">{feature.title}</h3>
              <p className="text-sm text-muted-foreground leading-relaxed">{feature.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* CTA */}
      <section className="gradient-primary text-white">
        <div className="max-w-4xl mx-auto px-4 py-16 md:py-24 text-center">
          <h2 className="text-3xl md:text-4xl font-bold mb-4">ابدأ رحلة علاجك الآن</h2>
          <p className="text-blue-100 text-lg mb-8">احجز موعدك في دقيقة، وتابع كل مواعيدك وتقاريرك الطبية من مكان واحد</p>
          <Button size="lg" variant="secondary" className="w-48 h-12 text-base" onClick={() => router.push('/register')}>
            إنشاء حساب مجاني
          </Button>
        </div>
      </section>

      <Footer />
    </div>
  );
}

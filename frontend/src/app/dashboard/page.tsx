'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Calendar, Clock, User, FileText, Star, ArrowLeft, Users, DollarSign, TrendingUp, Activity } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { StatCard } from '@/components/shared/StatCard';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useAppSelector } from '@/hooks/redux';
import { appointmentApi, doctorApi } from '@/lib/api';
import { formatArabicDate, formatTime12h, formatPrice, translateStatus, getStatusColor } from '@/lib/utils';
import { IAppointment, DoctorStats } from '@/types';
import Link from 'next/link';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, LabelList } from 'recharts';

export default function DashboardPage() {
  const { user } = useAppSelector((state) => state.auth);
  const router = useRouter();
  const [appointments, setAppointments] = useState<IAppointment[]>([]);
  const [stats, setStats] = useState<DoctorStats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) { router.push('/login'); return; }
    if (user.role === 'admin') { router.push('/admin/dashboard'); return; }
    // An assistant works the appointment desk; the dashboard is the doctor's.
    if (user.role === 'assistant') { router.push('/appointments'); return; }
    loadDashboard();
  }, [user]);

  // Nothing of the doctor dashboard (earnings, patient counts) may paint for an
  // assistant, even for the frame before the redirect above runs.
  if (user?.role === 'assistant') return null;

  const loadDashboard = async () => {
    try {
      if (user?.role === 'doctor') {
        const [statsRes, apptRes] = await Promise.all([
          doctorApi.getStats(),
          doctorApi.getAppointments({ limit: '10', status: 'confirmed' }),
        ]);
        setStats(statsRes.data.stats);
        setAppointments(apptRes.data.appointments || []);
      } else {
        const res = await appointmentApi.getMyAppointments({ limit: '50' });
        setAppointments(res.data.appointments || []);
      }
    } catch (error) { console.error(error); }
    finally { setLoading(false); }
  };

  if (!user) return <DashboardLayout><div /></DashboardLayout>;

  if (user.role === 'doctor') {
    // Every month is drawn, so a single busy month is a bar among twelve and
    // not one full-height block with an empty frame around it.
    const monthNames = ['يناير', 'فبراير', 'مارس', 'إبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
    const monthlyData = monthNames.map((name, index) => {
      const month = stats?.monthlyAppointments?.find((m) => m._id === index + 1);
      return { name, مواعيد: month?.count || 0, أرباح: month?.revenue || 0 };
    });

    return (
      <DashboardLayout allowedRoles={['doctor']}>
        <div className="space-y-8">
          <div><h1 className="text-3xl font-bold">لوحة التحكم</h1><p className="text-muted-foreground mt-1">مرحباً بك في لوحة تحكم الطبيب</p></div>
          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-32 rounded-xl" />)}</div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <StatCard title="إجمالي المواعيد" value={stats?.totalAppointments || 0} icon={<Calendar className="h-6 w-6" />} className="border-r-4 border-blue-500" />
                <StatCard title="المرضى" value={stats?.totalPatients || 0} icon={<Users className="h-6 w-6" />} className="border-r-4 border-green-500" />
                <StatCard title="المواعيد اليوم" value={stats?.todayAppointments || 0} icon={<Clock className="h-6 w-6" />} className="border-r-4 border-yellow-500" />
                <StatCard title="إجمالي الأرباح" value={formatPrice(stats?.totalRevenue || 0)} icon={<DollarSign className="h-6 w-6" />} className="border-r-4 border-purple-500" />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <StatCard title={`مرضى هذا الشهر (${stats?.thisMonth?.totalPatients || 0})`} value={stats?.thisMonth?.completed || 0} description={`${(stats?.thisMonth?.revenueGrowth || 0) >= 0 ? '+' : ''}${stats?.thisMonth?.revenueGrowth?.toFixed(1) || 0}% عن الشهر الماضي`} icon={<TrendingUp className="h-6 w-6" />} className="border-r-4 border-cyan-500" />
                <StatCard title="مرضى جدد" value={stats?.thisMonth?.newPatients || 0} icon={<User className="h-6 w-6" />} className="border-r-4 border-emerald-500" />
                <StatCard title="مرضى عائدون" value={stats?.thisMonth?.returningPatients || 0} icon={<Users className="h-6 w-6" />} className="border-r-4 border-orange-500" />
                <StatCard title="أرباح هذا الشهر" value={formatPrice(stats?.thisMonth?.revenue || 0)} icon={<DollarSign className="h-6 w-6" />} className="border-r-4 border-pink-500" />
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <Card className="lg:col-span-2">
                  <CardHeader><CardTitle>إحصائيات المواعيد الشهرية</CardTitle></CardHeader>
                  <CardContent>
                    <div className="h-80">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={monthlyData} margin={{ top: 20 }}>
                          <CartesianGrid strokeDasharray="3 3" />
                          <XAxis dataKey="name" /><YAxis allowDecimals={false} />
                          <Tooltip />
                          <Bar dataKey="مواعيد" fill="#3b82f6" radius={[4, 4, 0, 0]}>
                            <LabelList dataKey="مواعيد" position="top" fill="#6b7280" fontSize={12} formatter={(value: number) => (value ? value : '')} />
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader><CardTitle>المواعيد القادمة</CardTitle></CardHeader>
                  <CardContent className="space-y-3">
                    {appointments.length === 0 ? (
                      <div className="text-center py-8 text-muted-foreground text-sm"><Calendar className="h-8 w-8 mx-auto mb-2 opacity-50" />لا توجد مواعيد قادمة</div>
                    ) : (
                      appointments.slice(0, 5).map((appt) => {
                        const patient = appt.patient as any;
                        return (
                          <div key={appt._id} className="flex items-center gap-3 p-3 rounded-lg border text-sm">
                            <div className="flex-1 min-w-0">
                              <p className="font-medium truncate">{patient?.user?.name || 'مريض'}</p>
                              <p className="text-xs text-muted-foreground">{formatArabicDate(appt.date)} - {formatTime12h(appt.startTime)}</p>
                            </div>
                            <Badge className={getStatusColor(appt.status)}>{translateStatus(appt.status)}</Badge>
                          </div>
                        );
                      })
                    )}
                    <Link href="/appointments"><Button variant="outline" className="w-full mt-2" size="sm">عرض الكل</Button></Link>
                  </CardContent>
                </Card>
              </div>
            </>
          )}
        </div>
      </DashboardLayout>
    );
  }

  const upcomingAppointments = appointments.filter((a) => a.status === 'confirmed' || a.status === 'pending').slice(0, 5);
  const statsData = {
    upcoming: appointments.filter((a) => a.status === 'confirmed').length,
    completed: appointments.filter((a) => a.status === 'completed').length,
    pending: appointments.filter((a) => a.status === 'pending').length,
    cancelled: appointments.filter((a) => a.status === 'cancelled').length,
  };

  return (
    <DashboardLayout allowedRoles={['patient']}>
      <div className="space-y-8">
        <div><h1 className="text-3xl font-bold">لوحة التحكم</h1><p className="text-muted-foreground mt-1">مرحباً بك في منصة Doctors Zone</p></div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard title="المواعيد القادمة" value={statsData.upcoming} icon={<Calendar className="h-6 w-6" />} className="border-r-4 border-blue-500" />
          <StatCard title="في الانتظار" value={statsData.pending} icon={<Clock className="h-6 w-6" />} className="border-r-4 border-yellow-500" />
          <StatCard title="مكتملة" value={statsData.completed} icon={<FileText className="h-6 w-6" />} className="border-r-4 border-green-500" />
          <StatCard title="ملغية" value={statsData.cancelled} icon={<Star className="h-6 w-6" />} className="border-r-4 border-red-500" />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Card className="lg:col-span-2">
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>المواعيد القادمة</CardTitle>
              <Link href="/appointments"><Button variant="ghost" size="sm">عرض الكل <ArrowLeft className="h-4 w-4 mr-1" /></Button></Link>
            </CardHeader>
            <CardContent>
              {loading ? (
                <div className="space-y-4">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-20 w-full" />)}</div>
              ) : upcomingAppointments.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <Calendar className="h-12 w-12 mx-auto mb-3 opacity-50" />
                  <p>لا توجد مواعيد قادمة</p>
                  <Link href="/doctors"><Button className="mt-4" size="sm">ابحث عن طبيب</Button></Link>
                </div>
              ) : (
                <div className="space-y-3">
                  {upcomingAppointments.map((appointment) => {
                    const doctor = appointment.doctor as any;
                    return (
                      <div key={appointment._id} className="flex items-center gap-4 p-4 rounded-xl border hover:bg-muted/50 transition-colors">
                        <Avatar src={doctor?.user?.avatar} alt={doctor?.user?.name || 'طبيب'} fallback={(doctor?.user?.name || 'ط')[0]} />
                        <div className="flex-1 min-w-0">
                          <p className="font-medium truncate">د. {doctor?.user?.name || 'غير محدد'}</p>
                          <p className="text-sm text-muted-foreground">{doctor?.specialty} - {doctor?.clinicLocation}</p>
                          <div className="flex items-center gap-2 mt-1 text-xs text-muted-foreground">
                            <span>{formatArabicDate(appointment.date)}</span><span>•</span><span>{formatTime12h(appointment.startTime)}</span>
                          </div>
                        </div>
                        <Badge className={getStatusColor(appointment.status)}>{translateStatus(appointment.status)}</Badge>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>نشاط سريع</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <Link href="/doctors"><Button className="w-full justify-start" variant="outline"><User className="h-4 w-4 ml-2" /> ابحث عن طبيب</Button></Link>
              <Link href="/appointments"><Button className="w-full justify-start" variant="outline"><Calendar className="h-4 w-4 ml-2" /> مواعيدي</Button></Link>
              <Link href="/favorites"><Button className="w-full justify-start" variant="outline"><Star className="h-4 w-4 ml-2" /> الأطباء المفضلون</Button></Link>
              <Link href="/profile"><Button className="w-full justify-start" variant="outline"><User className="h-4 w-4 ml-2" /> الملف الشخصي</Button></Link>
            </CardContent>
          </Card>
        </div>
      </div>
    </DashboardLayout>
  );
}

'use client';

import { useState, useEffect } from 'react';
import { Users, UserCheck, Calendar, DollarSign } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { StatCard } from '@/components/shared/StatCard';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { adminApi } from '@/lib/api';
import { formatPrice } from '@/lib/utils';
import { AdminStats } from '@/types';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, LabelList } from 'recharts';

const COLORS = ['#3b82f6', '#22c55e', '#eab308', '#ef4444', '#a855f7'];

export default function AdminDashboardPage() {
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => { adminApi.getDashboard().then((res) => setStats(res.data.stats)).catch(console.error).finally(() => setLoading(false)); }, []);

  // Every month is drawn, the same way the doctor dashboard does it, so a single
  // busy month is a bar among twelve instead of one block filling the panel.
  const monthNames = ['يناير', 'فبراير', 'مارس', 'إبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  const monthlyData = monthNames.map((name, index) => {
    const month = stats?.monthlyAppointments?.find((m) => m._id === index + 1);
    return { name, مواعيد: month?.count || 0 };
  });
  const specialtyData = stats?.popularSpecialties.map((s) => ({ name: s._id, value: s.count })) || [];

  return (
    <DashboardLayout allowedRoles={['admin']}>
      <div className="space-y-8">
        <div><h1 className="text-3xl font-bold">لوحة تحكم المشرف</h1><p className="text-muted-foreground mt-1">نظرة عامة على المنصة</p></div>
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-32 rounded-xl" />)}</div>
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
              <StatCard title="إجمالي المستخدمين" value={stats?.totalUsers || 0} icon={<Users className="h-6 w-6" />} />
              <StatCard title="الأطباء" value={stats?.totalDoctors || 0} icon={<UserCheck className="h-6 w-6" />} />
              <StatCard title="المرضى" value={stats?.totalPatients || 0} icon={<Users className="h-6 w-6" />} />
              <StatCard title="المواعيد" value={stats?.totalAppointments || 0} icon={<Calendar className="h-6 w-6" />} />
              <StatCard title="الإيرادات" value={formatPrice(stats?.totalRevenue || 0)} icon={<DollarSign className="h-6 w-6" />} />
            </div>
            {stats && stats.pendingDoctors > 0 && (
              <Card className="border-yellow-500 bg-yellow-50 dark:bg-yellow-950"><CardContent className="p-4 flex items-center justify-between">
                <div><p className="font-semibold text-yellow-800 dark:text-yellow-200">⏳ أطباء بانتظار المراجعة</p><p className="text-sm text-yellow-600 dark:text-yellow-400">هناك {stats.pendingDoctors} طبيب بانتظار المراجعة</p></div>
                <a href="/admin/doctors?status=pending" className="px-4 py-2 bg-yellow-500 text-white rounded-lg text-sm hover:bg-yellow-600">مراجعة</a>
              </CardContent></Card>
            )}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <Card><CardHeader><CardTitle>المواعيد الشهرية</CardTitle></CardHeader><CardContent><div className="h-80">
                <ResponsiveContainer width="100%" height="100%"><BarChart data={monthlyData} margin={{ top: 20 }}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="name" /><YAxis allowDecimals={false} /><Tooltip /><Bar dataKey="مواعيد" fill="#3b82f6" radius={[4, 4, 0, 0]}><LabelList dataKey="مواعيد" position="top" fill="#6b7280" fontSize={12} formatter={(value: number) => (value ? value : '')} /></Bar></BarChart></ResponsiveContainer>
              </div></CardContent></Card>
              <Card><CardHeader><CardTitle>التخصصات الأكثر شيوعاً</CardTitle></CardHeader><CardContent><div className="h-80">
                <ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={specialtyData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={100} label>{specialtyData.map((_, index) => <Cell key={index} fill={COLORS[index % COLORS.length]} />)}</Pie><Tooltip /></PieChart></ResponsiveContainer>
              </div></CardContent></Card>
            </div>
          </>
        )}
      </div>
    </DashboardLayout>
  );
}

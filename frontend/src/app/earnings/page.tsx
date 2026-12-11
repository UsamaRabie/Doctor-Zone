'use client';

import { useState, useEffect } from 'react';
import { DollarSign, TrendingUp, Calendar, Users, UserPlus, UserCheck } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { useAppSelector } from '@/hooks/redux';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { StatCard } from '@/components/shared/StatCard';
import { Skeleton } from '@/components/ui/skeleton';
import { doctorApi } from '@/lib/api';
import { formatPrice } from '@/lib/utils';
import { DoctorStats } from '@/types';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';

export default function EarningsPage() {
  const { user } = useAppSelector((state) => state.auth);
  const [stats, setStats] = useState<DoctorStats | null>(null);
  const [loading, setLoading] = useState(true);

  // Earnings are the doctor's own numbers.
  useEffect(() => {
    if (user?.role !== 'doctor') { setLoading(false); return; }
    doctorApi.getStats().then((res) => setStats(res.data.stats)).catch(console.error).finally(() => setLoading(false));
  }, [user?.role]);

  const monthlyData = stats?.monthlyAppointments.map((m) => ({
    name: ['يناير', 'فبراير', 'مارس', 'إبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'][m._id - 1],
    أرباح: m.revenue, مواعيد: m.count,
  })) || [];

  const totalRevenue = stats?.totalRevenue || 0;

  return (
    <DashboardLayout allowedRoles={['doctor']}>
      <div className="space-y-8">
        <div><h1 className="text-3xl font-bold">الأرباح</h1><p className="text-muted-foreground mt-1">إحصائيات الأرباح والإيرادات</p></div>
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-32 rounded-xl" />)}</div>
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <StatCard title="إجمالي الأرباح" value={formatPrice(totalRevenue)} icon={<DollarSign className="h-6 w-6" />} className="border-r-4 border-green-500" />
              <StatCard title="المواعيد المكتملة" value={stats?.completedAppointments || 0} icon={<Calendar className="h-6 w-6" />} className="border-r-4 border-blue-500" />
              <StatCard title="متوسط العائد لكل موعد" value={formatPrice(totalRevenue / (stats?.completedAppointments || 1))} icon={<TrendingUp className="h-6 w-6" />} className="border-r-4 border-purple-500" />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <StatCard title="إجمالي المرضى" value={stats?.totalPatients || 0} icon={<Users className="h-6 w-6" />} className="border-r-4 border-sky-500" />
              <StatCard title="مرضى جدد هذا الشهر" value={stats?.thisMonth?.newPatients || 0} icon={<UserPlus className="h-6 w-6" />} className="border-r-4 border-orange-500" />
              <StatCard title="مرضى عائدون هذا الشهر" value={stats?.thisMonth?.returningPatients || 0} icon={<UserCheck className="h-6 w-6" />} className="border-r-4 border-teal-500" />
            </div>
            <Card><CardHeader><CardTitle>الأرباح الشهرية</CardTitle></CardHeader>
              <CardContent><div className="h-80">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={monthlyData}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="name" /><YAxis /><Tooltip formatter={(value: number) => formatPrice(value)} /><Bar dataKey="أرباح" fill="#22c55e" radius={[4, 4, 0, 0]} /></BarChart>
                </ResponsiveContainer>
              </div></CardContent>
            </Card>
          </>
        )}
      </div>
    </DashboardLayout>
  );
}

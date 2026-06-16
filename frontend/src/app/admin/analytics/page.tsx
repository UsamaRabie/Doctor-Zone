'use client';

import { useState, useEffect } from 'react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { adminApi } from '@/lib/api';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, LineChart, Line } from 'recharts';

const COLORS = ['#3b82f6', '#22c55e', '#eab308', '#ef4444', '#a855f7', '#ec4899', '#14b8a6', '#f97316'];

export default function AnalyticsPage() {
  const [analytics, setAnalytics] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => { adminApi.getAnalytics().then((res) => setAnalytics(res.data.analytics)).catch(console.error).finally(() => setLoading(false)); }, []);

  const statusData = analytics?.appointmentStats?.map((s: any) => ({ name: s._id === 'completed' ? 'مكتمل' : s._id === 'pending' ? 'قيد الانتظار' : s._id === 'confirmed' ? 'مؤكد' : 'ملغي', value: s.count })) || [];
  const specialtyData = analytics?.doctorStats?.map((s: any) => ({ name: s._id, value: s.count })) || [];
  const userGrowthData = analytics?.userStats?.map((u: any) => ({ name: ['يناير', 'فبراير', 'مارس', 'إبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'][u._id - 1], مستخدمين: u.count })) || [];

  return (
    <DashboardLayout allowedRoles={['admin']}>
      <div className="space-y-6">
        <div><h1 className="text-3xl font-bold">التقارير والإحصائيات</h1></div>
        {loading ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-80 rounded-xl" />)}</div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card><CardHeader><CardTitle>حالة المواعيد</CardTitle></CardHeader><CardContent><div className="h-80">
              <ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={statusData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={100} label>{statusData.map((_: any, i: number) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}</Pie><Tooltip /></PieChart></ResponsiveContainer>
            </div></CardContent></Card>
            <Card><CardHeader><CardTitle>التخصصات الطبية</CardTitle></CardHeader><CardContent><div className="h-80">
              <ResponsiveContainer width="100%" height="100%"><BarChart data={specialtyData} layout="vertical"><CartesianGrid strokeDasharray="3 3" /><XAxis type="number" /><YAxis type="category" dataKey="name" width={100} /><Tooltip /><Bar dataKey="value" fill="#3b82f6" radius={[0, 4, 4, 0]} /></BarChart></ResponsiveContainer>
            </div></CardContent></Card>
            <Card><CardHeader><CardTitle>نمو المستخدمين</CardTitle></CardHeader><CardContent><div className="h-80">
              <ResponsiveContainer width="100%" height="100%"><LineChart data={userGrowthData}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="name" /><YAxis /><Tooltip /><Line type="monotone" dataKey="مستخدمين" stroke="#22c55e" strokeWidth={2} /></LineChart></ResponsiveContainer>
            </div></CardContent></Card>
            <Card><CardHeader><CardTitle>التخصصات (عدد الأطباء)</CardTitle></CardHeader><CardContent><div className="h-80">
              <ResponsiveContainer width="100%" height="100%"><BarChart data={specialtyData}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="name" angle={-45} textAnchor="end" height={80} /><YAxis /><Tooltip /><Bar dataKey="value" fill="#a855f7" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer>
            </div></CardContent></Card>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}

'use client';

import { useState, useEffect } from 'react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { adminApi } from '@/lib/api';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, LineChart, Line, LabelList } from 'recharts';

const COLORS = ['#3b82f6', '#22c55e', '#eab308', '#ef4444', '#a855f7', '#ec4899', '#14b8a6', '#f97316'];

export default function AnalyticsPage() {
  const [analytics, setAnalytics] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => { adminApi.getAnalytics().then((res) => setAnalytics(res.data.analytics)).catch(console.error).finally(() => setLoading(false)); }, []);

  const monthNames = ['يناير', 'فبراير', 'مارس', 'إبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  const statusData = analytics?.appointmentStats?.map((s: any) => ({ name: s._id === 'completed' ? 'مكتمل' : s._id === 'pending' ? 'قيد الانتظار' : s._id === 'confirmed' ? 'مؤكد' : 'ملغي', value: s.count })) || [];
  // Sorted by size so the biggest specialty is the first bar, and every chart is
  // built from the full twelve months rather than only the rows the API returned:
  // a single month of data used to leave a line chart with one lonely point.
  const specialtyData = (analytics?.doctorStats?.map((s: any) => ({ name: s._id, value: s.count })) || [])
    .sort((a: any, b: any) => b.value - a.value || String(a.name).localeCompare(String(b.name), 'ar'));
  const specialtyFeeData = (analytics?.doctorStats?.map((s: any) => ({ name: s._id, value: Math.round(s.avgFee || 0) })) || [])
    .sort((a: any, b: any) => b.value - a.value || String(a.name).localeCompare(String(b.name), 'ar'));
  const userGrowthData = monthNames.map((name, index) => {
    const month = analytics?.userStats?.find((u: any) => u._id === index + 1);
    return { name, مستخدمين: month?.count || 0 };
  });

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
            <Card><CardHeader><CardTitle>التخصصات الطبية</CardTitle></CardHeader><CardContent><div className="h-80" style={{ direction: 'ltr' }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={specialtyData} layout="vertical" margin={{ top: 4, right: 32, bottom: 4, left: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis type="number" allowDecimals={false} domain={[0, (dataMax: number) => Math.max(1, dataMax + 1)]} />
                  <YAxis type="category" dataKey="name" width={165} interval={0} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="value" fill="#3b82f6" radius={[0, 4, 4, 0]}>
                    <LabelList dataKey="value" position="right" fill="#6b7280" fontSize={12} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div></CardContent></Card>
            <Card><CardHeader><CardTitle>نمو المستخدمين</CardTitle></CardHeader><CardContent><div className="h-80">
              <ResponsiveContainer width="100%" height="100%"><LineChart data={userGrowthData} margin={{ top: 10, right: 12 }}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="name" /><YAxis allowDecimals={false} /><Tooltip /><Line type="monotone" dataKey="مستخدمين" stroke="#22c55e" strokeWidth={2} dot={{ r: 4 }} /></LineChart></ResponsiveContainer>
            </div></CardContent></Card>
            <Card><CardHeader><CardTitle>متوسط سعر الكشف حسب التخصص</CardTitle></CardHeader><CardContent><div className="h-80" style={{ direction: 'ltr' }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={specialtyFeeData} layout="vertical" margin={{ top: 4, right: 56, bottom: 4, left: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis type="number" allowDecimals={false} />
                  <YAxis type="category" dataKey="name" width={165} interval={0} tick={{ fontSize: 12 }} />
                  <Tooltip formatter={(value: number) => `${value} ج.م`} />
                  <Bar dataKey="value" fill="#a855f7" radius={[0, 4, 4, 0]}>
                    <LabelList dataKey="value" position="right" fill="#6b7280" fontSize={12} formatter={(value: number) => `${value} ج.م`} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div></CardContent></Card>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}

'use client';

import { useState, useEffect } from 'react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { adminApi } from '@/lib/api';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, PieChart, Pie, Cell, LineChart, Line, LabelList } from 'recharts';

const COLORS = ['#3b82f6', '#22c55e', '#eab308', '#ef4444', '#a855f7', '#ec4899', '#14b8a6', '#f97316'];

/**
 * The specialty cards share one horizontal axis, so they share the measuring
 * that keeps the names readable. The width is taken from the card itself: room
 * for the longest name, but never more than 45% of the card, and a name that
 * still does not fit wraps onto a second line instead of running off the edge.
 */
function useSpecialtyAxis(names: string[]) {
  // A callback ref, not useRef: the chart only mounts once the analytics have
  // loaded, so the box has to be measured when it appears, not on first render.
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    if (!box) return;
    const measure = () => setWidth(box.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, [box]);

  const fontSize = width && width < 420 ? 10 : 12;
  const longest = names.reduce((length, name) => Math.max(length, String(name).length), 0);
  const needed = Math.ceil(longest * fontSize * 0.58) + 12;
  const axisWidth = Math.max(48, Math.min(needed, Math.round((width || 320) * 0.45)));

  return { boxRef: setBox, ready: width > 0, axisWidth, fontSize };
}

function WrappedTick({ x, y, payload, width, fontSize }: any) {
  const maxChars = Math.max(4, Math.floor((width - 10) / (fontSize * 0.58)));
  const lines: string[] = [];
  let line = '';
  for (const word of String(payload?.value ?? '').split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && next.length > maxChars) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);

  const shown = lines.slice(0, 2);
  const step = fontSize + 2;
  const top = y - ((shown.length - 1) * step) / 2;
  return (
    <g>
      {shown.map((text, index) => (
        <text key={index} x={x - 6} y={top + index * step} textAnchor="end" dominantBaseline="middle" fill="#6b7280" fontSize={fontSize}>
          {text}
        </text>
      ))}
    </g>
  );
}

export default function AnalyticsPage() {
  const [analytics, setAnalytics] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => { adminApi.getAnalytics().then((res) => setAnalytics(res.data.analytics)).catch(console.error).finally(() => setLoading(false)); }, []);

  const monthNames = ['يناير', 'فبراير', 'مارس', 'إبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  const statusData = analytics?.appointmentStats?.map((s: any) => ({ name: s._id === 'completed' ? 'مكتمل' : s._id === 'pending' ? 'قيد الانتظار' : s._id === 'confirmed' ? 'مؤكد' : 'ملغي', value: s.count })) || [];
  // The bar is the number of bookings each specialty actually carries, not the
  // number of doctors: one doctor per specialty made every bar the same length.
  // Specialties with no bookings yet stay on the chart at zero.
  const specialtyData = (analytics?.doctorStats?.map((s: any) => ({
    name: s._id,
    doctors: s.count || 0,
    appointments: analytics?.specialtyStats?.find((a: any) => a._id === s._id)?.count || 0,
  })) || []).sort((a: any, b: any) => b.appointments - a.appointments || b.doctors - a.doctors || String(a.name).localeCompare(String(b.name), 'ar'));
  const specialtyFeeData = (analytics?.doctorStats?.map((s: any) => ({ name: s._id, value: Math.round(s.avgFee || 0) })) || [])
    .sort((a: any, b: any) => b.value - a.value || String(a.name).localeCompare(String(b.name), 'ar'));
  const userGrowthData = monthNames.map((name, index) => {
    const month = analytics?.userStats?.find((u: any) => u._id === index + 1);
    return { name, مستخدمين: month?.count || 0 };
  });

  const specialtyNames = specialtyData.map((d: any) => String(d.name));
  const specialtyAxis = useSpecialtyAxis(specialtyNames);
  const specialtyMax = Math.max(1, ...specialtyData.map((d: any) => Math.max(d.doctors, d.appointments)));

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
            <Card><CardHeader><CardTitle>التخصصات: الأطباء والمواعيد</CardTitle></CardHeader><CardContent><div ref={specialtyAxis.boxRef} className="h-80" style={{ direction: 'ltr' }}>
              {specialtyAxis.ready && (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={specialtyData} layout="vertical" margin={{ top: 4, right: 40, bottom: 4, left: 4 }} barGap={2}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis type="number" allowDecimals={false} domain={[0, specialtyMax]} />
                    <YAxis type="category" dataKey="name" width={specialtyAxis.axisWidth} interval={0} tick={<WrappedTick width={specialtyAxis.axisWidth} fontSize={specialtyAxis.fontSize} />} />
                    <Tooltip />
                    <Legend verticalAlign="top" height={26} iconSize={10} wrapperStyle={{ fontSize: specialtyAxis.fontSize }} />
                    <Bar dataKey="doctors" name="أطباء" fill="#a855f7" radius={[0, 4, 4, 0]} />
                    <Bar dataKey="appointments" name="مواعيد" fill="#3b82f6" radius={[0, 4, 4, 0]}>
                      <LabelList dataKey="appointments" position="right" fill="#6b7280" fontSize={specialtyAxis.fontSize} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div></CardContent></Card>
            <Card><CardHeader><CardTitle>نمو المستخدمين</CardTitle></CardHeader><CardContent><div className="h-80">
              <ResponsiveContainer width="100%" height="100%"><LineChart data={userGrowthData} margin={{ top: 10, right: 12 }}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="name" /><YAxis allowDecimals={false} /><Tooltip /><Line type="monotone" dataKey="مستخدمين" stroke="#22c55e" strokeWidth={2} dot={{ r: 4 }} /></LineChart></ResponsiveContainer>
            </div></CardContent></Card>
            <Card><CardHeader><CardTitle>متوسط سعر الكشف حسب التخصص</CardTitle></CardHeader><CardContent><div className="h-80" style={{ direction: 'ltr' }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={specialtyFeeData} layout="vertical" margin={{ top: 4, right: 60, bottom: 4, left: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis type="number" allowDecimals={false} />
                  <YAxis type="category" dataKey="name" width={specialtyAxis.axisWidth} interval={0} tick={<WrappedTick width={specialtyAxis.axisWidth} fontSize={specialtyAxis.fontSize} />} />
                  <Tooltip formatter={(value: number) => `${value} ج.م`} />
                  <Bar dataKey="value" fill="#a855f7" radius={[0, 4, 4, 0]}>
                    <LabelList dataKey="value" position="right" fill="#6b7280" fontSize={specialtyAxis.fontSize} formatter={(value: number) => `${value} ج.م`} />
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

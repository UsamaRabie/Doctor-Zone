'use client';

import { useState, useEffect } from 'react';
import { Check } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Avatar } from '@/components/ui/avatar';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { adminApi } from '@/lib/api';
import toast from 'react-hot-toast';

export default function AdminDoctorsPage() {
  const [doctors, setDoctors] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState('');

  useEffect(() => { loadDoctors(); }, [status]);

  const loadDoctors = async () => {
    setLoading(true);
    try {
      const params: Record<string, string | number> = {};
      if (status) params.status = status;
      const res = await adminApi.getDoctors(params);
      setDoctors(res.data.doctors);
    } catch (error) { console.error(error); }
    finally { setLoading(false); }
  };

  const toggleVerify = async (id: string) => {
    try { await adminApi.verifyDoctor(id); toast.success('تم تحديث حالة الطبيب'); loadDoctors(); }
    catch (error) { console.error(error); }
  };

  const toggleStatus = async (id: string) => {
    try { await adminApi.toggleUserStatus(id); toast.success('تم تحديث حالة المستخدم'); loadDoctors(); }
    catch (error) { console.error(error); }
  };

  return (
    <DashboardLayout allowedRoles={['admin']}>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div><h1 className="text-3xl font-bold">إدارة الأطباء</h1><p className="text-muted-foreground mt-1">مراجعة وإدارة حسابات الأطباء</p></div>
          <Select options={[{ value: '', label: 'الكل' }, { value: 'pending', label: 'قيد المراجعة' }, { value: 'approved', label: 'معتمد' }]} value={status} onChange={(e) => setStatus(e.target.value)} className="w-40" />
        </div>
        {loading ? (
          <div className="space-y-4">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-24 w-full rounded-xl" />)}</div>
        ) : (
          <div className="space-y-3">
            {doctors.map((doc: any) => (
              <Card key={doc._id}><CardContent className="p-4 flex items-center gap-4">
                <Avatar src={doc.user?.avatar} alt={doc.user?.name} fallback={(doc.user?.name || 'ط')[0]} size="lg" />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="font-semibold">د. {doc.user?.name}</h3>
                    <Badge variant={doc.isApproved ? 'success' : 'warning'}>{doc.isApproved ? 'معتمد' : 'قيد المراجعة'}</Badge>
                    <Badge variant={doc.user?.isActive ? 'success' : 'destructive'}>{doc.user?.isActive ? 'نشط' : 'موقوف'}</Badge>
                  </div>
                  <p className="text-sm text-muted-foreground">{doc.specialty} - {doc.clinicLocation}</p>
                  <p className="text-xs text-muted-foreground">{doc.email} | {doc.user?.phone || 'لا يوجد رقم'}</p>
                </div>
                <div className="flex gap-2">
                  {!doc.isApproved && <Button size="sm" variant="success" onClick={() => toggleVerify(doc._id)}><Check className="h-4 w-4 ml-1" /> اعتماد</Button>}
                  <Button size="sm" variant={doc.isApproved ? 'destructive' : 'outline'} onClick={() => toggleVerify(doc._id)}>{doc.isApproved ? 'إلغاء الاعتماد' : 'اعتماد'}</Button>
                  <Button size="sm" variant={doc.user?.isActive ? 'destructive' : 'outline'} onClick={() => toggleStatus(doc.user?._id)}>{doc.user?.isActive ? 'تعطيل' : 'تفعيل'}</Button>
                </div>
              </CardContent></Card>
            ))}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}

'use client';

import { useState, useEffect } from 'react';
import { Ban, Check, Search } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Avatar } from '@/components/ui/avatar';
import { Skeleton } from '@/components/ui/skeleton';
import { adminApi } from '@/lib/api';
import toast from 'react-hot-toast';

const roleLabels: Record<string, string> = {
  patient: 'مريض',
  doctor: 'طبيب',
  assistant: 'مساعد',
  admin: 'مشرف',
};

export default function AdminUsersPage() {
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'patient' | 'doctor' | 'assistant' | 'admin'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const loadUsers = async (role?: string, search?: string) => {
    setLoading(true);
    try {
      const params: Record<string, string | number> = { limit: '100' };
      if (role && role !== 'all') params.role = role;
      if (search) params.search = search;
      const res = await adminApi.getAllUsers(params);
      setUsers(res.data.users || []);
    } catch (error) { console.error(error); }
    finally { setLoading(false); }
  };

  useEffect(() => { loadUsers(); }, []);

  useEffect(() => { const t = setTimeout(() => loadUsers(filter, searchQuery), 300); return () => clearTimeout(t); }, [filter, searchQuery]);

  const toggleStatus = async (id: string) => {
    try { await adminApi.toggleUserStatus(id); toast.success('تم تحديث حالة المستخدم'); loadUsers(filter, searchQuery); }
    catch (error) { console.error(error); }
  };

  return (
    <DashboardLayout allowedRoles={['admin']}>
      <div className="space-y-6">
        <div><h1 className="text-3xl font-bold">إدارة المستخدمين</h1><p className="text-muted-foreground mt-1">حظر أو تفعيل حسابات المرضى والأطباء</p></div>
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder="ابحث باسم المستخدم..." className="pr-10" />
          </div>
          <div className="flex gap-2">
            {(['all', 'patient', 'doctor', 'assistant', 'admin'] as const).map((r) => (
              <button key={r} onClick={() => setFilter(r)} className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${filter === r ? 'bg-primary text-white' : 'bg-muted hover:bg-muted/70'}`}>
                {r === 'all' ? 'الكل' : r === 'patient' ? 'مرضى' : r === 'doctor' ? 'أطباء' : r === 'assistant' ? 'مساعدين' : 'مشرفين'}
              </button>
            ))}
          </div>
        </div>
        {loading ? (
          <div className="space-y-4">{[1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-20 w-full rounded-xl" />)}</div>
        ) : (
          <div className="space-y-3">
            {users.map((u: any) => (
              <Card key={u._id}><CardContent className="p-4 flex items-center gap-4">
                <Avatar src={u.avatar} alt={u.name} fallback={(u.name || '?')[0]} size="md" />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-semibold">{u.name}</h3>
                    <Badge variant={u.isActive ? 'success' : 'destructive'}>{u.isActive ? 'نشط' : 'محظور'}</Badge>
                    <Badge variant="outline">{roleLabels[u.role] || u.role}</Badge>
                  </div>
                  <p className="text-sm text-muted-foreground">{u.email}</p>
                  <p className="text-xs text-muted-foreground">تاريخ التسجيل: {new Date(u.createdAt).toLocaleDateString('ar-EG')}</p>
                </div>
                {u.role !== 'admin' && (
                  <Button size="sm" variant={u.isActive ? 'destructive' : 'outline'} onClick={() => toggleStatus(u._id)}>
                    {u.isActive ? <Ban className="h-4 w-4 ml-1" /> : <Check className="h-4 w-4 ml-1" />}{u.isActive ? 'حظر' : 'إلغاء الحظر'}
                  </Button>
                )}
              </CardContent></Card>
            ))}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}

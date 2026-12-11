'use client';

import { useState, useEffect } from 'react';
import { UserPlus, Trash2, KeyRound, ShieldCheck, ShieldOff } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { useAppSelector } from '@/hooks/redux';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { Avatar } from '@/components/ui/avatar';
import { doctorApi } from '@/lib/api';
import toast from 'react-hot-toast';

export const dynamic = 'force-dynamic';

interface Assistant {
  _id: string;
  name: string;
  email: string;
  phone?: string;
  avatar?: string;
  isActive: boolean;
  createdAt: string;
}

export default function AssistantsPage() {
  const { user } = useAppSelector((state) => state.auth);
  const [assistants, setAssistants] = useState<Assistant[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Assistant | null>(null);
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '' });
  const [saving, setSaving] = useState(false);

  // Only the doctor manages assistants.
  useEffect(() => { if (user?.role === 'doctor') load(); }, [user?.role]);

  const load = async () => {
    try {
      const res = await doctorApi.getAssistants();
      setAssistants(res.data.assistants || []);
    } catch (error) { console.error(error); }
    finally { setLoading(false); }
  };

  const openAdd = () => {
    setEditing(null);
    setForm({ name: '', email: '', phone: '', password: '' });
    setShowModal(true);
  };

  const openEdit = (assistant: Assistant) => {
    setEditing(assistant);
    setForm({ name: assistant.name, email: assistant.email, phone: assistant.phone || '', password: '' });
    setShowModal(true);
  };

  const handleSave = async () => {
    if (form.name.trim().length < 2) { toast.error('اسم المساعد مطلوب'); return; }
    if (!editing && !/^\S+@\S+\.\S+$/.test(form.email)) { toast.error('يرجى إدخال بريد إلكتروني صحيح'); return; }
    if (!editing && form.password.length < 6) { toast.error('كلمة المرور 6 أحرف على الأقل'); return; }
    if (editing && form.password && form.password.length < 6) { toast.error('كلمة المرور 6 أحرف على الأقل'); return; }

    setSaving(true);
    try {
      if (editing) {
        await doctorApi.updateAssistant(editing._id, {
          name: form.name.trim(),
          phone: form.phone.trim(),
          ...(form.password ? { password: form.password } : {}),
        });
        toast.success('تم تحديث بيانات المساعد');
      } else {
        await doctorApi.addAssistant({
          name: form.name.trim(),
          email: form.email.trim(),
          phone: form.phone.trim() || undefined,
          password: form.password,
        });
        toast.success('تم إضافة المساعد');
      }
      setShowModal(false);
      load();
    } catch (error) { console.error(error); } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (assistant: Assistant) => {
    try {
      await doctorApi.updateAssistant(assistant._id, { isActive: !assistant.isActive });
      toast.success(assistant.isActive ? 'تم إيقاف المساعد' : 'تم تفعيل المساعد');
      load();
    } catch (error) { console.error(error); }
  };

  const remove = async (assistant: Assistant) => {
    if (!confirm(`حذف المساعد ${assistant.name}؟ لن يستطيع الدخول بعد ذلك.`)) return;
    try {
      await doctorApi.deleteAssistant(assistant._id);
      toast.success('تم حذف المساعد');
      load();
    } catch (error) { console.error(error); }
  };

  return (
    <DashboardLayout allowedRoles={['doctor']}>
      <div className="space-y-6">
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div>
            <h1 className="text-3xl font-bold">المساعدون</h1>
            <p className="text-muted-foreground mt-1">
              أضف مساعدين يساعدونك في متابعة مواعيدك. كل مساعد يرى مواعيدك أنت فقط، ولا يرى أرباحك ولا يعدّل جدولك.
            </p>
          </div>
          <Button onClick={openAdd}><UserPlus className="h-4 w-4 ml-2" />إضافة مساعد</Button>
        </div>

        {loading ? (
          <div className="space-y-3">{[1, 2].map((i) => <div key={i} className="h-20 rounded-xl bg-muted animate-pulse" />)}</div>
        ) : assistants.length === 0 ? (
          <Card>
            <CardContent className="py-16 text-center">
              <UserPlus className="h-16 w-16 mx-auto mb-4 text-muted-foreground/50" />
              <h2 className="text-xl font-semibold mb-2">ما عندك مساعدين</h2>
              <p className="text-muted-foreground mb-6">أضف مساعداً ليستقبل طلبات المرضى ويؤكد أو يرفض المواعيد بدلاً عنك</p>
              <Button onClick={openAdd}><UserPlus className="h-4 w-4 ml-2" />إضافة مساعد</Button>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {assistants.map((assistant) => (
              <Card key={assistant._id}>
                <CardContent className="p-4 md:p-5 flex flex-col md:flex-row md:items-center gap-4">
                  <Avatar src={assistant.avatar} alt={assistant.name} fallback={assistant.name.charAt(0)} size="lg" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="font-semibold">{assistant.name}</h3>
                      <span className={`text-xs px-2 py-0.5 rounded-full border ${assistant.isActive ? 'bg-green-50 border-green-300 text-green-700' : 'bg-gray-100 border-gray-300 text-gray-600'}`}>
                        {assistant.isActive ? 'نشط' : 'موقوف'}
                      </span>
                    </div>
                    <p className="text-sm text-muted-foreground" dir="ltr">{assistant.email}</p>
                    {assistant.phone && <p className="text-sm text-muted-foreground" dir="ltr">{assistant.phone}</p>}
                  </div>
                  <div className="flex gap-2 flex-wrap">
                    <Button size="sm" variant="outline" onClick={() => openEdit(assistant)}>
                      <KeyRound className="h-4 w-4 ml-1" />تعديل
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => toggleActive(assistant)}>
                      {assistant.isActive
                        ? <><ShieldOff className="h-4 w-4 ml-1" />إيقاف</>
                        : <><ShieldCheck className="h-4 w-4 ml-1" />تفعيل</>}
                    </Button>
                    <Button size="sm" variant="destructive" onClick={() => remove(assistant)}>
                      <Trash2 className="h-4 w-4 ml-1" />حذف
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      <Modal isOpen={showModal} onClose={() => setShowModal(false)} title={editing ? 'تعديل مساعد' : 'إضافة مساعد'} size="md">
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1.5">الاسم</label>
            <input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
              placeholder="اسم المساعد"
            />
          </div>
          {!editing && (
            <div>
              <label className="block text-sm font-medium mb-1.5">البريد الإلكتروني</label>
              <input
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                placeholder="assistant@example.com"
                dir="ltr"
              />
            </div>
          )}
          <div>
            <label className="block text-sm font-medium mb-1.5">رقم الهاتف (اختياري)</label>
            <input
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
              placeholder="01xxxxxxxxx"
              dir="ltr"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1.5">{editing ? 'كلمة مرور جديدة (اختياري)' : 'كلمة المرور'}</label>
            <input
              type="password"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
              placeholder="6 أحرف على الأقل"
              dir="ltr"
            />
            <p className="text-xs text-muted-foreground mt-1">سلّم هذه البيانات للمساعد، ويقدر يغيّرها بنفسه من صفحة الملف الشخصي.</p>
          </div>
          <div className="flex gap-3 pt-2">
            <Button variant="outline" className="flex-1" onClick={() => setShowModal(false)}>إلغاء</Button>
            <Button className="flex-1" onClick={handleSave} loading={saving}>{editing ? 'حفظ' : 'إضافة'}</Button>
          </div>
        </div>
      </Modal>
    </DashboardLayout>
  );
}

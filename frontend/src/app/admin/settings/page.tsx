'use client';

import { useState, useEffect } from 'react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Avatar } from '@/components/ui/avatar';
import { authApi, adminApi } from '@/lib/api';
import { Save, Camera, Lock, CheckCircle, AlertCircle, MessageSquare } from 'lucide-react';
import toast from 'react-hot-toast';

export const dynamic = 'force-dynamic';

export default function AdminSettingsPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [avatar, setAvatar] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // WhatsApp settings
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [whatsappBusinessId, setWhatsappBusinessId] = useState('');
  const [whatsappToken, setWhatsappToken] = useState('');
  const [whatsappTokenSet, setWhatsappTokenSet] = useState(false);
  const [settingsLoading, setSettingsLoading] = useState(true);

  useEffect(() => {
    loadProfile();
    loadSettings();
  }, []);

  const loadProfile = async () => {
    try {
      const res = await authApi.getMe();
      const u = res.data.user;
      setName(u.name || '');
      setEmail(u.email || '');
      setPhone(u.phone || '');
      setAvatar(u.avatar || '');
    } catch (error) {
      console.error(error);
    }
  };

  const loadSettings = async () => {
    try {
      const res = await adminApi.getSettings();
      const s = res.data.settings;
      if (s) {
        setWhatsappNumber(s.whatsappNumber || '');
        setWhatsappBusinessId(s.whatsappBusinessId || '');
        // The API never returns the token itself, only whether one is stored.
        setWhatsappToken('');
        setWhatsappTokenSet(!!s.whatsappTokenSet);
      }
    } catch (e) { console.error(e); }
    finally { setSettingsLoading(false); }
  };

  const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) setAvatarFile(file);
  };

  const handleUpdateProfile = async () => {
    setLoading(true);
    setMessage(null);
    try {
      const formData = new FormData();
      formData.append('name', name);
      formData.append('phone', phone);
      if (avatarFile) formData.append('avatar', avatarFile);
      await authApi.updateProfile(formData);
      setMessage({ type: 'success', text: 'تم تحديث البيانات بنجاح' });
      loadProfile();
    } catch (error: any) {
      setMessage({ type: 'error', text: error.response?.data?.message || 'حدث خطأ أثناء التحديث' });
    }
    setLoading(false);
  };

  const handleChangePassword = async () => {
    if (newPassword !== confirmPassword) {
      setMessage({ type: 'error', text: 'كلمة المرور الجديدة غير متطابقة مع التأكيد' });
      return;
    }
    if (newPassword.length < 6) {
      setMessage({ type: 'error', text: 'كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل' });
      return;
    }
    setLoading(true);
    setMessage(null);
    try {
      const formData = new FormData();
      formData.append('name', name);
      formData.append('phone', phone);
      formData.append('currentPassword', currentPassword);
      formData.append('newPassword', newPassword);
      await authApi.updateProfile(formData);
      setMessage({ type: 'success', text: 'تم تغيير كلمة المرور بنجاح' });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (error: any) {
      setMessage({ type: 'error', text: error.response?.data?.message || 'حدث خطأ أثناء تغيير كلمة المرور' });
    }
    setLoading(false);
  };

  const handleSaveWhatsApp = async () => {
    setSettingsLoading(true);
    try {
      await adminApi.updateSettings({
        whatsappNumber,
        whatsappBusinessId,
        ...(whatsappToken.trim() ? { whatsappToken: whatsappToken.trim() } : {}),
      });
      toast.success('تم تحديث إعدادات الواتساب بنجاح');
      loadSettings();
    } catch (e) { console.error(e); toast.error('حدث خطأ'); }
    finally { setSettingsLoading(false); }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6 max-w-2xl">
        <h1 className="text-2xl font-bold">الإعدادات</h1>

        {message && (
          <div className={`flex items-center gap-2 p-3 rounded-lg text-sm ${message.type === 'success' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>
            {message.type === 'success' ? <CheckCircle className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
            {message.text}
          </div>
        )}

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">الملف الشخصي</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-4">
              <Avatar src={avatar} alt={name} fallback={name?.charAt(0) || '?'} size="lg" />
              <label className="cursor-pointer">
                <div className="flex items-center gap-2 text-sm text-primary hover:underline">
                  <Camera className="h-4 w-4" />
                  تغيير الصورة
                </div>
                <input type="file" accept="image/*" onChange={handleAvatarChange} className="hidden" />
              </label>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">الاسم</label>
              <Input value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">البريد الإلكتروني</label>
              <Input value={email} disabled className="opacity-60" />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">رقم الهاتف</label>
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
            <Button onClick={handleUpdateProfile} disabled={loading}>
              <Save className="h-4 w-4 ml-2" />
              حفظ التغييرات
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">تغيير كلمة المرور</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <label className="block text-sm font-medium mb-1">كلمة المرور الحالية</label>
              <Input type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">كلمة المرور الجديدة</label>
              <Input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">تأكيد كلمة المرور الجديدة</label>
              <Input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
            </div>
            <Button onClick={handleChangePassword} disabled={loading || !currentPassword || !newPassword}>
              <Lock className="h-4 w-4 ml-2" />
              تغيير كلمة المرور
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <MessageSquare className="h-5 w-5 text-green-500" />
              إعدادات واتساب
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">الرقم اللي هتتبعت منه رسايل التذكير للمرضى على واتساب</p>
            <div>
              <label className="block text-sm font-medium mb-1">رقم واتساب (مثال: 201095673814)</label>
              <Input value={whatsappNumber} onChange={(e) => setWhatsappNumber(e.target.value)} placeholder="201095673814" dir="ltr" />
              <p className="text-xs text-muted-foreground mt-1">يكتب بدون صفر ولا +، مثال: 201099763724</p>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">WhatsApp Business ID (اختياري)</label>
              <Input value={whatsappBusinessId} onChange={(e) => setWhatsappBusinessId(e.target.value)} placeholder="معرف الحساب التجاري" dir="ltr" />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">WhatsApp Token (اختياري)</label>
              <Input value={whatsappToken} onChange={(e) => setWhatsappToken(e.target.value)} placeholder={whatsappTokenSet ? 'محفوظ بالفعل — اكتب توكن جديد لتغييره' : 'توكن الوصول'} dir="ltr" type="password" />
              <p className="text-xs text-muted-foreground mt-1">لو مش هتضيف Business ID و Token، الرسايل هتتسجل في الـ console بس</p>
            </div>
            <Button onClick={handleSaveWhatsApp} disabled={settingsLoading}>
              <Save className="h-4 w-4 ml-2" />
              حفظ إعدادات واتساب
            </Button>
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
}

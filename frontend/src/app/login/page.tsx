'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, EyeOff, Stethoscope } from 'lucide-react';
import { loginSchema, LoginFormData } from '@/lib/validations';
import { useAppDispatch, useAppSelector } from '@/hooks/redux';
import { login, googleAuth } from '@/store/slices/authSlice';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import toast from 'react-hot-toast';

declare global {
  interface Window { google?: any; }
}

// Google Sign-In only works with a Google OAuth web client id. Set
// NEXT_PUBLIC_GOOGLE_CLIENT_ID in frontend/.env.local (the same value as
// GOOGLE_CLIENT_ID on the backend) and add this site's origin to that client's
// authorised JavaScript origins. Until then the button stays hidden, instead of
// rendering a button that only answers "The given client ID is not found".
const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;

export default function LoginPage() {
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState<'patient' | 'doctor'>('patient');
  const router = useRouter();
  const dispatch = useAppDispatch();
  const { token, loading } = useAppSelector((state) => state.auth);

  const { register: reg, handleSubmit, formState: { errors } } = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
  });

  useEffect(() => {
    if (token) {
      const user = JSON.parse(localStorage.getItem('user') || '{}');
      if (user.role === 'admin') router.push('/admin/dashboard');
      else router.push('/dashboard');
    }
  }, [token, router]);

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) return;
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = () => {
      if (window.google) {
        window.google.accounts.id.initialize({
          client_id: GOOGLE_CLIENT_ID,
          callback: handleGoogleResponse,
        });
        window.google.accounts.id.renderButton(
          document.getElementById('google-signin-button'),
          { theme: 'outline', size: 'large', width: '100%', text: 'signin_with', locale: 'ar' }
        );
      }
    };
    document.body.appendChild(script);
  }, [role]);

  const handleGoogleResponse = async (response: any) => {
    try {
      const result = await dispatch(googleAuth({ credential: response.credential, role })).unwrap();
      toast.success('تم تسجيل الدخول بنجاح');
      if (result.user?.role === 'admin') router.push('/admin/dashboard');
      else router.push('/dashboard');
    } catch (error) { console.error(error); }
  };

  const onSubmit = async (data: LoginFormData) => {
    try {
      const result = await dispatch(login(data)).unwrap();
      toast.success('تم تسجيل الدخول بنجاح');
      if (result.user?.role === 'admin') router.push('/admin/dashboard');
      else router.push('/dashboard');
    } catch (error) { console.error(error); }
  };

  return (
    <div className="min-h-screen flex">
      <div className="flex-1 flex items-center justify-center p-8">
        <div className="w-full max-w-md space-y-8">
          <div className="text-center">
            <div className="flex justify-center mb-4">
              <div className="p-3 rounded-2xl gradient-primary"><Stethoscope className="h-10 w-10 text-white" /></div>
            </div>
            <h1 className="text-3xl font-bold">تسجيل الدخول</h1>
            <p className="text-muted-foreground mt-2">مرحباً بعودتك! يرجى تسجيل الدخول إلى حسابك</p>
          </div>
          <div className="flex bg-muted rounded-xl p-1">
            <button onClick={() => setRole('patient')} className={`flex-1 py-2.5 text-sm font-medium rounded-lg transition-all ${role === 'patient' ? 'bg-white dark:bg-gray-800 shadow-sm' : 'text-muted-foreground'}`}>مريض</button>
            <button onClick={() => setRole('doctor')} className={`flex-1 py-2.5 text-sm font-medium rounded-lg transition-all ${role === 'doctor' ? 'bg-white dark:bg-gray-800 shadow-sm' : 'text-muted-foreground'}`}>طبيب</button>
          </div>
          {GOOGLE_CLIENT_ID && (
            <>
              <div id="google-signin-button" className="flex justify-center" />
              <div className="relative">
                <div className="absolute inset-0 flex items-center"><span className="w-full border-t" /></div>
                <div className="relative flex justify-center text-xs uppercase"><span className="bg-background px-2 text-muted-foreground">أو</span></div>
              </div>
            </>
          )}
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <Input label="البريد الإلكتروني" type="email" placeholder="example@email.com" {...reg('email')} error={errors.email?.message} />
            <div className="relative">
              <Input label="كلمة المرور" type={showPassword ? 'text' : 'password'} placeholder="••••••••" {...reg('password')} error={errors.password?.message} />
              <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute left-3 top-[38px] text-muted-foreground">
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="rounded border-gray-300" /> تذكرني</label>
              <Link href="/forgot-password" className="text-sm text-primary hover:underline">نسيت كلمة المرور؟</Link>
            </div>
            <Button type="submit" className="w-full h-11" size="lg" loading={loading}>تسجيل الدخول</Button>
          </form>
          <p className="text-center text-sm text-muted-foreground">ليس لديك حساب؟ <Link href="/register" className="text-primary font-medium hover:underline">إنشاء حساب جديد</Link></p>
          <div className="text-center pt-2">
            <Link href="/about" className="text-sm text-muted-foreground hover:text-primary transition-colors underline underline-offset-4 decoration-dotted">
              اعرف أكثر عن المنصة
            </Link>
          </div>
        </div>
      </div>
      <div className="hidden lg:flex flex-1 gradient-primary items-center justify-center p-8 relative overflow-hidden">
        <div className="absolute inset-0 opacity-10">
          <div className="absolute top-10 left-10 text-8xl">🩺</div>
          <div className="absolute bottom-10 right-10 text-8xl">🏥</div>
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-8xl">❤️</div>
        </div>
        <div className="text-center text-white relative z-10">
          <h2 className="text-4xl font-bold mb-4">Doctors Zone</h2>
          <p className="text-xl text-blue-100">منصة حجوزات الأطباء</p>
          <p className="text-blue-200 mt-2 max-w-md">احجز موعدك مع أفضل الأطباء بسهولة وفي أي وقت</p>
        </div>
      </div>
    </div>
  );
}

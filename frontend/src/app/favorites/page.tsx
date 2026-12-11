'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { Heart, Star, MapPin, Trash2 } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { patientApi } from '@/lib/api';
import { useAppSelector } from '@/hooks/redux';
import { formatPrice } from '@/lib/utils';
import { IDoctor } from '@/types';
import toast from 'react-hot-toast';

export default function FavoritesPage() {
  const { user } = useAppSelector((state) => state.auth);
  const [doctors, setDoctors] = useState<IDoctor[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (user?.role !== 'patient') { setLoading(false); return; }
    patientApi.getFavorites().then((res) => setDoctors(res.data.doctors || [])).catch(console.error).finally(() => setLoading(false));
  }, [user?.role]);

  const removeFavorite = async (doctorId: string) => {
    try { await patientApi.toggleFavorite(doctorId); setDoctors((prev) => prev.filter((d) => d._id !== doctorId)); toast.success('تم إزالة الطبيب من المفضلة'); }
    catch (error) { console.error(error); }
  };

  return (
    <DashboardLayout allowedRoles={['patient']}>
      <div className="space-y-6">
        <div><h1 className="text-3xl font-bold">الأطباء المفضلون</h1><p className="text-muted-foreground mt-1">قائمة الأطباء الذين تفضلهم</p></div>
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-40 rounded-xl" />)}</div>
        ) : doctors.length === 0 ? (
          <div className="text-center py-16"><Heart className="h-16 w-16 mx-auto mb-4 text-muted-foreground/50" /><h3 className="text-xl font-semibold mb-2">لا يوجد أطباء مفضلون</h3><p className="text-muted-foreground">قم بإضافة أطباء إلى المفضلة للوصول السريع</p><Link href="/doctors"><Button className="mt-4">تصفح الأطباء</Button></Link></div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {doctors.map((doctor) => {
              const user = doctor.user as any;
              return (
                <Card key={doctor._id} className="card-hover"><CardContent className="p-6">
                  <div className="flex items-center gap-4 mb-4">
                    <Avatar src={user?.avatar} alt={user?.name} fallback={(user?.name || 'ط')[0]} size="lg" />
                    <div className="flex-1 min-w-0"><h3 className="font-semibold truncate">د. {user?.name}</h3><p className="text-sm text-primary">{doctor.specialty}</p></div>
                    <button onClick={() => removeFavorite(doctor._id)} className="p-2 hover:bg-red-50 rounded-lg text-red-500"><Trash2 className="h-4 w-4" /></button>
                  </div>
                  <div className="space-y-1 text-sm text-muted-foreground">
                    <div className="flex items-center gap-1"><Star className="h-4 w-4 text-yellow-500 fill-yellow-500" /><span>{doctor.rating.toFixed(1)}</span><span>({doctor.totalReviews})</span></div>
                    <div className="flex items-center gap-1"><MapPin className="h-4 w-4" /><span className="truncate">{doctor.clinicLocation}</span></div>
                  </div>
                  <Link href={`/doctors/${doctor._id}`}><Button className="w-full mt-4" size="sm">عرض الملف الشخصي</Button></Link>
                </CardContent></Card>
              );
            })}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}

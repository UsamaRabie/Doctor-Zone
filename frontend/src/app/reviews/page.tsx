'use client';

import { useState, useEffect } from 'react';
import { Star } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Avatar } from '@/components/ui/avatar';
import { Skeleton } from '@/components/ui/skeleton';
import { doctorApi } from '@/lib/api';
import { useAppSelector } from '@/hooks/redux';

export default function DoctorReviewsPage() {
  const { user } = useAppSelector((state) => state.auth);
  const [doctor, setDoctor] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadDoctor = async () => {
      try {
        const res = await doctorApi.getMyProfile();

        setDoctor(res.data.doctor);
      } catch (error) { console.error(error); }
      finally { setLoading(false); }
    };
    loadDoctor();
  }, []);

  const reviews = doctor?.reviews || [];

  return (
    <DashboardLayout allowedRoles={['doctor']}>
      <div className="space-y-6">
        <div><h1 className="text-3xl font-bold">تقييمات المرضى</h1><p className="text-muted-foreground mt-1">آراء المرضى الذين حجزوا عندك</p></div>
        {loading ? (
          <div className="space-y-4">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-28 w-full rounded-xl" />)}</div>
        ) : reviews.length === 0 ? (
          <Card><CardContent className="p-12 text-center"><Star className="h-12 w-12 mx-auto mb-3 text-muted-foreground/50" /><p className="text-muted-foreground">لا توجد تقييمات بعد</p></CardContent></Card>
        ) : (
          <div className="space-y-4">
            <Card><CardHeader><CardTitle>ملخص التقييمات</CardTitle></CardHeader><CardContent>
              <div className="flex items-center gap-4">
                <div className="text-center"><p className="text-4xl font-bold text-primary">{doctor.rating.toFixed(1)}</p><div className="flex items-center gap-0.5 mt-1">{Array.from({ length: 5 }, (_, i) => <Star key={i} className={`h-4 w-4 ${i < Math.round(doctor.rating) ? 'text-yellow-500 fill-yellow-500' : 'text-gray-300'}`} />)}</div></div>
                <div className="text-muted-foreground"><p>إجمالي التقييمات: <span className="font-semibold text-foreground">{doctor.totalReviews}</span></p></div>
              </div>
            </CardContent></Card>
            {reviews.map((review: any) => {
              const patient = review.patient as any;
              return (
                <Card key={review._id}><CardContent className="p-4">
                  <div className="flex items-start gap-4">
                    <Avatar src={patient?.user?.avatar} alt={patient?.user?.name} fallback={(patient?.user?.name || 'م')[0]} size="md" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <p className="font-semibold">{patient?.user?.name || 'مريض'}</p>
                        <div className="flex items-center gap-0.5">{[1, 2, 3, 4, 5].map((star) => (<Star key={star} className={`h-3.5 w-3.5 ${star <= review.rating ? 'text-yellow-500 fill-yellow-500' : 'text-gray-300'}`} />))}</div>
                      </div>
                      <p className="text-sm text-muted-foreground mt-2">{review.comment}</p>
                      <p className="text-xs text-muted-foreground mt-2">{new Date(review.createdAt).toLocaleDateString('ar-SA')}</p>
                    </div>
                  </div>
                </CardContent></Card>
              );
            })}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}

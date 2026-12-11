'use client';

import { useState, useEffect } from 'react';
import { Star, MessageSquareReply } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { Skeleton } from '@/components/ui/skeleton';
import { doctorApi, reviewApi } from '@/lib/api';
import { useAppSelector } from '@/hooks/redux';
import toast from 'react-hot-toast';

export default function DoctorReviewsPage() {
  const { user } = useAppSelector((state) => state.auth);
  const [doctor, setDoctor] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [replyingTo, setReplyingTo] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [replyLoading, setReplyLoading] = useState(false);

  const loadDoctor = async () => {
    try {
      const res = await doctorApi.getMyProfile();
      setDoctor(res.data.doctor);
    } catch (error) { console.error(error); }
    finally { setLoading(false); }
  };

  useEffect(() => {
    if (user?.role !== 'doctor') return;
    loadDoctor();
  }, [user?.role]);

  const openReply = (review: any) => {
    setReplyingTo(review._id);
    setReplyText(review.doctorResponse || '');
  };

  const submitReply = async () => {
    if (!replyingTo) return;
    if (!replyText.trim()) { toast.error('اكتب ردك أولاً'); return; }
    setReplyLoading(true);
    try {
      await reviewApi.respond(replyingTo, replyText.trim());
      toast.success('تم نشر ردك');
      setReplyingTo(null);
      setReplyText('');
      loadDoctor();
    } catch (error) { console.error(error); }
    finally { setReplyLoading(false); }
  };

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
                      <p className="text-xs text-muted-foreground mt-2">{new Date(review.createdAt).toLocaleDateString('ar-EG')}</p>
                      {review.doctorResponse ? (
                        <div className="mt-3 rounded-lg bg-primary/5 border border-primary/20 p-3">
                          <p className="text-xs font-medium text-primary mb-1">ردك</p>
                          <p className="text-sm whitespace-pre-wrap">{review.doctorResponse}</p>
                          <button onClick={() => openReply(review)} className="mt-2 text-xs text-primary hover:underline">تعديل الرد</button>
                        </div>
                      ) : (
                        <Button variant="outline" size="sm" className="mt-3" onClick={() => openReply(review)}>
                          <MessageSquareReply className="h-4 w-4 ml-1" />رد على التقييم
                        </Button>
                      )}
                    </div>
                  </div>
                </CardContent></Card>
              );
            })}
          </div>
        )}
      </div>

      <Modal isOpen={!!replyingTo} onClose={() => setReplyingTo(null)} title="الرد على التقييم" size="md">
        <div className="space-y-4">
          <textarea
            className="w-full rounded-lg border border-input bg-background p-3 text-sm rtl-input min-h-[110px]"
            placeholder="اكتب ردك على هذا التقييم..."
            value={replyText}
            onChange={(e) => setReplyText(e.target.value)}
          />
          <div className="flex gap-3">
            <Button variant="outline" className="flex-1" onClick={() => setReplyingTo(null)}>إلغاء</Button>
            <Button className="flex-1" onClick={submitReply} loading={replyLoading}>نشر الرد</Button>
          </div>
        </div>
      </Modal>
    </DashboardLayout>
  );
}

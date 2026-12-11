'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { MapPin, Star, Clock, Award, GraduationCap, Heart, MessageSquare, DollarSign, Plus, Send } from 'lucide-react';
import { useAppSelector } from '@/hooks/redux';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { Skeleton } from '@/components/ui/skeleton';
import { doctorApi, appointmentApi, patientApi, reviewApi, telegramApi } from '@/lib/api';
import { formatArabicDate, formatTime12h, formatPrice, getDayNameInArabic, translateRelation, toDateKey, parseDateKey } from '@/lib/utils';
import { IDoctor, IReview } from '@/types';
import toast from 'react-hot-toast';

export default function DoctorDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { user: authUser } = useAppSelector((state) => state.auth);
  const [doctor, setDoctor] = useState<IDoctor | null>(null);
  const [reviews, setReviews] = useState<IReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [isFavorite, setIsFavorite] = useState(false);
  const [showBooking, setShowBooking] = useState(false);
  const [selectedDate, setSelectedDate] = useState('');
  const [selectedSlot, setSelectedSlot] = useState<{ start: string; end: string } | null>(null);
  const [reason, setReason] = useState('');
  const [bookingLoading, setBookingLoading] = useState(false);
  const [familyMembers, setFamilyMembers] = useState<any[]>([]);
  const [selectedMemberId, setSelectedMemberId] = useState('');
  const [showReview, setShowReview] = useState(false);
  const [reviewRating, setReviewRating] = useState(0);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewLoading, setReviewLoading] = useState(false);
  const [showTelegramPrompt, setShowTelegramPrompt] = useState(false);
  const [telegramLinked, setTelegramLinked] = useState(false);
  const [tgConnecting, setTgConnecting] = useState(false);

  useEffect(() => { if (params.id) loadDoctor(); loadTelegramStatus(); }, [params.id, authUser?.role]);

  const loadTelegramStatus = async () => {
    // Telegram reminders belong to a patient account; a visitor or a doctor has
    // no status to read here.
    if (authUser?.role !== 'patient') return;
    try {
      const res = await telegramApi.getStatus();
      setTelegramLinked(res.data.linked);
    } catch (error) { console.error(error); }
  };

  const loadDoctor = async () => {
    try {
      const res = await doctorApi.getById(params.id as string);
      setDoctor(res.data.doctor);
      if (res.data.doctor.reviews) setReviews(res.data.doctor.reviews);
      // Favourites are a patient-only endpoint, so a visitor or a doctor never
      // calls it and never sees a 403 toast.
      if (authUser?.role === 'patient') {
        const favRes = await patientApi.getFavorites();
        setIsFavorite((favRes.data.doctors || []).some((d: any) => d._id === params.id));
      }
    } catch (error) { console.error(error); }
    finally { setLoading(false); }
  };

  const toggleFavorite = async () => {
    try { const res = await patientApi.toggleFavorite(params.id as string); setIsFavorite(res.data.isFavorite); toast.success(res.data.message); }
    catch (error) { console.error(error); }
  };

  const getAvailableDates = () => {
    if (!doctor) return [];
    const dates: string[] = [];
    const today = new Date();
    for (let i = 0; i < 7; i++) {
      const date = new Date(today); date.setDate(date.getDate() + i);
      const dayName = date.toLocaleDateString('en-US', { weekday: 'long' }).toLowerCase();
      const workingDay = doctor.workingHours.find((wd) => wd.day.toLowerCase() === dayName && wd.isAvailable);
      if (workingDay && workingDay.slots.some((s) => !s.isBooked && !s.isBlocked && new Date(s.date).toDateString() === date.toDateString())) {
        dates.push(toDateKey(date));
      }
    }
    return dates;
  };

  const getSlotsForDate = (dateStr: string) => {
    if (!doctor) return [];
    const date = parseDateKey(dateStr);
    const dayName = date.toLocaleDateString('en-US', { weekday: 'long' }).toLowerCase();
    const workingDay = doctor.workingHours.find((wd) => wd.day.toLowerCase() === dayName);
    if (!workingDay) return [];
    return workingDay.slots.filter((s) => new Date(s.date).toDateString() === date.toDateString() && !s.isBooked && !s.isBlocked);
  };

  const handleSubmitReview = async () => {
    if (!reviewRating) { toast.error('يرجى اختيار التقييم'); return; }
    if (!reviewComment.trim()) { toast.error('يرجى كتابة تعليق'); return; }
    setReviewLoading(true);
    try {
      await reviewApi.create({ doctorId: params.id as string, rating: reviewRating, comment: reviewComment });
      toast.success('تم إضافة تقييمك بنجاح');
      setShowReview(false);
      setReviewRating(0);
      setReviewComment('');
      loadDoctor();
    } catch (error: any) { console.error(error); }
    finally { setReviewLoading(false); }
  };

  const loadFamilyMembers = async () => {
    if (authUser?.role !== 'patient') return;
    try { const res = await patientApi.getFamilyMembers(); setFamilyMembers(res.data.familyMembers || []); }
    catch (e) { console.error(e); }
  };

  const handleConnectTelegram = async () => {
    setTgConnecting(true);
    try {
      const res = await telegramApi.generateLink();
      window.open(res.data.link, '_blank');
      toast.success('تم فتح Telegram. اضغط "Start" لربط الحساب.');
      setTimeout(() => {
        loadTelegramStatus();
      }, 5000);
    } catch (error) { console.error(error); } finally {
      setTgConnecting(false);
    }
  };

  const handleBookAppointment = async () => {
    if (!selectedSlot || !selectedDate) { toast.error('يرجى اختيار تاريخ ووقت'); return; }
    setBookingLoading(true);
    try {
      const member = selectedMemberId ? familyMembers.find((m: any) => m._id === selectedMemberId) : null;
      await appointmentApi.book({
        doctorId: params.id as string,
        date: selectedDate,
        startTime: selectedSlot.start,
        endTime: selectedSlot.end,
        reason,
        familyMemberId: member?._id,
        familyMemberName: member?.name,
        familyMemberRelation: member?.relation,
      });
      toast.success('تم حجز الموعد بنجاح');
      setShowBooking(false);
      if (!telegramLinked) {
        setShowTelegramPrompt(true);
      } else {
        router.push('/appointments');
      }
    } catch (error: any) { console.error(error); }
    finally { setBookingLoading(false); }
  };

  if (loading) return <DashboardLayout allowedRoles={['patient']} publicAccess><div className="max-w-4xl mx-auto space-y-6"><Skeleton className="h-64 w-full rounded-2xl" /><Skeleton className="h-8 w-1/3" /><Skeleton className="h-4 w-2/3" /></div></DashboardLayout>;
  if (!doctor) return <DashboardLayout allowedRoles={['patient']} publicAccess><div className="text-center py-16"><p className="text-xl">الطبيب غير موجود</p></div></DashboardLayout>;

  const user = doctor.user as any;
  const availableDates = getAvailableDates();

  return (
    <DashboardLayout allowedRoles={['patient']} publicAccess>
      <div className="max-w-4xl mx-auto space-y-6">
        <Card className="overflow-hidden">
          <div className="gradient-primary p-8 text-white">
            <div className="flex items-center gap-6">
              <Avatar src={user?.avatar} alt={user?.name} fallback={(user?.name || 'ط')[0]} size="xl" className="border-4 border-white/30" />
              <div className="flex-1">
                <h1 className="text-3xl font-bold">د. {user?.name}</h1>
                <p className="text-blue-100 text-lg">{doctor.specialty}</p>
                  <div className="flex items-center gap-4 mt-2 text-blue-100">
                    <span className="flex items-center gap-1"><Star className="h-4 w-4 fill-yellow-400 text-yellow-400" />{doctor.rating.toFixed(1)}</span>
                    <span>{doctor.totalReviews} تقييم</span><span>{doctor.experience} سنة خبرة</span>
                    <Badge variant="secondary" className="bg-white/20 text-white">{doctor.gender === 'male' ? 'ذكر' : 'أنثى'}</Badge>
                  </div>
              </div>
              <div className="flex flex-col gap-2">
                {authUser?.role === 'patient' && (
                  <>
                    <Button variant="secondary" onClick={toggleFavorite}><Heart className={`h-4 w-4 ${isFavorite ? 'fill-red-500 text-red-500' : ''}`} /></Button>
                    <Button variant="secondary" onClick={() => router.push(`/messages?userId=${user?._id}&userName=${encodeURIComponent(user?.name || '')}`)}><MessageSquare className="h-4 w-4" /></Button>
                  </>
                )}
              </div>
            </div>
          </div>
          <CardContent className="p-6 space-y-6">
            {doctor.bio && <div><h3 className="font-semibold mb-2">السيرة الذاتية</h3><p className="text-muted-foreground">{doctor.bio}</p></div>}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-4">
                <div className="flex items-center gap-3"><MapPin className="h-5 w-5 text-primary" /><div><p className="text-sm text-muted-foreground">موقع العيادة</p><p className="font-medium">{doctor.clinicLocation}</p></div></div>
                <div className="flex items-center gap-3"><DollarSign className="h-5 w-5 text-primary" /><div><p className="text-sm text-muted-foreground">رسوم الاستشارة</p><p className="font-medium">{formatPrice(doctor.consultationFee)}</p></div></div>
                <div className="flex items-center gap-3"><Award className="h-5 w-5 text-primary" /><div><p className="text-sm text-muted-foreground">الخبرة</p><p className="font-medium">{doctor.experience} سنة</p></div></div>
              </div>
              <div className="space-y-4">
                {doctor.qualifications.length > 0 && (<div className="flex items-start gap-3"><GraduationCap className="h-5 w-5 text-primary mt-0.5" /><div><p className="text-sm text-muted-foreground">المؤهلات</p><ul className="list-disc list-inside text-sm">{doctor.qualifications.map((q, i) => <li key={i}>{q}</li>)}</ul></div></div>)}
                {doctor.certifications.length > 0 && (<div className="flex items-start gap-3"><Award className="h-5 w-5 text-primary mt-0.5" /><div><p className="text-sm text-muted-foreground">الشهادات</p><ul className="list-disc list-inside text-sm">{doctor.certifications.map((c, i) => <li key={i}>{c}</li>)}</ul></div></div>)}
              </div>
            </div>
            <div><h3 className="font-semibold mb-3">أوقات العمل</h3><div className="grid grid-cols-2 md:grid-cols-4 gap-2">{doctor.workingHours.filter((wh) => wh.isAvailable).map((wh) => (<div key={wh.day} className="p-3 rounded-lg bg-muted text-center"><p className="text-sm font-medium">{getDayNameInArabic(wh.day)}</p><p className="text-xs text-muted-foreground">{formatTime12h(wh.startTime)} - {formatTime12h(wh.endTime)}</p></div>))}</div></div>
            <Button
              className="w-full h-12 text-lg"
              onClick={() => {
                if (authUser?.role !== 'patient') {
                  router.push(`/login?redirect=/doctors/${params.id}`);
                  return;
                }
                setShowBooking(true);
                loadFamilyMembers();
              }}
            >
              {authUser?.role === 'patient' ? 'احجز موعد الآن' : 'سجّل الدخول للحجز'}
            </Button>
          </CardContent>
        </Card>
        <Card><CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>التقييمات ({doctor.totalReviews})</CardTitle>
            {authUser?.role === 'patient' && (
              <Button size="sm" variant="outline" onClick={() => setShowReview(true)}><Plus className="h-4 w-4" />أضف تقييمك</Button>
            )}
          </CardHeader>
          {reviews.length > 0 ? (
            <CardContent className="space-y-4">
              {reviews.map((review) => {
                const patient = review.patient as any;
                const reviewerName = review.familyMemberName || patient?.user?.name || 'مريض';
                return (
                  <div key={review._id} className="p-4 rounded-xl border">
                    <div className="flex items-center gap-3 mb-2">
                      <Avatar src={patient?.user?.avatar} alt={reviewerName} fallback={reviewerName[0]} size="sm" />
                      <div><p className="font-medium text-sm">{reviewerName}{review.familyMemberRelation ? ` (${translateRelation(review.familyMemberRelation)})` : ''}</p>
                        <div className="flex items-center gap-0.5">{[1, 2, 3, 4, 5].map((star) => (<Star key={star} className={`h-3.5 w-3.5 ${star <= review.rating ? 'text-yellow-500 fill-yellow-500' : 'text-gray-300'}`} />))}</div>
                      </div>
                    </div>
                    <p className="text-sm text-muted-foreground">{review.comment}</p>
                    {review.doctorResponse && (<div className="mt-3 p-3 rounded-lg bg-primary/5 border-r-4 border-primary"><p className="text-xs font-medium text-primary mb-1">رد الطبيب:</p><p className="text-sm">{review.doctorResponse}</p></div>)}
                  </div>
                );
              })}
            </CardContent>
          ) : (
            <CardContent><p className="text-center text-sm text-muted-foreground py-4">لا توجد تقييمات بعد. كن أول من يقيّم!</p></CardContent>
          )}
        </Card>
      </div>
      <Modal isOpen={showBooking} onClose={() => setShowBooking(false)} title="حجز موعد" size="lg">
        <div className="space-y-6">
          <div><p className="font-medium mb-2">اختر التاريخ</p>
            {availableDates.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-4">لا توجد مواعيد متاحة حالياً. الطبيب لم يقم بإضافة مواعيد بعد.</p>
            ) : (
              <div className="grid grid-cols-5 gap-2 max-h-48 overflow-y-auto">
                {availableDates.map((dateStr) => {
                  const date = parseDateKey(dateStr);
                  return (
                    <button key={dateStr} onClick={() => { setSelectedDate(dateStr); setSelectedSlot(null); }} className={`p-2 rounded-lg text-center text-sm transition-colors ${selectedDate === dateStr ? 'bg-primary text-white' : 'bg-muted hover:bg-muted/70'}`}>
                      <p className="text-xs">{date.toLocaleDateString('ar-EG', { weekday: 'short' })}</p>
                      <p className="font-semibold">{date.getDate()}</p>
                    </button>);
                })}
              </div>
            )}
          </div>
          {selectedDate && (<div><p className="font-medium mb-2">اختر الوقت</p>
            {getSlotsForDate(selectedDate).length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-4">لا توجد مواعيد متاحة في هذا التاريخ</p>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                {getSlotsForDate(selectedDate).map((slot) => (
                  <button key={slot._id} onClick={() => setSelectedSlot({ start: slot.startTime, end: slot.endTime })} className={`p-3 rounded-lg text-center text-sm transition-colors ${selectedSlot?.start === slot.startTime ? 'bg-primary text-white' : 'bg-muted hover:bg-muted/70'}`}>{formatTime12h(slot.startTime)}</button>
                ))}
              </div>
            )}
          </div>)}
          {familyMembers.length > 0 && (
            <div><label className="block text-sm font-medium mb-1.5">الحجز لصالح</label>
              <select value={selectedMemberId} onChange={(e) => setSelectedMemberId(e.target.value)} className="w-full border rounded-lg px-3 py-2 bg-background">
                <option value="">نفسي</option>
                {familyMembers.map((m: any) => <option key={m._id} value={m._id}>{m.name}</option>)}
              </select>
            </div>
          )}
          <div><label className="block text-sm font-medium mb-1.5">سبب الزيارة (اختياري)</label>
            <textarea className="w-full rounded-lg border border-input bg-background p-3 text-sm rtl-input min-h-[80px]" placeholder="اكتب سبب الزيارة..." value={reason} onChange={(e) => setReason(e.target.value)} />
          </div>
          <div className="flex gap-3">
            <Button variant="outline" className="flex-1" onClick={() => setShowBooking(false)}>إلغاء</Button>
            <Button className="flex-1" onClick={handleBookAppointment} disabled={!selectedSlot || !selectedDate} loading={bookingLoading}>تأكيد الحجز</Button>
          </div>
        </div>
      </Modal>
      <Modal isOpen={showReview} onClose={() => setShowReview(false)} title="أضف تقييمك" size="md">
        <div className="space-y-6">
          <div className="text-center">
            <p className="text-sm text-muted-foreground mb-3">تقييمك للطبيب</p>
            <div className="flex items-center justify-center gap-2">
              {[1, 2, 3, 4, 5].map((star) => (
                <button key={star} type="button" onClick={() => setReviewRating(star)} className="transition-transform hover:scale-110">
                  <Star className={`h-10 w-10 ${star <= reviewRating ? 'text-yellow-500 fill-yellow-500' : 'text-gray-300'}`} />
                </button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground mt-2">{['', 'سيء', 'مقبول', 'جيد', 'جيد جداً', 'ممتاز'][reviewRating]}</p>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1.5">تعليقك</label>
            <textarea className="w-full rounded-lg border border-input bg-background p-3 text-sm rtl-input min-h-[100px]" placeholder="اكتب رأيك في الطبيب..." value={reviewComment} onChange={(e) => setReviewComment(e.target.value)} />
          </div>
          <div className="flex gap-3">
            <Button variant="outline" className="flex-1" onClick={() => setShowReview(false)}>إلغاء</Button>
            <Button className="flex-1" onClick={handleSubmitReview} loading={reviewLoading}>إرسال التقييم</Button>
          </div>
        </div>
      </Modal>
      <Modal isOpen={showTelegramPrompt} onClose={() => { setShowTelegramPrompt(false); router.push('/appointments'); }} title="ربط حساب Telegram" size="md">
        <div className="space-y-5">
          <div className="flex items-center gap-3 p-4 rounded-xl bg-blue-50 dark:bg-blue-950 border border-blue-200 dark:border-blue-800">
            <Send className="h-8 w-8 text-blue-600 dark:text-blue-400 shrink-0" />
            <div>
              <p className="font-semibold text-blue-800 dark:text-blue-200">تابع مواعيدك عبر Telegram</p>
              <p className="text-sm text-blue-600 dark:text-blue-400">احصل على إشعارات فورية وتابع دورك في الكشف</p>
            </div>
          </div>
          <div className="space-y-3">
            <h4 className="font-medium">لماذا تربط حسابك بـ Telegram؟</h4>
            <ul className="space-y-2 text-sm text-muted-foreground">
              <li className="flex items-start gap-2"><span className="text-green-500 mt-0.5">✓</span>إشعارات فورية عند تأكيد أو إلغاء الموعد</li>
              <li className="flex items-start gap-2"><span className="text-green-500 mt-0.5">✓</span>تتبع رقم دورك في الكشف مباشرة من Telegram</li>
              <li className="flex items-start gap-2"><span className="text-green-500 mt-0.5">✓</span>تنبيهات عند تحديث دورك مع كل تعديل</li>
              <li className="flex items-start gap-2"><span className="text-green-500 mt-0.5">✓</span>إشعار عند تسجيل الطبيب للعلاج والوصفة الطبية</li>
              <li className="flex items-start gap-2"><span className="text-green-500 mt-0.5">✓</span>إلغاء الموعد مباشرة من Telegram بضغطة زر واحدة</li>
            </ul>
          </div>
          <div className="flex gap-3">
            <Button variant="outline" className="flex-1" onClick={() => { setShowTelegramPrompt(false); router.push('/appointments'); }}>لاحقاً</Button>
            <Button className="flex-1 gap-2" onClick={handleConnectTelegram} loading={tgConnecting}>
              <Send className="h-4 w-4" />
              ربط الآن
            </Button>
          </div>
        </div>
      </Modal>
    </DashboardLayout>
  );
}

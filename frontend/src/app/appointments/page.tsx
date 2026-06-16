'use client';

import { useState, useEffect } from 'react';
import { Calendar, Clock, MapPin, XCircle, Star, ChevronRight, ChevronLeft } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { Avatar } from '@/components/ui/avatar';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { appointmentApi, reviewApi } from '@/lib/api';
import { useAppSelector } from '@/hooks/redux';
import { formatArabicDate, translateStatus, getStatusColor, formatPrice } from '@/lib/utils';
import { IAppointment } from '@/types';
import toast from 'react-hot-toast';

export default function AppointmentsPage() {
  const { user } = useAppSelector((state) => state.auth);
  const [appointments, setAppointments] = useState<IAppointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [showCancelModal, setShowCancelModal] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [showReviewModal, setShowReviewModal] = useState<IAppointment | null>(null);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [actionLoading, setActionLoading] = useState(false);

  useEffect(() => { loadAppointments(); }, [filter, page]);

  const loadAppointments = async () => {
    setLoading(true);
    try {
      if (user?.role === 'doctor') {
        const { doctorApi } = await import('@/lib/api');
        const params: Record<string, string | number> = { page, limit: 10 };
        if (filter) params.status = filter;
        const res = await doctorApi.getAppointments(params);
        setAppointments(res.data.appointments);
        setTotalPages(res.data.pagination.pages);
      } else {
        const params: Record<string, string | number> = { page, limit: 10 };
        if (filter) params.status = filter;
        const res = await appointmentApi.getMyAppointments(params);
        setAppointments(res.data.appointments);
        setTotalPages(res.data.pagination.pages);
      }
    } catch (error) { console.error(error); }
    finally { setLoading(false); }
  };

  const handleCancel = async () => {
    if (!showCancelModal) return;
    setActionLoading(true);
    try {
      await appointmentApi.cancel(showCancelModal, cancelReason);
      toast.success('تم إلغاء الموعد بنجاح');
      setShowCancelModal(null); setCancelReason(''); loadAppointments();
    } catch (error) { console.error(error); }
    finally { setActionLoading(false); }
  };

  const handleReview = async () => {
    if (!showReviewModal || rating === 0) { toast.error('يرجى اختيار تقييم'); return; }
    try {
      const doctor = showReviewModal.doctor as any;
      await reviewApi.create({ doctorId: doctor._id, appointmentId: showReviewModal._id, rating, comment });
      toast.success('تم إضافة التقييم بنجاح');
      setShowReviewModal(null); setRating(0); setComment('');
    } catch (error) { console.error(error); }
  };

  const handleStatusUpdate = async (id: string, status: string) => {
    setActionLoading(true);
    try {
      await appointmentApi.updateStatus(id, { status });
      toast.success(status === 'confirmed' ? 'تم تأكيد الموعد' : status === 'completed' ? 'تم إكمال الموعد' : 'تم إلغاء الموعد');
      loadAppointments();
    } catch (error) { console.error(error); }
    finally { setActionLoading(false); }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div><h1 className="text-3xl font-bold">المواعيد</h1><p className="text-muted-foreground mt-1">عرض وإدارة جميع المواعيد</p></div>
          <Select options={[{ value: '', label: 'الكل' }, { value: 'pending', label: 'قيد الانتظار' }, { value: 'confirmed', label: 'مؤكدة' }, { value: 'completed', label: 'مكتملة' }, { value: 'cancelled', label: 'ملغية' }]} value={filter} onChange={(e) => { setFilter(e.target.value); setPage(1); }} className="w-40" />
        </div>
        {loading ? (
          <div className="space-y-4">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-28 w-full rounded-xl" />)}</div>
        ) : appointments.length === 0 ? (
          <div className="text-center py-16"><Calendar className="h-16 w-16 mx-auto mb-4 text-muted-foreground/50" /><h3 className="text-xl font-semibold mb-2">لا توجد مواعيد</h3><p className="text-muted-foreground">لم تقم بحجز أي موعد بعد</p></div>
        ) : (
          <div className="space-y-4">
            {appointments.map((appointment) => {
              const doctor = appointment.doctor as any;
              const patient = appointment.patient as any;
              const isDoctor = user?.role === 'doctor';
              const displayUser = isDoctor ? patient : doctor;
              const displayName = isDoctor ? patient?.user?.name || 'مريض' : `د. ${doctor?.user?.name || 'طبيب'}`;
              const displaySpecialty = isDoctor ? '' : doctor?.specialty;
              const displayLocation = isDoctor ? '' : doctor?.clinicLocation;
              return (
                <Card key={appointment._id} className="card-hover"><CardContent className="p-4 md:p-6">
                  <div className="flex flex-col md:flex-row items-start gap-4">
                    <Avatar src={displayUser?.user?.avatar} alt={displayName} fallback={displayName.charAt(0)} size="lg" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-4">
                        <div><h3 className="font-semibold text-lg">{displayName}</h3>{displaySpecialty && <p className="text-sm text-primary">{displaySpecialty}</p>}</div>
                        <Badge className={getStatusColor(appointment.status)}>{translateStatus(appointment.status)}</Badge>
                      </div>
                      <div className="flex flex-wrap gap-4 mt-3 text-sm text-muted-foreground">
                        <span className="flex items-center gap-1"><Calendar className="h-4 w-4" />{formatArabicDate(appointment.date)}</span>
                        <span className="flex items-center gap-1"><Clock className="h-4 w-4" />{appointment.startTime} - {appointment.endTime}</span>
                        {displayLocation && <span className="flex items-center gap-1"><MapPin className="h-4 w-4" />{displayLocation}</span>}
                        <span className="font-semibold text-primary">{formatPrice(appointment.amount)}</span>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      {isDoctor && appointment.status === 'pending' && (
                        <><Button size="sm" variant="success" onClick={() => handleStatusUpdate(appointment._id, 'confirmed')} loading={actionLoading}>قبول</Button><Button size="sm" variant="destructive" onClick={() => handleStatusUpdate(appointment._id, 'cancelled')}>رفض</Button></>
                      )}
                      {isDoctor && appointment.status === 'confirmed' && (
                        <><Button size="sm" variant="success" onClick={() => handleStatusUpdate(appointment._id, 'completed')}>إكمال</Button><Button size="sm" variant="destructive" onClick={() => handleStatusUpdate(appointment._id, 'cancelled')}>إلغاء</Button></>
                      )}
                      {!isDoctor && (appointment.status === 'pending' || appointment.status === 'confirmed') && (
                        <Button variant="destructive" size="sm" onClick={() => setShowCancelModal(appointment._id)}><XCircle className="h-4 w-4 ml-1" />إلغاء</Button>
                      )}
                      {!isDoctor && appointment.status === 'completed' && (
                        <Button variant="outline" size="sm" onClick={() => setShowReviewModal(appointment)}><Star className="h-4 w-4 ml-1" />تقييم</Button>
                      )}
                    </div>
                  </div>
                  {appointment.reason && (<div className="mt-3 p-3 rounded-lg bg-muted text-sm"><span className="font-medium">سبب الزيارة: </span>{appointment.reason}</div>)}
                </CardContent></Card>
              );
            })}
          </div>
        )}
        {totalPages > 1 && (
          <div className="flex items-center justify-center gap-2">
            <Button variant="outline" size="sm" onClick={() => setPage(Math.max(1, page - 1))} disabled={page === 1}><ChevronRight className="h-4 w-4" /></Button>
            {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (<Button key={p} variant={p === page ? 'default' : 'outline'} size="sm" onClick={() => setPage(p)}>{p}</Button>))}
            <Button variant="outline" size="sm" onClick={() => setPage(Math.min(totalPages, page + 1))} disabled={page === totalPages}><ChevronLeft className="h-4 w-4" /></Button>
          </div>
        )}
      </div>
      <Modal isOpen={!!showCancelModal} onClose={() => { setShowCancelModal(null); setCancelReason(''); }} title="إلغاء الموعد" size="sm">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">هل أنت متأكد من إلغاء هذا الموعد؟</p>
          <textarea className="w-full rounded-lg border border-input bg-background p-3 text-sm rtl-input min-h-[80px]" placeholder="سبب الإلغاء (اختياري)" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
          <div className="flex gap-3"><Button variant="outline" className="flex-1" onClick={() => { setShowCancelModal(null); setCancelReason(''); }}>تراجع</Button><Button variant="destructive" className="flex-1" onClick={handleCancel} loading={actionLoading}>تأكيد الإلغاء</Button></div>
        </div>
      </Modal>
      <Modal isOpen={!!showReviewModal} onClose={() => { setShowReviewModal(null); setRating(0); setComment(''); }} title="تقييم الطبيب" size="md">
        <div className="space-y-6">
          <div className="text-center"><p className="mb-3 text-muted-foreground">كيف كانت تجربتك مع الطبيب؟</p>
            <div className="flex justify-center gap-2">{[1, 2, 3, 4, 5].map((star) => (<button key={star} onClick={() => setRating(star)} className="transition-transform hover:scale-110"><Star className={`h-10 w-10 ${star <= rating ? 'text-yellow-500 fill-yellow-500' : 'text-gray-300'}`} /></button>))}</div>
          </div>
          <div><label className="block text-sm font-medium mb-1.5">التعليق</label><textarea className="w-full rounded-lg border border-input bg-background p-3 text-sm rtl-input min-h-[100px]" placeholder="اكتب تجربتك مع الطبيب..." value={comment} onChange={(e) => setComment(e.target.value)} /></div>
          <Button className="w-full" onClick={handleReview}>إرسال التقييم</Button>
        </div>
      </Modal>
    </DashboardLayout>
  );
}

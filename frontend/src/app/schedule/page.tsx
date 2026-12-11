'use client';

import { useState, useEffect } from 'react';
import { Plus, Trash2, Clock, Pencil, RotateCcw, CalendarOff } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { useAppSelector } from '@/hooks/redux';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { doctorApi } from '@/lib/api';
import { weekDays, formatTime12h } from '@/lib/utils';
import { IWorkingDay } from '@/types';
import toast from 'react-hot-toast';

export const dynamic = 'force-dynamic';

const DAY_LABELS: Record<string, string> = {
  saturday: 'السبت', sunday: 'الأحد', monday: 'الإثنين',
  tuesday: 'الثلاثاء', wednesday: 'الأربعاء', thursday: 'الخميس', friday: 'الجمعة',
};

interface DeletedSlot {
  day: string;
  date: string;
  startTime: string;
  key: string;
}

export default function SchedulePage() {
  const { user } = useAppSelector((state) => state.auth);
  const [workingHours, setWorkingHours] = useState<IWorkingDay[]>([]);
  const [slotDuration, setSlotDuration] = useState(30);
  const [deletedSlots, setDeletedSlots] = useState<DeletedSlot[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [formDays, setFormDays] = useState<{ day: string; checked: boolean; startTime: string; endTime: string }[]>([]);
  const [formDuration, setFormDuration] = useState(30);

  // The schedule belongs to the doctor; an assistant is sent elsewhere and must
  // not fire these calls on the way out.
  useEffect(() => {
    if (user?.role !== 'doctor') return;
    loadSchedule();
    loadDeletedSlots();
  }, [user?.role]);

  const loadSchedule = async () => {
    try {
      const res = await doctorApi.getMyProfile();
      const doc = res.data.doctor;
      setWorkingHours(doc?.workingHours || []);
      setSlotDuration(doc?.slotDuration || 30);
    } catch (error) { console.error(error); }
    finally { setLoading(false); }
  };

  const loadDeletedSlots = async () => {
    try {
      const res = await doctorApi.getDeletedSlots();
      setDeletedSlots(res.data.deletedSlots || []);
    } catch (error) { console.error(error); }
  };

  const openModal = () => {
    const hasExisting = workingHours.length > 0;
    setFormDays(weekDays.map((d) => {
      const wh = workingHours.find((w) => w.day === d.value);
      return {
        day: d.value,
        checked: hasExisting ? !!wh : false,
        startTime: wh?.startTime || '09:00',
        endTime: wh?.endTime || '17:00',
      };
    }));
    setFormDuration(slotDuration);
    setShowModal(true);
  };

  const handleSave = async () => {
    const selected = formDays.filter((d) => d.checked);
    if (selected.length === 0) { toast.error('اختر يوم دوام واحد على الأقل'); return; }
    try {
      const res = await doctorApi.saveWorkingDays({
        days: selected.map((d) => ({ day: d.day, startTime: d.startTime, endTime: d.endTime, isAvailable: true })),
        slotDuration: formDuration,
      });
      setSlotDuration(res.data.slotDuration || formDuration);
      setWorkingHours(res.data.workingHours || []);
      setShowModal(false);
      loadDeletedSlots();
      toast.success('تم حفظ أيام الدوام');
    } catch (error) { console.error(error); }
  };

  const toggleDay = async (day: string) => {
    try {
      await doctorApi.toggleWorkingDay(day);
      loadSchedule();
      loadDeletedSlots();
    } catch (error) { console.error(error); }
  };

  const deleteSlot = async (day: string, slotId: string) => {
    try {
      const res = await doctorApi.deleteSlot(day, slotId);
      if (res.data.workingHours) setWorkingHours(res.data.workingHours);
      loadDeletedSlots();
      toast.success('تم حذف الموعد من هذا اليوم فقط');
    } catch (error) { console.error(error); }
  };

  const restoreSlot = async (slot: DeletedSlot) => {
    try {
      const res = await doctorApi.restoreSlot({ day: slot.day, date: slot.date, startTime: slot.startTime });
      if (res.data.workingHours) setWorkingHours(res.data.workingHours);
      loadDeletedSlots();
      toast.success('تم استرجاع الموعد');
    } catch (error) { console.error(error); }
  };

  const updateDuration = async (val: number) => {
    setSlotDuration(val);
    try {
      const fd = new FormData();
      fd.append('slotDuration', String(val));
      await doctorApi.updateProfile(fd);
      loadSchedule();
    } catch (error) { console.error(error); }
  };

  const hasDays = workingHours.some((w) => w.isAvailable);

  if (loading) {
    return (
      <DashboardLayout allowedRoles={['doctor']}>
        <div className="space-y-6">
          <div className="h-8 w-48 bg-muted rounded animate-pulse" />
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {[1, 2, 3, 4].map((i) => <div key={i} className="h-48 bg-muted rounded-2xl animate-pulse" />)}
          </div>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout allowedRoles={['doctor']}>
      <div className="space-y-6">
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div>
            <h1 className="text-3xl font-bold">جدول المواعيد</h1>
            <p className="text-muted-foreground mt-1">إدارة أيام وأوقات الدوام، وحذف أي موعد لا تريد استقبال مرضى فيه</p>
          </div>
          <div className="flex items-center gap-4">
            {hasDays && (
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-muted-foreground" />
                <select value={slotDuration} onChange={(e) => updateDuration(Number(e.target.value))} className="border rounded-lg px-3 py-2 text-sm bg-background">
                  <option value={15}>١٥ دقيقة</option>
                  <option value={20}>٢٠ دقيقة</option>
                  <option value={30}>٣٠ دقيقة</option>
                  <option value={45}>٤٥ دقيقة</option>
                  <option value={60}>ساعة</option>
                </select>
              </div>
            )}
            <Button onClick={openModal}>
              {hasDays ? <><Pencil className="h-4 w-4 ml-2" />تعديل أيام الدوام</> : <><Plus className="h-4 w-4 ml-2" />أضف أيام ومواعيد دوامك</>}
            </Button>
          </div>
        </div>

        {!hasDays ? (
          <Card>
            <CardContent className="py-16 text-center">
              <Clock className="h-16 w-16 mx-auto mb-4 text-muted-foreground/50" />
              <h2 className="text-xl font-semibold mb-2">ما فيه أيام دوام</h2>
              <p className="text-muted-foreground mb-6">حدد أيام الدوام وأوقات العمل عشان ننشئ المواعيد تلقائياً</p>
              <Button size="lg" onClick={openModal}><Plus className="h-4 w-4 ml-2" />أضف أيام ومواعيد دوامك</Button>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {weekDays.map((day) => {
              const wh = workingHours.find((w) => w.day === day.value);
              const isOff = !wh || !wh.isAvailable;
              const visibleSlots = (wh?.slots || [])
                .filter((s) => !s.isBlocked)
                .filter((s) => s.date && new Date(s.date) >= new Date(new Date().toDateString()))
                .filter((s) => {
                  const d = new Date(s.date);
                  const limit = new Date();
                  limit.setDate(limit.getDate() + 14);
                  return d <= limit;
                })
                .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime() || a.startTime.localeCompare(b.startTime));

              return (
                <Card key={day.value} className={isOff ? 'opacity-60' : ''}>
                  <CardHeader>
                    <CardTitle className="text-lg flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <span>{day.label}</span>
                        <button onClick={() => toggleDay(day.value)} className={`text-xs px-2 py-1 rounded-full border transition-colors ${isOff ? 'bg-green-50 border-green-300 text-green-700 hover:bg-green-100' : 'bg-red-50 border-red-300 text-red-700 hover:bg-red-100'}`}>
                          {isOff ? 'تفعيل' : 'عطلة'}
                        </button>
                      </div>
                      {wh && !isOff && <span className="text-sm text-muted-foreground font-normal">{formatTime12h(wh.startTime)} - {formatTime12h(wh.endTime)}</span>}
                    </CardTitle>
                  </CardHeader>
                  {isOff ? (
                    <CardContent><p className="text-muted-foreground text-sm">يوم عطلة</p></CardContent>
                  ) : (
                    <CardContent>
                      {visibleSlots.length === 0 ? (
                        <p className="text-muted-foreground text-sm">ما فيه مواعيد متاحة</p>
                      ) : (
                        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                          {visibleSlots.map((slot) => (
                            <div key={slot._id} className={`p-2 rounded-lg text-center text-sm border relative group ${slot.isBooked ? 'bg-green-50 border-green-200 text-green-700' : 'bg-blue-50 border-blue-200'}`}>
                              <p className="font-medium">{formatTime12h(slot.startTime)}</p>
                              <p className="text-xs">{slot.isBooked ? 'محجوز' : 'متاح'}</p>
                              <p className="text-[10px] text-muted-foreground mt-0.5">{new Date(slot.date).toLocaleDateString('ar-EG', { weekday: 'long', month: 'numeric', day: 'numeric' })}</p>
                              {!slot.isBooked && (
                                <>
                                  {/* Touch screens have no hover: the delete action is a real
                                      button in the card. Devices with a pointer get the
                                      small corner icon instead, so the time stays readable. */}
                                  <button
                                    onClick={() => deleteSlot(day.value, slot._id!)}
                                    title="حذف هذا الموعد من هذا اليوم فقط"
                                    aria-label="حذف هذا الموعد من هذا اليوم فقط"
                                    className="mt-1.5 w-full flex items-center justify-center gap-1 rounded-md bg-red-100 text-red-700 text-[11px] py-1 hover:bg-red-200 [@media(hover:hover)]:hidden"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                    حذف
                                  </button>
                                  <button
                                    onClick={() => deleteSlot(day.value, slot._id!)}
                                    title="حذف هذا الموعد من هذا اليوم فقط"
                                    aria-label="حذف هذا الموعد من هذا اليوم فقط"
                                    className="hidden [@media(hover:hover)]:flex absolute -top-2 -left-2 h-6 w-6 items-center justify-center bg-red-500 text-white rounded-full shadow opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                </>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </CardContent>
                  )}
                </Card>
              );
            })}
          </div>
        )}

        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <CalendarOff className="h-5 w-5 text-muted-foreground" />
              مواعيد محذوفة (خلال ١٤ يوم)
            </CardTitle>
          </CardHeader>
          <CardContent>
            {deletedSlots.length === 0 ? (
              <p className="text-muted-foreground text-sm">ما حذفت أي موعد. اضغط على أيقونة الحذف على الموعد لإخفائه من يوم واحد فقط.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {deletedSlots.map((slot) => (
                  <div key={slot.key} className="flex items-center gap-2 rounded-lg border border-dashed px-3 py-2 text-sm">
                    <span className="font-medium">{formatTime12h(slot.startTime)}</span>
                    <span className="text-muted-foreground">
                      {DAY_LABELS[slot.day] || slot.day} - {new Date(slot.date).toLocaleDateString('ar-EG', { month: 'numeric', day: 'numeric' })}
                    </span>
                    <button onClick={() => restoreSlot(slot)} className="text-primary hover:bg-primary/10 rounded-full p-1" title="استرجاع الموعد">
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Modal isOpen={showModal} onClose={() => setShowModal(false)} title={workingHours.length > 0 ? 'تعديل أيام الدوام' : 'إضافة أيام الدوام'} size="lg">
        <div className="space-y-5">
          <div>
            <label className="block text-sm font-medium mb-2">أيام الدوام</label>
            <div className="space-y-3">
              {formDays.map((fd) => (
                <div key={fd.day} className="p-3 rounded-lg border">
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={fd.checked}
                      onChange={(e) => setFormDays(formDays.map((d) => d.day === fd.day ? { ...d, checked: e.target.checked } : d))}
                      className="h-5 w-5 rounded border-gray-300 text-primary focus:ring-primary"
                    />
                    <span className="text-sm font-medium">{DAY_LABELS[fd.day]}</span>
                  </label>
                  {fd.checked && (
                    <div className="grid grid-cols-2 gap-3 mt-3 mr-8">
                      <div>
                        <label className="block text-xs text-muted-foreground mb-1">من</label>
                        <input
                          type="time"
                          value={fd.startTime}
                          onChange={(e) => setFormDays(formDays.map((d) => d.day === fd.day ? { ...d, startTime: e.target.value } : d))}
                          className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-muted-foreground mb-1">إلى</label>
                        <input
                          type="time"
                          value={fd.endTime}
                          onChange={(e) => setFormDays(formDays.map((d) => d.day === fd.day ? { ...d, endTime: e.target.value } : d))}
                          className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                        />
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1.5">مدة الكشف</label>
            <select value={formDuration} onChange={(e) => setFormDuration(Number(e.target.value))} className="w-full border rounded-lg px-3 py-2 text-sm bg-background">
              <option value={15}>١٥ دقيقة</option>
              <option value={20}>٢٠ دقيقة</option>
              <option value={30}>٣٠ دقيقة</option>
              <option value={45}>٤٥ دقيقة</option>
              <option value={60}>ساعة</option>
            </select>
          </div>
          <p className="text-xs text-muted-foreground">تغيير أيام الدوام يعيد بناء المواعيد المتاحة، والمواعيد المحجوزة تبقى كما هي.</p>
          <div className="flex gap-3">
            <Button variant="outline" className="flex-1" onClick={() => setShowModal(false)}>إلغاء</Button>
            <Button className="flex-1" onClick={handleSave}>احفظ</Button>
          </div>
        </div>
      </Modal>
    </DashboardLayout>
  );
}

'use client';

import { useState, useEffect } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { doctorApi } from '@/lib/api';
import { weekDays } from '@/lib/utils';
import { IWorkingDay } from '@/types';
import toast from 'react-hot-toast';

export default function SchedulePage() {
  const [workingHours, setWorkingHours] = useState<IWorkingDay[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const [newSlot, setNewSlot] = useState({ date: '', startTime: '09:00', endTime: '09:30' });

  useEffect(() => { loadSchedule(); }, []);

  const loadSchedule = async () => {
    try {
      const res = await doctorApi.getAppointments({ limit: '1' });
      const doctorId = (res.data.appointments[0]?.doctor as any)?._id;
      if (doctorId) {
        const docRes = await doctorApi.getById(doctorId);
        setWorkingHours(docRes.data.doctor?.workingHours || []);
      }
    } catch (error) { console.error(error); }
    finally { setLoading(false); }
  };

  const addSlot = async () => {
    if (!newSlot.date || !newSlot.startTime || !newSlot.endTime) { toast.error('يرجى ملء جميع الحقول'); return; }
    try { await doctorApi.addSlot(newSlot); toast.success('تم إضافة الموعد بنجاح'); setShowAddModal(false); loadSchedule(); }
    catch (error) { console.error(error); }
  };

  const deleteSlot = async (day: string, slotId: string) => {
    try { await doctorApi.deleteSlot(day, slotId); toast.success('تم حذف الموعد'); loadSchedule(); }
    catch (error) { console.error(error); }
  };

  return (
    <DashboardLayout allowedRoles={['doctor']}>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div><h1 className="text-3xl font-bold">جدول المواعيد</h1><p className="text-muted-foreground mt-1">إدارة أوقات العمل والمواعيد المتاحة</p></div>
          <Button onClick={() => setShowAddModal(true)}><Plus className="h-4 w-4 ml-2" />إضافة موعد</Button>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {weekDays.map((day) => {
            const wh = workingHours.find((w) => w.day === day.value);
            if (!wh || !wh.isAvailable) {
              return (<Card key={day.value} className="opacity-60"><CardHeader><CardTitle className="text-lg">{day.label}</CardTitle></CardHeader><CardContent><p className="text-muted-foreground text-sm">يوم عطلة</p></CardContent></Card>);
            }
            return (
              <Card key={day.value}><CardHeader><CardTitle className="text-lg flex items-center justify-between"><span>{day.label}</span><span className="text-sm text-muted-foreground font-normal">{wh.startTime} - {wh.endTime}</span></CardTitle></CardHeader>
                <CardContent>
                  {wh.slots.filter((s) => !s.isBlocked).length === 0 ? (
                    <p className="text-muted-foreground text-sm">لا توجد مواعيد متاحة</p>
                  ) : (
                    <div className="grid grid-cols-3 gap-2">
                      {wh.slots.filter((s) => !s.isBlocked).sort((a, b) => a.startTime.localeCompare(b.startTime)).map((slot) => (
                        <div key={slot._id} className={`p-2 rounded-lg text-center text-sm border relative group ${slot.isBooked ? 'bg-green-50 border-green-200 text-green-700' : 'bg-blue-50 border-blue-200'}`}>
                          <p className="font-medium">{slot.startTime}</p>
                          <p className="text-xs">{slot.isBooked ? 'محجوز' : 'متاح'}</p>
                          {!slot.isBooked && (
                            <button onClick={() => deleteSlot(day.value, slot._id!)} className="absolute -top-2 -left-2 p-1 bg-red-500 text-white rounded-full opacity-0 group-hover:opacity-100 transition-opacity"><Trash2 className="h-3 w-3" /></button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>
      <Modal isOpen={showAddModal} onClose={() => setShowAddModal(false)} title="إضافة موعد جديد" size="md">
        <div className="space-y-4">
          <Input label="التاريخ" type="date" value={newSlot.date} onChange={(e) => setNewSlot({ ...newSlot, date: e.target.value })} />
          <div className="grid grid-cols-2 gap-4"><Input label="وقت البدء" type="time" value={newSlot.startTime} onChange={(e) => setNewSlot({ ...newSlot, startTime: e.target.value })} /><Input label="وقت الانتهاء" type="time" value={newSlot.endTime} onChange={(e) => setNewSlot({ ...newSlot, endTime: e.target.value })} /></div>
          <Button className="w-full" onClick={addSlot}>إضافة الموعد</Button>
        </div>
      </Modal>
    </DashboardLayout>
  );
}

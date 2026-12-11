'use client';

import { useState, useEffect, useRef } from 'react';
import { Modal, isAnyModalOpen } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { Star } from 'lucide-react';
import { appointmentApi, reviewApi } from '@/lib/api';
import toast from 'react-hot-toast';
import { useAppSelector } from '@/hooks/redux';

const STORAGE_KEY = 'reviewPromptedAppointments';

/** Appointments this browser has already been asked about. */
const readPrompted = (): string[] => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const markPrompted = (appointmentId: string) => {
  try {
    const next = Array.from(new Set([...readPrompted(), appointmentId])).slice(-50);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Private mode with no storage: the prompt may return on the next visit,
    // which is better than crashing the page.
  }
};

export function ReviewPrompt() {
  const { user } = useAppSelector((state) => state.auth);
  const [pendingReviews, setPendingReviews] = useState<any[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [current, setCurrent] = useState<any>(null);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [loading, setLoading] = useState(false);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    if (!user || user.role !== 'patient') return;
    let cancelled = false;
    appointmentApi.getPendingReviews().then((res) => {
      if (cancelled) return;
      // Each completed visit is asked about once, no matter how many pages the
      // patient opens afterwards.
      const prompted = readPrompted();
      // Each entry is a completed appointment.
      const pending = (res.data.pendingReviews || []).filter(
        (item: any) => item?._id && !prompted.includes(String(item._id))
      );
      if (pending.length > 0) {
        setPendingReviews(pending);
        setCurrent(pending[0]);
      }
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [user]);

  // Wait for the page to settle and for any other modal to close, so the
  // prompt never lands on top of a form the patient just opened.
  useEffect(() => {
    if (!current || showModal) return;
    let attempts = 0;
    timerRef.current = setInterval(() => {
      attempts += 1;
      if (!isAnyModalOpen()) {
        markPrompted(String(current._id));
        setShowModal(true);
        if (timerRef.current) clearInterval(timerRef.current);
      } else if (attempts > 40) {
        // Give up quietly rather than interrupting a form.
        if (timerRef.current) clearInterval(timerRef.current);
      }
    }, 500);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [current, showModal]);

  const submitReview = async () => {
    if (!rating) { toast.error('اختر تقييماً'); return; }
    setLoading(true);
    try {
      await reviewApi.create({
        doctorId: current.doctor._id,
        appointmentId: current._id,
        rating,
        comment,
        familyMemberName: current.familyMemberName,
        familyMemberRelation: current.familyMemberRelation,
      });
      toast.success('تم إرسال تقييمك');
      setShowModal(false);
      const remaining = pendingReviews.slice(1);
      setPendingReviews(remaining);
      setRating(0);
      setComment('');
      setCurrent(remaining[0] || null);
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  };

  const skip = () => {
    setShowModal(false);
    const remaining = pendingReviews.slice(1);
    setPendingReviews(remaining);
    setRating(0);
    setComment('');
    setCurrent(remaining[0] || null);
  };

  if (!current) return null;
  const doctor = current.doctor || {};
  const doctorUser = doctor.user || {};

  return (
    <Modal isOpen={showModal} onClose={skip} title="تقييم زيارة" size="md">
      <div className="space-y-6 text-center">
        <p className="text-sm text-muted-foreground">كيف كانت زيارتك لد.</p>
        <p className="font-bold text-lg">{doctorUser.name}</p>
        <div className="flex items-center justify-center gap-2">
          {[1, 2, 3, 4, 5].map((star) => (
            <button key={star} type="button" onClick={() => setRating(star)} className="transition-transform hover:scale-110">
              <Star className={`h-10 w-10 ${star <= rating ? 'text-yellow-500 fill-yellow-500' : 'text-gray-300'}`} />
            </button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">{['', 'سيء', 'مقبول', 'جيد', 'جيد جداً', 'ممتاز'][rating]}</p>
        <textarea className="w-full rounded-lg border border-input bg-background p-3 text-sm rtl-input min-h-[80px]" placeholder="اكتب رأيك..." value={comment} onChange={(e) => setComment(e.target.value)} />
        <div className="flex gap-3">
          <Button variant="outline" className="flex-1" onClick={skip}>تخطي</Button>
          <Button className="flex-1" onClick={submitReview} loading={loading}>إرسال التقييم</Button>
        </div>
      </div>
    </Modal>
  );
}

'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { Users, Search, User, Calendar as CalendarIcon, Droplets, ChevronLeft, Clock } from 'lucide-react';
import { DashboardLayout } from '@/components/shared/DashboardLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { doctorApi } from '@/lib/api';
import { formatArabicDate } from '@/lib/utils';

interface DoctorPatientRow {
  _id: string;
  user?: { name?: string; email?: string; avatar?: string; phone?: string };
  gender?: string;
  dateOfBirth?: string;
  bloodGroup?: string;
  appointmentCount: number;
  lastVisit?: string | null;
  nextVisit?: string | null;
  hasConfirmed: boolean;
}

export default function PatientsPage() {
  const [patients, setPatients] = useState<DoctorPatientRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    doctorApi
      .getPatients(debouncedSearch ? { search: debouncedSearch } : undefined)
      .then((res) => {
        if (!cancelled) setPatients(res.data.patients || []);
      })
      .catch(console.error)
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [debouncedSearch]);

  return (
    <DashboardLayout allowedRoles={['doctor', 'assistant']}>
      <div className="space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold">المرضى</h1>
            <p className="text-muted-foreground mt-1">كل مريض حجز عندك، مع آخر زيارة والزيارة القادمة</p>
          </div>
          <div className="relative w-full md:w-72">
            <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="ابحث بالاسم أو البريد أو الهاتف"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pr-9"
            />
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-36 rounded-xl" />
            ))}
          </div>
        ) : patients.length === 0 ? (
          <div className="text-center py-16">
            <Users className="h-16 w-16 mx-auto mb-4 text-muted-foreground/50" />
            <h3 className="text-xl font-semibold">
              {debouncedSearch ? 'لا يوجد مريض بهذا البحث' : 'لا يوجد مرضى بعد'}
            </h3>
            <p className="text-muted-foreground mt-2">
              {debouncedSearch ? 'جرّب اسماً أو بريداً آخر' : 'سيظهر هنا كل مريض يحجز عندك، بعد تأكيد الموعد أو قبله'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {patients.map((patient) => {
              const body = (
                <CardContent className="p-6">
                  <div className="flex items-center gap-4 mb-4">
                    <Avatar
                      src={patient.user?.avatar}
                      alt={patient.user?.name}
                      fallback={(patient.user?.name || 'م')[0]}
                      size="lg"
                    />
                    <div className="min-w-0 flex-1">
                      <h3 className="font-semibold truncate">{patient.user?.name || 'مريض'}</h3>
                      <p className="text-sm text-muted-foreground truncate">{patient.user?.email}</p>
                      {patient.user?.phone && <p className="text-xs text-muted-foreground">{patient.user.phone}</p>}
                    </div>
                    {patient.hasConfirmed && <ChevronLeft className="h-5 w-5 text-muted-foreground shrink-0" />}
                  </div>
                  <div className="space-y-2 text-sm text-muted-foreground">
                    {patient.gender && (
                      <p className="flex items-center gap-2">
                        <User className="h-4 w-4" />
                        {patient.gender === 'male' ? 'ذكر' : 'أنثى'}
                      </p>
                    )}
                    {patient.bloodGroup && (
                      <p className="flex items-center gap-2">
                        <Droplets className="h-4 w-4 text-red-500" />
                        {patient.bloodGroup}
                      </p>
                    )}
                    {patient.dateOfBirth && (
                      <p className="flex items-center gap-2">
                        <CalendarIcon className="h-4 w-4" />
                        {formatArabicDate(patient.dateOfBirth)}
                      </p>
                    )}
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <Badge variant="secondary">{patient.appointmentCount.toLocaleString('ar-EG')} موعد</Badge>
                    {patient.nextVisit && (
                      <Badge variant="outline" className="gap-1">
                        <Clock className="h-3 w-3" />
                        القادم {formatArabicDate(patient.nextVisit)}
                      </Badge>
                    )}
                    {!patient.hasConfirmed && <Badge variant="outline">بانتظار تأكيد الموعد</Badge>}
                  </div>
                </CardContent>
              );

              return patient.hasConfirmed ? (
                <Link key={patient._id} href={`/patients/${patient._id}`} className="block">
                  <Card className="card-hover h-full">{body}</Card>
                </Link>
              ) : (
                <Card key={patient._id} className="h-full opacity-80">
                  {body}
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}

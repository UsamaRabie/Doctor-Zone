import { Response, NextFunction } from 'express';
import Patient from '../models/Patient';
import Doctor from '../models/Doctor';
import { AuthRequest } from '../types';

export const toggleFavoriteDoctor = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const patient = await Patient.findOne({ user: req.user?.id });
    if (!patient) {
      res.status(404).json({ message: 'المريض غير موجود' });
      return;
    }

    const doctorId = req.params.doctorId;
    const index = patient.favoriteDoctors.indexOf(doctorId as any);

    if (index > -1) {
      patient.favoriteDoctors.splice(index, 1);
      await patient.save();
      res.json({ success: true, isFavorite: false, message: 'تم إزالة الطبيب من المفضلة' });
    } else {
      patient.favoriteDoctors.push(doctorId as any);
      await patient.save();
      res.json({ success: true, isFavorite: true, message: 'تم إضافة الطبيب إلى المفضلة' });
    }
  } catch (error) {
    next(error);
  }
};

export const getFavoriteDoctors = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const patient = await Patient.findOne({ user: req.user?.id });
    if (!patient) {
      res.status(404).json({ message: 'المريض غير موجود' });
      return;
    }

    const doctors = await Doctor.find({ _id: { $in: patient.favoriteDoctors } })
      .populate('user', 'name email avatar');

    res.json({ success: true, doctors });
  } catch (error) {
    next(error);
  }
};

export const updatePatientProfile = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const patient = await Patient.findOne({ user: req.user?.id });
    if (!patient) {
      res.status(404).json({ message: 'المريض غير موجود' });
      return;
    }

    const { dateOfBirth, gender, bloodGroup, allergies, medicalHistory } = req.body;
    if (dateOfBirth) patient.dateOfBirth = new Date(dateOfBirth);
    if (gender) patient.gender = gender;
    if (bloodGroup) patient.bloodGroup = bloodGroup;
    if (allergies) patient.allergies = allergies;
    if (medicalHistory) patient.medicalHistory = medicalHistory;

    await patient.save();

    res.json({ success: true, patient });
  } catch (error) {
    next(error);
  }
};

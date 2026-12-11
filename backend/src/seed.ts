import mongoose from 'mongoose';
import dotenv from 'dotenv';
import User from './models/User';
import Doctor from './models/Doctor';
import Patient from './models/Patient';

dotenv.config();

const doctors = [
  {
    name: 'أحمد السيد',
    email: 'ahmed@doctor.com',
    specialty: 'قلب وأوعية دموية',
    gender: 'male',
    qualifications: ['كلية الطب - جامعة القاهرة', 'بورد أمراض القلب'],
    experience: 15,
    bio: 'استشاري أمراض القلب والقسطرة التداخلية بمستشفى القصر العيني',
    clinicLocation: 'القاهرة - المهندسين - شارع جامعة الدول',
    consultationFee: 300,
  },
  {
    name: 'سارة محمد',
    email: 'sara@doctor.com',
    specialty: 'أطفال وحديثي الولادة',
    gender: 'female',
    qualifications: ['كلية الطب - جامعة عين شمس', 'ماجستير طب الأطفال'],
    experience: 10,
    bio: 'استشاري طب الأطفال وحديثي الولادة بمستشفى الأطفال التخصصي',
    clinicLocation: 'القاهرة - مدينة نصر - شارع عباس العقاد',
    consultationFee: 200,
  },
  {
    name: 'محمد علي',
    email: 'mohamed@doctor.com',
    specialty: 'عظام ومفاصل',
    gender: 'male',
    qualifications: ['كلية الطب - جامعة الإسكندرية', 'زمالة جراحة العظام'],
    experience: 12,
    bio: 'أخصائي جراحة العظام والمفاصل والمناظير',
    clinicLocation: 'الإسكندرية - سموحة - شارع 45',
    consultationFee: 250,
  },
  {
    name: 'نورة خالد',
    email: 'noura@doctor.com',
    specialty: 'نساء وتوليد',
    gender: 'female',
    qualifications: ['كلية الطب - جامعة القاهرة', 'دكتوراه النساء والتوليد'],
    experience: 8,
    bio: 'استشاري أمراض النساء والتوليد والحقن المجهري',
    clinicLocation: 'الجيزة - الدقي - شارع التحرير',
    consultationFee: 350,
  },
  {
    name: 'خالد عبدالله',
    email: 'khaled@doctor.com',
    specialty: 'جلدية وتجميل',
    gender: 'male',
    qualifications: ['كلية الطب - جامعة الزقازيق', 'زمالة الأمراض الجلدية'],
    experience: 14,
    bio: 'استشاري الأمراض الجلدية والتجميل والليزر',
    clinicLocation: 'القاهرة - المعادي - شارع 9',
    consultationFee: 280,
  },
  {
    name: 'فاطمة حسن',
    email: 'fatma@doctor.com',
    specialty: 'أنف وأذن وحنجرة',
    gender: 'female',
    qualifications: ['كلية الطب - جامعة المنصورة', 'ماجستير الأنف والأذن والحنجرة'],
    experience: 9,
    bio: 'أخصائي أمراض الأنف والأذن والحنجرة وجراحات المناظير',
    clinicLocation: 'المنصورة - شارع الجيش',
    consultationFee: 180,
  },
  {
    name: 'عمر عبدالرحمن',
    email: 'omar@doctor.com',
    specialty: 'باطنة',
    gender: 'male',
    qualifications: ['كلية الطب - جامعة طنطا', 'بورد الباطنة العامة'],
    experience: 11,
    bio: 'استشاري الأمراض الباطنة والسكر والغدد الصماء',
    clinicLocation: 'القاهرة - مصر الجديدة - شارع الحجاز',
    consultationFee: 220,
  },
  {
    name: 'لينا إبراهيم',
    email: 'lina@doctor.com',
    specialty: 'نفسية وعصبية',
    gender: 'female',
    qualifications: ['كلية الطب - جامعة القاهرة', 'زمالة الطب النفسي'],
    experience: 7,
    bio: 'أخصائي الطب النفسي وعلاج الإدمان والاضطرابات العصبية',
    clinicLocation: 'القاهرة - الزمالك - شارع 26 يوليو',
    consultationFee: 300,
  },
  {
    name: 'يوسف كمال',
    email: 'youssef@doctor.com',
    specialty: 'مسالك بولية',
    gender: 'male',
    qualifications: ['كلية الطب - جامعة الإسكندرية', 'زمالة جراحة المسالك البولية'],
    experience: 13,
    bio: 'استشاري جراحة المسالك البولية والعقم عند الرجال',
    clinicLocation: 'الإسكندرية - محطة الرمل - شارع سعد زغلول',
    consultationFee: 320,
  },
  {
    name: 'هدى عادل',
    email: 'hoda@doctor.com',
    specialty: 'عيون',
    gender: 'female',
    qualifications: ['كلية الطب - جامعة عين شمس', 'بورد طب وجراحة العيون'],
    experience: 10,
    bio: 'استشاري طب وجراحة العيون والمياه البيضاء والزرقاء وتصحيح الإبصار بالليزر',
    clinicLocation: 'القاهرة - وسط البلد - شارع طلعت حرب',
    consultationFee: 270,
  },
];

async function seed() {
  try {
    await mongoose.connect(process.env.MONGODB_URI || '');
    console.log('📦 متصل بقاعدة البيانات');

    const dayNames = ['saturday', 'sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday'];

    for (const doc of doctors) {
      const existingUser = await User.findOne({ email: doc.email });
      if (existingUser) {
        await Doctor.updateOne({ user: existingUser._id }, { gender: doc.gender });
        console.log(`✅ تم تحديث ${doc.name} - الجنس: ${doc.gender === 'female' ? 'أنثى' : 'ذكر'}`);
        continue;
      }

      const user = await User.create({
        name: doc.name,
        email: doc.email,
        password: '123456',
        role: 'doctor',
        isVerified: true,
        isActive: true,
      });

      await Doctor.create({
        user: user._id,
        specialty: doc.specialty,
        gender: (doc as any).gender || 'male',
        qualifications: doc.qualifications,
        certifications: [],
        experience: doc.experience,
        bio: doc.bio,
        clinicLocation: doc.clinicLocation,
        consultationFee: doc.consultationFee,
        slotDuration: 30,
        workingHours: [],
        isApproved: true,
        rating: 0,
        totalReviews: 0,
        totalPatients: Math.floor(Math.random() * 200) + 30,
      });

      console.log(`✅ تم إضافة الطبيب: ${doc.name} - ${doc.specialty}`);
    }

    const patientEmail = 'patient@test.com';
    const existingPatient = await User.findOne({ email: patientEmail });
    if (!existingPatient) {
      const patientUser = await User.create({
        name: 'عمر المستخدم',
        email: patientEmail,
        password: '123456',
        role: 'patient',
        isVerified: true,
        isActive: true,
      });

      await Patient.create({
        user: patientUser._id,
        gender: 'ذكر',
        allergies: ['بنسلين', 'مكسرات'],
        chronicDiseases: [{ name: 'سكري من النوع الثاني', diagnosedDate: new Date('2022-03-15'), notes: 'يحتاج متابعة دورية', reminderInterval: 90 }],
        familyMembers: [
          { name: 'فاطمة أحمد', relation: 'wife', gender: 'female', dateOfBirth: new Date('1990-05-20'), allergies: [] },
          { name: 'محمد عمر', relation: 'son', gender: 'male', dateOfBirth: new Date('2018-11-10'), allergies: ['ربو'] },
          { name: 'نور عمر', relation: 'daughter', gender: 'female', dateOfBirth: new Date('2020-07-03'), allergies: [] },
        ],
      });

      console.log('✅ تم إضافة المريض: عمر المستخدم');
    } else {
      console.log('⚠️  المريض موجود مسبقاً');
    }

    // The admin password is never committed. Set SEED_ADMIN_PASSWORD in .env;
    // the fallback exists only for a local development database and seeding is
    // refused outright in production without one.
    const DEV_ADMIN_PASSWORD = '<set via SEED_ADMIN_PASSWORD>';
    const adminEmail = process.env.SEED_ADMIN_EMAIL || 'admin@test.com';

    if (process.env.NODE_ENV === 'production' && !process.env.SEED_ADMIN_PASSWORD) {
      console.error('❌ SEED_ADMIN_PASSWORD must be set when NODE_ENV=production');
      process.exit(1);
    }

    const adminPassword = process.env.SEED_ADMIN_PASSWORD || DEV_ADMIN_PASSWORD;
    const existingAdmin = await User.findOne({ email: adminEmail });
    if (!existingAdmin) {
      await User.create({
        name: 'مدير النظام',
        email: adminEmail,
        password: adminPassword,
        role: 'admin',
        isVerified: true,
        isActive: true,
      });
      console.log(`✅ تم إضافة المشرف: مدير النظام (${adminEmail})`);
      if (!process.env.SEED_ADMIN_PASSWORD) {
        console.warn('⚠️  تم استخدام كلمة مرور التطوير الافتراضية. ضع SEED_ADMIN_PASSWORD في .env لتغييرها.');
      }
    } else {
      // Seeding never resets a live account's password.
      console.log(`⚠️  المشرف موجود مسبقاً (${adminEmail}) - لم يتم تغيير كلمة المرور`);
    }

    console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('📋 بيانات تسجيل الدخول:');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('\n👨‍⚕️ الأطباء (كلمة المرور: 123456 للجميع):');
    console.log('──────────────────────────────');
    for (const doc of doctors) {
      console.log(`   ${doc.name.padEnd(16)} | ${doc.email.padEnd(25)} | ${doc.specialty}`);
    }
    console.log('\n👤 المريض:');
    console.log(`   عمر المستخدم          | patient@test.com`);
    console.log('\n👑 المشرف:');
    console.log(`   مدير النظام           | ${adminEmail}`);
    console.log('\n━ كلمة مرور الأطباء والمريض: 123456 ━');
    console.log('━ كلمة مرور المشرف: من SEED_ADMIN_PASSWORD (أو الافتراضية للتطوير فقط) ━');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');

    await mongoose.disconnect();
    process.exit(0);
  } catch (error) {
    console.error('❌ خطأ:', error);
    process.exit(1);
  }
}

seed();

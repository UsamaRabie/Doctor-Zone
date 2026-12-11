import mongoose from 'mongoose';
import dotenv from 'dotenv';
import User from './models/User';
import Patient from './models/Patient';
import Appointment from './models/Appointment';

dotenv.config();

/**
 * Renames the demo patient in place. The record keeps its _id, so every
 * appointment, lab result, review and medical entry that points at it stays
 * attached; only the display name changes.
 *
 *   npm run rename:patient -- --dry-run     # show what would change
 *   npm run rename:patient                  # apply
 */

// The demo patient is identified by its seed email, so no old name has to stay
// in the code once the rename has run.
const PATIENT_EMAIL = process.env.PATIENT_EMAIL || 'patient@test.com';
const NEW_NAME = 'أحمد محمد';
// The seeded family members carried the old family name; keep the household
// consistent with the new one instead of leaving two "عمر" children behind.
const FAMILY_RENAMES: Array<[string, string]> = [
  ['محمد عمر', 'محمد أحمد'],
  ['نور عمر', 'نور أحمد'],
];

const dryRun = process.argv.includes('--dry-run');

const run = async (): Promise<void> => {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('MONGODB_URI is required (set it in backend/.env).');
    process.exit(1);
  }

  await mongoose.connect(uri);
  console.log(`Connected. ${dryRun ? 'DRY RUN - nothing is written.' : 'Applying changes.'}`);

  const users = await User.find({ email: PATIENT_EMAIL });
  if (users.length === 0) {
    console.log(`No user with email ${PATIENT_EMAIL} found. Nothing to rename.`);
  }

  for (const user of users) {
    const patient = await Patient.findOne({ user: user._id });
    const appointments = patient ? await Appointment.countDocuments({ patient: patient._id }) : 0;
    console.log(`- ${user.email} (${user.role}): "${user.name}" -> ${NEW_NAME}; keeps ${appointments} appointment(s), id ${user._id}`);
    if (!dryRun) {
      user.name = NEW_NAME;
      await user.save();
    }

    if (patient) {
      let touched = 0;
      for (const member of patient.familyMembers as any[]) {
        const pair = FAMILY_RENAMES.find(([from]) => member.name === from);
        if (pair) {
          console.log(`  family member: ${pair[0]} -> ${pair[1]}`);
          member.name = pair[1];
          touched += 1;
        }
      }
      if (touched > 0 && !dryRun) await patient.save();
    }
  }

  const after = await User.findOne({ email: PATIENT_EMAIL });
  console.log(`Patient now: ${after ? after.name : '(missing)'}`);
  await mongoose.disconnect();
  process.exit(0);
};

run().catch(async (error) => {
  console.error('rename failed:', error);
  await mongoose.disconnect().catch(() => undefined);
  process.exit(1);
});

import mongoose from 'mongoose';
import Review from '../models/Review';
import { IS_PRODUCTION } from './env';

const connectDB = async (): Promise<void> => {
  try {
    const conn = await mongoose.connect(process.env.MONGODB_URI || '');
    console.log(`MongoDB Connected: ${conn.connection.host}`);

    // Index maintenance is a development convenience; a production boot must
    // not silently drop or rebuild indexes.
    if (!IS_PRODUCTION) {
      try {
        await conn.connection.db!.collection('reviews').dropIndex('appointment_1');
        console.log('Dropped old unique index on reviews.appointment');
      } catch {
        // Index may not exist; that's fine
      }

      await Review.syncIndexes();
    }
  } catch (error) {
    console.error(`Error: ${error}`);
    process.exit(1);
  }
};

export default connectDB;

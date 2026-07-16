import mongoose from 'mongoose';
import Review from '../models/Review';

const connectDB = async (): Promise<void> => {
  try {
    const conn = await mongoose.connect(process.env.MONGODB_URI || '');
    console.log(`MongoDB Connected: ${conn.connection.host}`);

    // Drop the old unique index on `appointment` in reviews collection
    try {
      await conn.connection.db!.collection('reviews').dropIndex('appointment_1');
      console.log('Dropped old unique index on reviews.appointment');
    } catch {
      // Index may not exist; that's fine
    }

    // Sync all Review model indexes with schema
    await Review.syncIndexes();
  } catch (error) {
    console.error(`Error: ${error}`);
    process.exit(1);
  }
};

export default connectDB;

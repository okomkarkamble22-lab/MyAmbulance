// Manages MongoDB database connection lifecycle.
import mongoose from 'mongoose';
import environment from './environment.js';

export const connectDatabase = async () => {
  if (!environment.mongoUri) {
    throw new Error('MONGODB_URI is not configured in .env');
  }

  try {
    await mongoose.connect(environment.mongoUri);

    console.log('MongoDB Connected Successfully!');
    console.log(`Database: ${mongoose.connection.name}`);

  } catch (error) {
    console.error('MongoDB connection failed');
    throw new Error('MongoDB connection failed');
  }
};

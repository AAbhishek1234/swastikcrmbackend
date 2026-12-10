import mongoose from 'mongoose';
import logger from './logger.js';

const connectDB = async () => {
  try {
    const connString = process.env.MONGODB_URI || 'mongodb://localhost:27017/bhakti_kunj';
    
    logger.info(`Attempting database connection to ${connString.replace(/:([^:@]+)@/, ':****@')}`);
    
    const conn = await mongoose.connect(connString);
    
    logger.info(`MongoDB Connected: ${conn.connection.host}`);
  } catch (error) {
    logger.error(`Database connection failed: ${error.message}`);
    process.exit(1);
  }
};

export default connectDB;

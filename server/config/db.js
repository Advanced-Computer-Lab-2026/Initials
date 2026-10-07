const mongoose = require('mongoose');

// MONGODB_URI is the team name; MONGO_URI is still accepted for older .env files.
async function connectDB(uri = process.env.MONGODB_URI || process.env.MONGO_URI) {
  if (!uri) {
    console.error('MONGODB_URI is required');
    process.exit(1);
  }

  try {
    await mongoose.connect(uri);
    console.log('MongoDB connected');
  } catch (error) {
    console.error(`MongoDB connection failed: ${error.message}`);
    process.exit(1);
  }
}

module.exports = connectDB;

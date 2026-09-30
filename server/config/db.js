const mongoose = require('mongoose');

async function connectDB(uri = process.env.MONGODB_URI) {
  await mongoose.connect(uri);
  console.log('MongoDB connected');
}

module.exports = connectDB;

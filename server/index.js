import express from 'express';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import termRoutes from './routes/termRoutes.js'; // Dev B only imports Term

dotenv.config();
const app = express();
app.use(express.json());

app.use('/api/terms', termRoutes); // Dev B only mounts Term

const PORT = process.env.PORT || 5000;
mongoose.connect(process.env.MONGODB_URI)
    .then(() => {
        app.listen(PORT, () => console.log(`🚀 Server running on port ${PORT}`));
    })
    .catch((err) => console.error(err));

    mongoose.connect(process.env.MONGODB_URI)
    .then(async () => {
        // Drop the stale index left over from previous schemas
        await mongoose.connection.collection('terms').dropIndex("termName_1").catch(() => {});
        
        app.listen(PORT, () => console.log(`🚀 Server running on port ${PORT}`));
    })
    .catch((err) => console.error(err));

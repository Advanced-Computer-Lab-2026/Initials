import express from 'express';
import mongoose from 'mongoose';
import dotenv from 'dotenv';

import termRoutes from './routes/termRoutes.js';
import courseRoutes from './routes/courseRoutes.js';
import offeringRoutes from './routes/offeringRoutes.js';


dotenv.config();


const app = express();


app.use(
    express.json({
        limit: '2mb'
    })
);


/* =========================================================
   ROUTES
   ========================================================= */

app.use(
    '/api/terms',
    termRoutes
);

app.use(
    '/api/courses',
    courseRoutes
);

app.use(
    '/api/offerings',
    offeringRoutes
);


const PORT =
    process.env.PORT || 5000;


/* =========================================================
   DATABASE + SERVER
   ========================================================= */

mongoose
    .connect(process.env.MONGODB_URI)
    .then(async () => {

        console.log('✅ MongoDB connected');

        console.log(
            'MongoDB host:',
            mongoose.connection.host
        );

        console.log(
            'MongoDB database:',
            mongoose.connection.name
        );

        const collections =
            await mongoose.connection.db
                .listCollections()
                .toArray();

        console.log(
            'Collections:',
            collections.map(
                (collection) => collection.name
            )
        );


        // TEMPORARY DEBUG
        const courses =
            await mongoose.connection
                .collection('courses')
                .find({})
                .toArray();

        console.log('Courses in MongoDB:');
        console.log(courses);


        await mongoose.connection
            .collection('terms')
            .dropIndex('termName_1')
            .catch(() => {});


        app.listen(PORT, () => {
            console.log(
                `🚀 Server running on port ${PORT}`
            );
        });
    })
    .catch((err) => {
        console.error(err);
    });
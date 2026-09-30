import Term from '../models/Term.js';

// Req 16: Create an academic term and define its registration/advising dates
const createTerm = async (req, res) => {
    try {
        const {
            termName,
            termStart,
            termEnd,
            teachingStart,
            teachingEnd,
            advisingDeadline,
            scheduleSwapDeadline
        } = req.body;
       
        const existingTerm = await Term.findOne({ termName });
        if (existingTerm) {
            return res.status(400).json({ message: "Term name already exists." });
        }

        const newTerm = await Term.create({
            termName,
            termStart,
            termEnd,
            teachingStart,
            teachingEnd,
            advisingDeadline,
            scheduleSwapDeadline
        });
       
        res.status(201).json(newTerm);
    } catch (error) {
        res.status(500).json({ message: "Server error creating term.", error: error.message });
    }
};

// Req 17: Update an academic term and its registration/advising dates
const updateTerm = async (req, res) => {
    try {
        const { termName } = req.params;

        const updatedTerm = await Term.findOneAndUpdate(
            { termName },
            req.body,
            {
                new: true,
                runValidators: true
            }
        );

        if (!updatedTerm) {
            return res.status(404).json({ message: "Term not found." });
        }
        res.status(200).json(updatedTerm);
    } catch (error) {
        res.status(500).json({ message: "Server error updating term.", error: error.message });
    }
};

const getAllTerms = async (req, res) => {
    try {
        const terms = await Term.find();
        res.status(200).json(terms);
    } catch (error) {
        res.status(500).json({ message: "Server error fetching terms.", error: error.message });
    }
};



export { createTerm, updateTerm, getAllTerms };  

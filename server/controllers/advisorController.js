const User = require('../models/User');
const Advisor = require('../models/Advisor');

const addAdvisor = async (req, res) => {
  try {
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({
        message: 'Advisor email is required',
      });
    }

    const user = await User.findOne({
      email: email.toLowerCase(),
      role: 'advisor',
    });

    if (!user) {
      return res.status(404).json({
        message: 'Advisor not found',
      });
    }

    const existingAdvisor = await Advisor.findOne({
      user: user._id,
    });

    if (existingAdvisor && existingAdvisor.isActive) {
      return res.status(400).json({
        message: 'Advisor is already in the advising system',
      });
    }

    if (existingAdvisor) {
      existingAdvisor.isActive = true;
      await existingAdvisor.save();

      return res.status(200).json({
        message: 'Advisor added successfully',
        advisor: {
          fullName: user.fullName,
          email: user.email,
        },
      });
    }

    await Advisor.create({
      user: user._id,
    });

    return res.status(201).json({
      message: 'Advisor added successfully',
      advisor: {
        fullName: user.fullName,
        email: user.email,
      },
    });
  } catch (error) {
    return res.status(500).json({
      message: 'Server error',
    });
  }
};


const findAdvisorByEmail = async (req, res) => {
  try {
    const { email } = req.query;

    if (!email) {
      return res.status(400).json({
        message: 'Advisor email is required',
      });
    }

    const user = await User.findOne({
      email: email.toLowerCase(),
      role: 'advisor',
    });

    if (!user) {
      return res.status(404).json({
        message: 'Advisor not found',
      });
    }

    return res.status(200).json({
      advisor: {
        fullName: user.fullName,
        email: user.email,
      },
    });
  } catch (error) {
    return res.status(500).json({
      message: 'Server error',
    });
  }
};

module.exports = {
  addAdvisor,
};
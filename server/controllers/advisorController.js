const User = require('../models/User');
const Advisor = require('../models/Advisor');
const AdvisingStudent = require('../models/AdvisingStudent');
const AdvisorAssignment = require('../models/AdvisorAssignment');
const { sendEmail } = require('../utils/sendEmail');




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
    console.error(`Find advisor error: ${error.message}`);

    return res.status(500).json({
      message: 'Server error',
    });
  }
};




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

      try {
        await sendEmail({
          to: user.email,
          subject: 'Added to the advising system',
          text: `Hello ${user.fullName}, you have been added to the advising system.`,
          html: `<p>Hello ${user.fullName},</p><p>You have been added to the advising system.</p>`,
        });
      } catch (emailError) {
        console.error(
          `Advisor notification email failed: ${emailError.message}`
        );
      }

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

    try {
      await sendEmail({
        to: user.email,
        subject: 'Added to the advising system',
        text: `Hello ${user.fullName}, you have been added to the advising system.`,
        html: `<p>Hello ${user.fullName},</p><p>You have been added to the advising system.</p>`,
      });
    } catch (emailError) {
      console.error(
        `Advisor notification email failed: ${emailError.message}`
      );
    }

    return res.status(201).json({
      message: 'Advisor added successfully',
      advisor: {
        fullName: user.fullName,
        email: user.email,
      },
    });
  } catch (error) {
    console.error(`Add advisor error: ${error.message}`);

    return res.status(500).json({
      message: 'Server error',
    });
  }
};




const removeAdvisor = async (req, res) => {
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

    const advisor = await Advisor.findOne({
      user: user._id,
    });

    if (!advisor || !advisor.isActive) {
      return res.status(400).json({
        message: 'Advisor is not active in the advising system',
      });
    }

  
    advisor.isActive = false;
    await advisor.save();


    try {
      await sendEmail({
        to: user.email,
        subject: 'Removed from the advising system',
        text: `Hello ${user.fullName}, you have been removed from the advising system.`,
        html: `<p>Hello ${user.fullName},</p><p>You have been removed from the advising system.</p>`,
      });
    } catch (emailError) {
      console.error(
        `Advisor notification email failed: ${emailError.message}`
      );
    }

    return res.status(200).json({
      message: 'Advisor removed successfully',
    });
  } catch (error) {
    console.error(`Remove advisor error: ${error.message}`);

    return res.status(500).json({
      message: 'Server error',
    });
  }
};




const assignAdvisor = async (req, res) => {
  try {
    const { studentId, advisorEmail } = req.body;

    if (!studentId || !advisorEmail) {
      return res.status(400).json({
        message: 'Student ID and advisor email are required',
      });
    }

   
    const student = await AdvisingStudent.findOne({
      studentId,
    });

    if (!student) {
      return res.status(404).json({
        message: 'Advising student not found',
      });
    }

    
    const user = await User.findOne({
      email: advisorEmail.toLowerCase(),
      role: 'advisor',
    });

    if (!user) {
      return res.status(404).json({
        message: 'Advisor not found',
      });
    }

    
    const advisor = await Advisor.findOne({
      user: user._id,
      isActive: true,
    });

    if (!advisor) {
      return res.status(400).json({
        message: 'Advisor is not active in the advising system',
      });
    }


    const currentAssignment = await AdvisorAssignment.findOne({
      student: student._id,
      isCurrent: true,
    });

  
    if (currentAssignment) {
      currentAssignment.isCurrent = false;
      currentAssignment.unassignedAt = new Date();

      await currentAssignment.save();
    }

  
    await AdvisorAssignment.create({
      student: student._id,
      advisor: user._id,
    });

    student.assignedAdvisor = {
      fullName: user.fullName,
      email: user.email,
    };

    await student.save();

    return res.status(200).json({
      message: currentAssignment
        ? 'Advisor reassigned successfully'
        : 'Advisor assigned successfully',

      advisor: {
        fullName: user.fullName,
        email: user.email,
      },
    });
  } catch (error) {
    console.error(`Assign advisor error: ${error.message}`);

    return res.status(500).json({
      message: 'Server error',
    });
  }
};




const getAssignedAdvisor = async (req, res) => {
  try {
    const { studentId } = req.params;

    const student = await AdvisingStudent.findOne({
      studentId,
    });

    if (!student) {
      return res.status(404).json({
        message: 'Advising student not found',
      });
    }

    if (!student.assignedAdvisor) {
      return res.status(404).json({
        message: 'No advisor assigned',
      });
    }

    return res.status(200).json({
      advisor: {
        fullName: student.assignedAdvisor.fullName,
        email: student.assignedAdvisor.email,
      },
    });
  } catch (error) {
    console.error(`Get assigned advisor error: ${error.message}`);

    return res.status(500).json({
      message: 'Server error',
    });
  }
};




module.exports = {
  addAdvisor,
  findAdvisorByEmail,
  removeAdvisor,
  assignAdvisor,
  getAssignedAdvisor,
};
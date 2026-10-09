const crypto = require('crypto');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Student = require('../models/Student');
const { isGucEmail, emailMatchesRole } = require('../utils/emailRules');
const mail = require('../utils/sendEmail');
const { getAdvisorHistory } = require('../services/advisorAssignment');
const { getLatestActions } = require('../services/studentWorkflow');
const { getWorkflowState } = require('../services/workflowStatus');

const RESET_CODE_MINUTES = 15;
// A 6-digit code could be guessed by trying them all, so only a few wrong tries are allowed.
const MAX_RESET_ATTEMPTS = 5;
const MIN_PASSWORD_LENGTH = 8;

async function login(req, res) {
  try {
    const { email, password } = req.body || {};

    if (!email || !password) {
      return res.status(400).json({ message: 'Email and password are required' });
    }

    // Non-GUC emails can never have an account, so skip the database.
    // Same message as an unknown email, so nothing is revealed.
    if (!isGucEmail(String(email))) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail });

    // Same message for unknown email and wrong password, so attackers
    // cannot tell which emails have accounts.
    if (!user) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    const passwordMatches = await bcrypt.compare(String(password), user.password);
    if (!passwordMatches) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    if (!emailMatchesRole(user.email, user.role)) {
      return res.status(403).json({ message: 'Email domain does not match account role' });
    }

    if (!user.isActive) {
      return res.status(403).json({ message: 'Your account has been deactivated.' });
    }

    const token = jwt.sign(
      { id: user._id, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: '1d' }
    );

    return res.status(200).json({
      token,
      user: {
        id: user._id,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        isActive: user.isActive,
        inAdvisingSystem: user.inAdvisingSystem,
        // Students only: the client hides the swap pages from advising students.
        studentType: user.studentType,
      },
    });
  } catch (error) {
    console.error(`Login error: ${error.message}`);
    return res.status(500).json({ message: 'Server error' });
  }
}

// Always answers the same way, so nobody can tell which emails have accounts.
async function forgotPassword(req, res) {
  const genericResponse = {
    message: 'If an account exists for that email, a reset code has been sent',
  };

  try {
    const { email } = req.body || {};
    if (!email) {
      return res.status(400).json({ message: 'Email is required' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail });

    if (user && user.isActive) {
      const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');

      // Asking again replaces the previous code, so only the newest one works.
      user.resetCodeHash = await bcrypt.hash(code, 10);
      user.resetCodeExpires = new Date(Date.now() + RESET_CODE_MINUTES * 60 * 1000);
      user.resetCodeAttempts = 0;
      await user.save();

      // A failed email must not change the answer, or it would reveal that the account exists.
      try {
        await mail.sendPasswordResetEmail(user, code, RESET_CODE_MINUTES);
      } catch (error) {
        console.error(`Password reset email failed: ${error.message}`);
      }
    }

    return res.status(200).json(genericResponse);
  } catch (error) {
    console.error(`Forgot password error: ${error.message}`);
    return res.status(500).json({ message: 'Server error' });
  }
}

async function resetPassword(req, res) {
  try {
    const { email, otp, newPassword } = req.body || {};

    if (!email || !otp || !newPassword) {
      return res.status(400).json({ message: 'Email, code and new password are required' });
    }

    if (String(newPassword).length < MIN_PASSWORD_LENGTH) {
      return res
        .status(400)
        .json({ message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters` });
    }

    // One message for every failure, so a guesser learns nothing about the account or the code.
    const invalid = () => res.status(400).json({ message: 'That code is wrong or has expired. Request a new one.' });

    const normalizedEmail = String(email).trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail }).select(
      '+resetCodeHash +resetCodeExpires +resetCodeAttempts'
    );

    if (!user || !user.isActive || !user.resetCodeHash || !user.resetCodeExpires) {
      return invalid();
    }

    if (user.resetCodeExpires < new Date() || user.resetCodeAttempts >= MAX_RESET_ATTEMPTS) {
      return invalid();
    }

    const codeMatches = await bcrypt.compare(String(otp).trim(), user.resetCodeHash);
    if (!codeMatches) {
      // Atomic increment so parallel guesses cannot dodge the attempt limit.
      await User.updateOne({ _id: user._id }, { $inc: { resetCodeAttempts: 1 } });
      return invalid();
    }

    const password = await bcrypt.hash(String(newPassword), 10);

    // The update only applies while this exact code is still stored, so a code can never be used twice.
    const result = await User.updateOne(
      { _id: user._id, resetCodeHash: user.resetCodeHash },
      { $set: { password, resetCodeAttempts: 0 }, $unset: { resetCodeHash: '', resetCodeExpires: '' } }
    );

    if (result.modifiedCount !== 1) {
      return invalid();
    }

    return res.status(200).json({ message: 'Password has been reset' });
  } catch (error) {
    console.error(`Reset password error: ${error.message}`);
    return res.status(500).json({ message: 'Server error' });
  }
}

// The signed-in user's own profile. req.user is set by protect.
async function getMe(req, res) {
  try {
    // Only students have an advisor; swap the stored id for the advisor's name and email.
    // The schedule status is derived from the student's latest workflow action, never stored.
    if (req.user instanceof Student) {
      await req.user.populate('advisor', 'fullName email');
      const latest = (await getLatestActions([req.user._id])).get(String(req.user._id));
      const { status } = getWorkflowState(req.user.studentType, latest?.action);
      return res.status(200).json({ user: { ...req.user.toObject(), scheduleStatus: status || 'No schedule yet' } });
    }
    // A teaching assistant's profile carries the students they have advised, kept even after they stop advising.
    if (req.user.role === 'ta') {
      const advisingHistory = await getAdvisorHistory(req.user._id);
      return res.status(200).json({ user: { ...req.user.toObject(), advisingHistory } });
    }

    return res.status(200).json({ user: req.user });
  } catch (error) {
    console.error(`Get profile error: ${error.message}`);
    return res.status(500).json({ message: 'Server error' });
  }
}

module.exports = { login, forgotPassword, resetPassword, getMe };

const Wallet = require("../models/Wallet");

const getMyWallet = async (req, res) => {
  try {
    if (req.user.role !== "student") {
      return res.status(403).json({ message: "Only students can view a wallet" });
    }

    const wallet = await Wallet.findOne({ student: req.user._id });

    if (!wallet) {
      return res.status(200).json({ wallet: { balance: 0, transactions: [] } });
    }

    const data = wallet.toObject();
    data.transactions.sort((a, b) => b.createdAt - a.createdAt);

    return res.status(200).json({ wallet: data });
  } catch (error) {
    if (error.name === "CastError") {
      return res.status(400).json({ message: "Invalid user id" });
    }
    return res.status(500).json({ message: "Could not load the wallet" });
  }
};

module.exports = { getMyWallet };

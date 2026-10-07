// TEMPORARY stand-in for login. Delete this file when the real login is merged.
const fakeAuthWallet = (req, res, next) => {
  const userId = req.header("x-fake-user-id");
  const role = req.header("x-fake-role");

  if (!userId) {
    return res.status(401).json({ message: "Missing x-fake-user-id header" });
  }

  req.user = { _id: userId, role };
  next();
};

module.exports = fakeAuthWallet;

// Everything the app does with the database.
const mongoose = require('mongoose');

const Player = mongoose.model(
  'Player',
  new mongoose.Schema({
    fullname: String,
    phone: String,
    branch: String,
    semester: String,
    batsman: String,
    bowler: String,
    wk: String,
    other: String,
    team: String,
  }),
);

// One connection per running instance. A failed attempt is forgotten, so the next request tries again.
let connecting;
function connect() {
  connecting ??= mongoose
    .connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 8000 })
    .catch((error) => {
      connecting = undefined;
      throw error;
    });
  return connecting;
}

const PUBLIC_FIELDS = '-_id fullname branch semester batsman bowler wk other team';

module.exports = {
  async listPublic({ skip = 0, limit = 0, team } = {}) {
    await connect();
    return Player.find(team ? { team } : {}, PUBLIC_FIELDS).sort({ _id: 1 }).skip(skip).limit(limit).lean();
  },
  async count() {
    await connect();
    return Player.countDocuments({});
  },
  async teamSizes() {
    await connect();
    const rows = await Player.aggregate([{ $group: { _id: '$team', size: { $sum: 1 } } }]);
    return Object.fromEntries(rows.map((row) => [row._id, row.size]));
  },
  async listForAdmin() {
    await connect();
    return Player.find({}).sort({ _id: 1 }).lean();
  },
  async add(player) {
    await connect();
    await Player.create(player);
  },
  async setTeam(id, team) {
    await connect();
    return (await Player.updateOne({ _id: id }, { $set: { team } })).matchedCount === 1;
  },
  async remove(id) {
    await connect();
    return (await Player.deleteOne({ _id: id })).deletedCount === 1;
  },
  async erasePhones() {
    await connect();
    return (await Player.updateMany({ phone: { $exists: true } }, { $unset: { phone: 1 } })).modifiedCount;
  },
  close: () => mongoose.disconnect(),
};

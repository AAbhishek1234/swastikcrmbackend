import mongoose from 'mongoose';

// Atomic sequence numbers (e.g. for readable lead IDs).
const CounterSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  seq: { type: Number, default: 0 },
});

CounterSchema.statics.next = async function (key) {
  const doc = await this.findOneAndUpdate({ _id: key }, { $inc: { seq: 1 } }, { returnDocument: 'after', upsert: true });
  return doc.seq;
};

const Counter = mongoose.model('Counter', CounterSchema);
export default Counter;

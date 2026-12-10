import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

export const USER_ROLES = ['admin', 'manager', 'agent'];

const UserSchema = new mongoose.Schema({
  username: { type: String, required: [true, 'Username is required'], unique: true, trim: true, lowercase: true },
  name: { type: String, trim: true, default: '' },
  email: { type: String, required: [true, 'Email is required'], unique: true, trim: true, lowercase: true },
  phone: { type: String, trim: true, default: '' }, // agent's own number, used for click-to-call bridging
  password: { type: String, required: [true, 'Password is required'] },
  role: { type: String, enum: USER_ROLES, default: 'agent' },
  isActive: { type: Boolean, default: true },
  dailyCallTarget: { type: Number, default: 0 },
  lastLoginAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now },
});

UserSchema.pre('save', async function (next) {
  if (!this.isModified('password')) return next();
  try {
    const salt = await bcrypt.genSalt(10);
    this.password = await bcrypt.hash(this.password, salt);
    next();
  } catch (err) {
    next(err);
  }
});

UserSchema.methods.comparePassword = async function (candidatePassword) {
  return bcrypt.compare(candidatePassword, this.password);
};

UserSchema.virtual('displayName').get(function () {
  return this.name || this.username;
});

UserSchema.set('toJSON', {
  virtuals: true,
  transform: (doc, ret) => {
    delete ret.password;
    delete ret.id;
    return ret;
  },
});

const User = mongoose.model('User', UserSchema);
export default User;

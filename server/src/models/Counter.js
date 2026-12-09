import mongoose from 'mongoose';

const counterSchema = new mongoose.Schema(
  {
    locationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Location',
      required: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    code: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    status: {
      type: String,
      enum: ['open', 'closed'],
      required: true,
      default: 'closed',
    },
    supportedServiceIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Service',
      },
    ],
    assignedOperatorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    lastAssignedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

counterSchema.index({ locationId: 1, code: 1 }, { unique: true });
counterSchema.index({ locationId: 1, status: 1 });
counterSchema.index({ supportedServiceIds: 1 });

export const Counter = mongoose.model('Counter', counterSchema);

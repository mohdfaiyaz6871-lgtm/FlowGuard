import mongoose from 'mongoose';

const serviceSchema = new mongoose.Schema(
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
    prefix: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 4,
    },
    averageDurationMinutes: {
      type: Number,
      required: true,
      min: 1,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

serviceSchema.index({ locationId: 1, name: 1 }, { unique: true });
serviceSchema.index({ locationId: 1, prefix: 1 }, { unique: true });
serviceSchema.index({ locationId: 1, isActive: 1 });

export const Service = mongoose.model('Service', serviceSchema);

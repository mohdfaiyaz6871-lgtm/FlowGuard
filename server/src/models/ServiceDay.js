import mongoose from 'mongoose';

const serviceDaySchema = new mongoose.Schema(
  {
    locationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Location',
      required: true,
    },
    localDate: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
    status: {
      type: String,
      enum: ['open', 'closed'],
      required: true,
      default: 'open',
    },
    lastSequence: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    openedAt: {
      type: Date,
      default: Date.now,
    },
    closedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

serviceDaySchema.index({ locationId: 1, localDate: 1 }, { unique: true });

export const ServiceDay = mongoose.model('ServiceDay', serviceDaySchema);

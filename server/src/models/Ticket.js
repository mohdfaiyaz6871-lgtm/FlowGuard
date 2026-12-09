import crypto from 'node:crypto';
import mongoose from 'mongoose';

const ticketSchema = new mongoose.Schema(
  {
    locationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Location',
      required: true,
    },
    serviceDayId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ServiceDay',
      required: true,
    },
    serviceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Service',
      required: true,
    },
    sequenceNumber: {
      type: Number,
      required: true,
      min: 1,
    },
    ticketCode: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    publicToken: {
      type: String,
      required: true,
      default: () => crypto.randomBytes(16).toString('hex'),
    },
    status: {
      type: String,
      enum: ['waiting', 'called', 'serving', 'completed', 'cancelled', 'no_show'],
      required: true,
      default: 'waiting',
    },
    counterId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Counter',
      default: null,
    },
    operatorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    lastActionBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    estimatedWaitMinutes: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    calledAt: {
      type: Date,
      default: null,
    },
    skippedAt: {
      type: Date,
      default: null,
    },
    servingStartedAt: {
      type: Date,
      default: null,
    },
    completedAt: {
      type: Date,
      default: null,
    },
    cancelledAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

ticketSchema.index({ serviceDayId: 1, sequenceNumber: 1 }, { unique: true });
ticketSchema.index({ publicToken: 1 }, { unique: true });
ticketSchema.index({ serviceDayId: 1, status: 1, sequenceNumber: 1 });
ticketSchema.index({ serviceDayId: 1, serviceId: 1, status: 1, sequenceNumber: 1 });
ticketSchema.index({ counterId: 1, status: 1 });

export const Ticket = mongoose.model('Ticket', ticketSchema);

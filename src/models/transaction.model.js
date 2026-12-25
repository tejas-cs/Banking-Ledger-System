const mongoose = require("mongoose")

const transactionSchema = new mongoose.Schema({

  initiatedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "user",
    required: [true, "Transaction must record who initiated it"]
  },
  fromAccount: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "account",
    required: [true, "Transaction must be associated with a from account"],
    index: true
  },
  toAccount: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "account",
    required: [true, "transaction must be associated with a to account"],
    index: true
  },
  status: {
    type: String,
    enum: {
      values: ["PENDING", "COMPLETED", "FAILED", "REVERSED"],
      message: "Status can be either PENDING, COMPLETED, FAILED or REVERSED"
    },
    default: "PENDING"
  },
  amount: {
    type: Number,
    required: [true, "Amount is required for a transaction"],
    min: [0.01, "transaction amount can not be zero or negative"]
  },
  idempotencyKey: {
    type: String,
    required: [true, "Idempotency Key is required for creating a transaction"],
  },
  failureReason: {
    type: String
  }
}, {
  timestamps: true
})

transactionSchema.index({ initiatedBy: 1, idempotencyKey: 1 }, {unique: true})

const transactionModel = mongoose.model("transaction", transactionSchema)

module.exports = transactionModel
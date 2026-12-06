const transactionModel = require("../models/transaction.model")
const ledgerModel = require("../models/ledger.model")
const accountModel = require("../models/account.model")
const mongoose = require("mongoose")

async function claimIdempotencyKey({ fromAccount, toAccount, amount, idempotencyKey }) {
  // Standalone insert, OUTSIDE any multi-document session. A unique-index
  // conflict here is always an immediate, unambiguous E11000 - no snapshot
  // isolation ambiguity like there is inside a transaction.
  try {
    const transaction = await transactionModel.create({
      fromAccount, toAccount, amount, idempotencyKey, status: "PENDING"
    })
    return { transaction, alreadyExisted: false }
  } catch (err) {
    if (err.code === 11000) {
      const existing = await transactionModel.findOne({ idempotencyKey })
      return { transaction: existing, alreadyExisted: true }
    }
    throw err
  }
}

function respondForExistingTransaction(res, transaction) {
  if (transaction.status === "COMPLETED") {
    return res.status(200).json({
      message: "Transaction already completed",
      transaction
    })
  }
  if (transaction.status === "PENDING") {
    return res.status(200).json({
      message: "Transaction is still processing"
    })
  }
  if (transaction.status === "FAILED") {
    return res.status(500).json({
      message: "Transaction failed please retry"
    })
  }
  if (transaction.status === "REVERSED") {
    return res.status(500).json({
      message: "Transaction was reversed please retry"
    })
  }
}

async function moveFunds({ transaction, fromAccountId, toAccountId }) {
  const session = await mongoose.startSession()
  session.startTransaction()

  try {
    await ledgerModel.create([{
      account: fromAccountId,
      amount: transaction.amount,
      transaction: transaction._id,
      type: "DEBIT"
    }], { session })

    await ledgerModel.create([{
      account: toAccountId,
      amount: transaction.amount,
      transaction: transaction._id,
      type: "CREDIT"
    }], { session })

    transaction.status = "COMPLETED"
    await transaction.save({ session })

    await session.commitTransaction()
    session.endSession()

    return { success: true }

  } catch (err) {
    await session.abortTransaction()
    session.endSession()

    // The idempotency key is already claimed (status PENDING) - mark it
    // FAILED rather than leaving it stuck in PENDING forever. This is a
    // separate, non-transactional write since the session that just
    // aborted can no longer be used.
    transaction.status = "FAILED"
    await transaction.save()

    console.error("Fund movement failed:", err)
    return { success: false, error: err }
  }
}

async function createTransaction(req, res) {

  //Validate request

  const { fromAccount, toAccount, amount, idempotencyKey } = req.body

  if (!fromAccount || !toAccount || !amount || !idempotencyKey) {
    return res.status(400).json({
      message: "FromAccount, toAccount, amount and idempotency Key is required"
    })
  }

  const fromUserAccount = await accountModel.findOne({
    _id: fromAccount,
  })

  const toUserAccount = await accountModel.findOne({
    _id: toAccount,
  })

  if (!fromUserAccount || !toUserAccount) {
    return res.status(400).json({
      message: "Invalid fromAccount or to Account"
    })
  }

  //check account status

  if (fromUserAccount.status !== "ACTIVE" || toUserAccount.status !== "ACTIVE") {
    return res.status(400).json({
      message: "Both account should be active to process transaction"
    })
  }

  // derive sender balance from ledger

  const balance = await fromUserAccount.getBalance()

  if (balance < amount) {
    return res.status(400).json({
      message: `Insufficient balance. Current balance is ${balance}. Requested amount is ${amount}`
    })
  }

  // Claim the idempotency key FIRST. This is the atomic, reliable guard
  // against duplicate/concurrent requests - see explanation above.
  const { transaction, alreadyExisted } = await claimIdempotencyKey({
    fromAccount, toAccount, amount, idempotencyKey
  })

  if (alreadyExisted) {
    return respondForExistingTransaction(res, transaction)
  }

  const result = await moveFunds({
    transaction,
    fromAccountId: fromAccount,
    toAccountId: toAccount
  })

  if (!result.success) {
    return res.status(500).json({
      message: "Transaction failed, no funds were moved"
    })
  }

  return res.status(200).json({
    message: "Transaction completed successfully",
    transaction
  })
}

async function createInitialFundsTransaction(req, res) {
  const { toAccount, amount, idempotencyKey } = req.body

  if (!toAccount || !amount || !idempotencyKey) {
    return res.status(400).json({
      message: "toAccount, amount, idempotencyKey are required"
    })
  }

  const toUserAccount = await accountModel.findOne({
    _id: toAccount,
  })

  if (!toUserAccount) {
    return res.status(400).json({
      message: "Invalid toAccount"
    })
  }

  const fromUserAccount = await accountModel.findOne({
    user: req.user._id
  })

  if (!fromUserAccount) {
    return res.status(400).json({
      message: "System user account not found"
    })
  }

  const { transaction, alreadyExisted } = await claimIdempotencyKey({
    fromAccount: fromUserAccount._id,
    toAccount,
    amount,
    idempotencyKey
  })

  if (alreadyExisted) {
    return respondForExistingTransaction(res, transaction)
  }

  const result = await moveFunds({
    transaction,
    fromAccountId: fromUserAccount._id,
    toAccountId: toAccount
  })

  if (!result.success) {
    return res.status(500).json({
      message: "Transaction failed, no funds were moved"
    })
  }

  return res.status(201).json({
    message: "Initial funds transaction completed successfully",
    transaction
  })
}

module.exports = {
  createTransaction,
  createInitialFundsTransaction
}

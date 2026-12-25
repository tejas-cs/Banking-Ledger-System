const transactionModel = require("../models/transaction.model");
const ledgerModel = require("../models/ledger.model");
const accountModel = require("../models/account.model");
const mongoose = require("mongoose");
const { isValidAmount } = require("../utils/amount");

class TransferError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function claimIdempotencyKey({ initiatedBy, fromAccount, toAccount, amount, idempotencyKey }) {
  try {
    const transaction = await transactionModel.create({ initiatedBy, fromAccount, toAccount, amount, idempotencyKey, status: "PENDING" });
    return { transaction, alreadyExisted: false };
  } catch (err) {
    if (err.code === 11000) {
      const existing = await transactionModel.findOne({ initiatedBy, idempotencyKey });
      return { transaction: existing, alreadyExisted: true };
    }
    throw err;
  } 
}

function isSameRequest(existing, { fromAccount, toAccount, amount }) {
  return String(existing.fromAccount) === String(fromAccount) && String(existing.toAccount) === String(toAccount) && existing.amount === amount;
}

function respondForExistingTransaction(res, transaction) {
  if (transaction.status === "COMPLETED") {
    return res.status(200).json({ message: "Transaction already completed", transaction });
  }
  if (transaction.status === "PENDING") {
    return res.status(202).json({ message: "Transaction is still processing", transaction });
  }
  if (transaction.status === "FAILED") {
    return res.status(409).json({ message: "This Transaction failed earlier. Send a new request with NEW idempotency key to retry"});
  } // For Revered
  return res.status(409).json({ message: "This transaction was reversed. Send a new request with NEW idempotency key to retry"});
}
async function executeTransfer({ transactionId, fromAccountId, toAccountId, amount, allowOverdraft = false }) {
  await mongoose.connection.transaction(async (session) => {
    const fromAccount = await accountModel.findOneAndUpdate(
      { _id: fromAccountId, status: "ACTIVE"},
      { $inc: { lockVersion: 1 } },
      { session, returnDocument: "after" }
    );

    if(!fromAccount) {
      throw new TransferError(409, "Source account is not active");
    }

    const toAccount = await accountModel.findOne(
      { _id: toAccountId, status: "ACTIVE" }
    ).session(session);

    if(!toAccount) {
      throw new TransferError(409, "Destination account is not active");
    }

    if(!allowOverdraft) {
      const balance = await fromAccount.getBalance(session);
      if(balance < amount) {
        throw new TransferError(422, `Insufficient balance. Current balance is ${balance}. Requested amount is ${amount}`);
      }
    }

    await ledgerModel.create([
      { account: fromAccountId, amount, transaction: transactionId, type: "DEBIT" },
      { account: toAccountId, amount, transaction: transactionId, type: "CREDIT" }
    ], { session, ordered: true })
    
    await transactionModel.updateOne({ _id: transactionId }, { status: "COMPLETED" }, { session });
  })
}

async function runTransfer(res, transaction, options = {}) {
  try {
    await executeTransfer(
      { transactionId: transaction._id,
        fromAccountId: transaction.fromAccount,
        toAccountId: transaction.toAccount,
        amount: transaction.amount,
        ...options
    })
  } catch (err) {
    await transactionModel.updateOne(
      { _id: transaction._id},
      { status: "FAILED", failureReason: err.message }
    )
    if(err instanceof TransferError) {
      return { ok: false, response: res.status(err.status).json({ message: err.message }) }
    }
    throw err;
  }

  const completed = await transactionModel.findById(transaction._id);
  return { ok: true, transaction: completed };
}

async function createTransaction(req, res) {
  const { fromAccount, toAccount, amount, idempotencyKey } = req.body

  if (!fromAccount || !toAccount || amount === undefined || amount === null || !idempotencyKey){
    return res.status(400).json({
      message: "fromAccount, toAccount, amount and idempotencyKey are required"
    })
  }

  if (typeof idempotencyKey !== "string" || idempotencyKey.length > 100) {
    return res.status(400).json({
      message: "idempotencyKey must be a string of at most 100 characters"
    })
  }

  if (!isValidAmount(amount)) {
    return res.status(400).json({
      message: "Amount must be a positive number with at most two decimal places"
    })
  }

  if (!mongoose.isValidObjectId(fromAccount) || !mongoose.isValidObjectId(toAccount)) {
    return res.status(400).json({
      message: "Invalid Account id"
    })
  }

  if(String(fromAccount) === String(toAccount)) {
    return res.status(400).json({
      message: "Cannot transfer to the same account"
    })
  }

  const fromUserAccount = await accountModel.findOne({
    _id: fromAccount,
    user: req.user._id
  })

  if (!fromUserAccount) {
    return res.status(403).json({
      message: "You do not own the source account"
    })
  }

  const toUserAccount = await accountModel.findById(toAccount)

  if (!toUserAccount) {
    return res.status(400).json({
      message: "Invalid toAccount"
    })
  }

  const { transaction, alreadyExisted } = await claimIdempotencyKey({
    initiatedBy: req.user._id,
    fromAccount,
    toAccount,
    amount,
    idempotencyKey
  })

  if (alreadyExisted) {
    if (!isSameRequest(transaction, { fromAccount, toAccount, amount})) {
      return res.status(422).json({
        message: "IdempotencyKey was already claimed with different request"
      })
    }
    return respondForExistingTransaction(res, transaction)
  }

  const result = await runTransfer(res, transaction)
  if (!result.ok) {
    return result.response
  }

  return res.status(201).json({
    message: "Transaction completed successfully",
    transaction: result.transaction
  })
}

async function createInitialFundsTransaction(req, res) {
  const { toAccount, amount, idempotencyKey } = req.body

  if (!toAccount || amount === undefined || amount === null || !idempotencyKey){
    return res.status(400).json({
      message: "toAccount, amount and idempotencyKey are required"
    });
  }

  if (typeof idempotencyKey != "string" || idempotencyKey.length > 100) {
    return res.status(400).json({
      message: "idempotencyKey must be a string of at most 100 characters"
    });
  }

  if (!isValidAmount(amount)) {
    return res.status(400).json({
      message: "Amount must be a positive number with at most two decimal places"
    });
  }

  if (!mongoose.isValidObjectId(toAccount)) {
    return res.status(400).json({
      message: "Invalid toAccount"
    });
  }

  const toUserAccount = await accountModel.findById(toAccount);

  if (!toUserAccount) {
    return res.status(400).json({
      message: "Invalid toAccount"
    })
  }

  const fromUserAccount = await accountModel.findOne({
    user: req.user._id,
  })

  if(!fromUserAccount) {
    return res.status(400).json({
      message: "System user account not found"
    });
  }

 const { transaction, alreadyExisted } = await claimIdempotencyKey({
    initiatedBy: req.user._id,
    fromAccount: fromUserAccount._id,
    toAccount,
    amount,
    idempotencyKey
 }) ;

 if (alreadyExisted) {
  if (!isSameRequest(transaction, { fromAccount: fromUserAccount._id, toAccount, amount})) {
    return res.status(422).json({
      message: "IdempotencyKey was already claimed with different request"
    });
  }
  return respondForExistingTransaction(res, transaction)
 }

 const result = await runTransfer(res, transaction, { allowOverdraft: true });

 if (!result.ok) return result.response;

 return res.status(201).json({
  message: "initial funds transaction completed successfully",
  transaction: result.transaction
 });
}

module.exports = {
  createTransaction,
  createInitialFundsTransaction
}
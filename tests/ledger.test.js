const ledgerModel = require("../src/models/ledger.model");
const { twoUsers } = require("./fixtures");
const { transfer } = require("./helpers");

test("Ledger rows can not be updated or deleted", async () => {
    const { alice, aliceAcc, bobAcc } = await twoUsers();
    await transfer(alice.token, { fromAccount: aliceAcc, toAccount: bobAcc, amount: 10, idempotencyKey: "l-1" });
    const row = await ledgerModel.findOne({});
    await expect(ledgerModel.updateOne(
        { _id: row._id },
        { amount: 1 }
    )).rejects.toThrow(/immutable/);
    await expect(ledgerModel.findOneAndUpdate(
        { _id: row._id},
        { amount: 1 }
    )).rejects.toThrow(/immutable/);
    await expect(ledgerModel.deleteMany({})).rejects.toThrow(/immutable/);
    await expect(ledgerModel.deleteOne({ _id: row._id })).rejects.toThrow(/immutable/);
})

test("Changing an immutable field on a loaded document is ignored on save", async () => {
    const { alice, aliceAcc, bobAcc } = await twoUsers();
    await transfer(alice.token, { fromAccount: aliceAcc, toAccount: bobAcc, amount: 10, idempotencyKey: "l-2"});
    const row = await ledgerModel.findOne({ type: "DEBIT", amount: 10});
    row.amount = 9999;
    await row.save();
    const again = await ledgerModel.findById(row._id);
    expect(again.amount).toBe(10);
})

test("Ledger row's account and transaction fields are indexed", async () => {
    const indexes = await ledgerModel.collection.indexes();
    const keys = indexes.map((i) => Object.keys(i.key).join(","));
    expect(keys).toEqual(expect.arrayContaining(["account", "transaction"]));
})
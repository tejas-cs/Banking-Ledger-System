const { transfer, balanceOf } = require("./helpers");
const { twoUsers } = require("./fixtures");

test("A stranger can not move money out of someone else's account", async () => {
    const { alice, aliceAcc, bob, bobAcc } = await twoUsers();
    const res = await transfer(bob.token, { fromAccount: aliceAcc, toAccount: bobAcc, amount: 50, idempotencyKey: "steal-1" });
    expect(res.status).toBe(403);
    expect(await balanceOf(alice.token, aliceAcc)).toBe(100);
    expect(await balanceOf(bob.token, bobAcc)).toBe(0); 
})

test("the owner can transfer to another user's account", async () => {
    const { alice, aliceAcc, bob, bobAcc} = await twoUsers();
    const res = await transfer(alice.token, { fromAccount: aliceAcc, toAccount: bobAcc, amount: 40, idempotencyKey: "pay-1"});
    expect(res.status).toBe(201);
    expect(await balanceOf(alice.token, aliceAcc)).toBe(60);
    expect(await balanceOf(bob.token, bobAcc)).toBe(40);    
})

test("Invalid ids and self transfer are rejected with 400", async () => {
    const { alice, aliceAcc, bob, bobAcc } = await twoUsers();
    let res = await transfer(alice.token, {fromAccount: "not-an-id", toAccount: bobAcc, amount: 5, idempotencyKey: "i-1" });
    expect(res.status).toBe(400);
    res = await transfer(alice.token, { fromAccount: aliceAcc, toAccount: aliceAcc, amount: 5, idempotencyKey: "i-2" });
    expect(res.status).toBe(400);
})

test("A transfer to an acount that does not exists is rejected", async () => {
    const { alice, aliceAcc, bob, bobAcc } = await twoUsers();
    const res = await transfer(alice.token, { fromAccount: aliceAcc, toAccount: "64b7f0f0f0f0f0f0f0f0f0f0", amount: 5, idempotencyKey: "i-3" });
    expect(res.status).toBe(400);
})

test("A frozen source account can not send money, and the transaction is marked failed", async () => {
    const { alice, aliceAcc, bob, bobAcc } = await twoUsers();
    const accountModel = require("../src/models/account.model");
    const transactionModel = require("../src/models/transaction.model");
    await accountModel.updateOne({ _id: aliceAcc }, { status: "FROZEN" });
    const res = await transfer(alice.token, { fromAccount: aliceAcc, toAccount: bobAcc, amount: 5, idempotencyKey: "f-1" });
    expect(res.status).toBe(409);
    const t = await transactionModel.findOne({
        idempotencyKey: "f-1"
    });
    expect(t.status).toBe("FAILED");
    expect(t.failureReason).toMatch(/not active/);
})
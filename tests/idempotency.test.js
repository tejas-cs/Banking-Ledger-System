const { transfer, balanceOf, fund } = require("./helpers")
const { twoUsers } = require("./fixtures");
const transactionModel = require("../src/models/transaction.model");

test("Replaying the same request returns the original result and debits only once", async () => {
    const { alice, aliceAcc, bob, bobAcc } = await twoUsers();
    const body = { fromAccount: aliceAcc, toAccount: bobAcc, amount: 30, idempotencyKey: "once" };
    const first = await transfer(alice.token, body);
    const second = await transfer(alice.token, body);
    expect(first.status).toBe(201);
    expect(second.status).toBe(200);

    expect(second.body.transaction._id).toBe(first.body.transaction._id);
    expect(await balanceOf(alice.token, aliceAcc)).toBe(70);
})

test("Same key sent multiple times still moves the money once", async () => {
    const { alice, aliceAcc, bobAcc} = await twoUsers();
    const body = { fromAccount: aliceAcc, toAccount: bobAcc, amount: 30, idempotencyKey: "burst"};
    await Promise.all(Array.from({ length: 5 }, () => transfer(alice.token, body)));
    expect(await balanceOf(alice.token, aliceAcc)).toBe(70);
    expect(await transactionModel.countDocuments({ idempotencyKey: "burst"})).toBe(1);
})

test("Reusing a key with different amount is rejected", async () => {
    const { alice, aliceAcc, bobAcc}  = await twoUsers();
    await transfer(alice.token, { fromAccount: aliceAcc, toAccount: bobAcc, amount: 30, idempotencyKey: "same"});
    const res = await transfer(alice.token, { fromAccount: aliceAcc, toAccount: bobAcc, amount: 31, idempotencyKey: "same"});
    expect(res.status).toBe(422);
    expect(await balanceOf(alice.token, aliceAcc)).toBe(70);
})

test("two different users may use the same key", async () => {
    const { system, alice, aliceAcc, bob, bobAcc } = await twoUsers();
    await fund(system.token, bobAcc, 50, "seed-bob-2");
    const a = await transfer(alice.token, { fromAccount: aliceAcc, toAccount: bobAcc, amount: 10, idempotencyKey: "shared-key"});
    const b = await transfer(bob.token, { fromAccount: bobAcc, toAccount: aliceAcc, amount: 5, idempotencyKey: "shared-key"}); 
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);

    expect(b.body.transaction._id).not.toBe(a.body.transaction._id);
})

test("Failed transaction is not retired sliently: the same key answers 409", async () => {
    const { alice, aliceAcc, bobAcc } = await twoUsers();
    const bad = { fromAccount: aliceAcc, toAccount: bobAcc, amount: 500, idempotencyKey: "fail-1"};
    expect((await transfer(alice.token, bad)).status).toBe(422);
    expect((await transfer(alice.token, bad)).status).toBe(409);
    const good = await transfer(alice.token, { ...bad, amount: 5, idempotencyKey: "fail-2" });
    expect(good.status).toBe(201);
})

test("initial funds are idempotent too", async () => {
  const { system, aliceAcc, alice } = await twoUsers(0)
  await fund(system.token, aliceAcc, 100, "init-1")
  await fund(system.token, aliceAcc, 100, "init-1")
  expect(await balanceOf(alice.token, aliceAcc)).toBe(100)
})

test("Normal users can not call system initial-funds endpoint", async () =>{
    const { alice, aliceAcc } = await twoUsers(0);
    const res = await fund(alice.token, aliceAcc, 1000, "hack-1");
    expect(res.status).toBe(403);
})
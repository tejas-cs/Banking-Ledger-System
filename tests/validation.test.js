const { transfer, balanceOf } = require("./helpers");
const { twoUsers } = require("./fixtures");
const { isValidAmount } = require("../src/utils/amount");
const transactionModel = require("../src/models/transaction.model");

describe("isValidAmount", () => {
    test.each([1, 10.5, 0.01, 99.99, 10.1, 1000000, 10_000_000])("accepts %p", (v) => {
        expect(isValidAmount(v)).toBe(true);
    });
    test.each([0, -5, "100", null, undefined, NaN, Infinity, 0.001, 10.123, 10_000_001, true, {}, []])("rejects %p", (v) => {
        expect(isValidAmount(v)).toBe(false);
    });
})

test("bad amounts return 400 and move no money", async () => {
  const { alice, aliceAcc, bobAcc } = await twoUsers()
  const bad = [0, -5, "10", 0.001, null, 1e12]
  for (const [i, amount] of bad.entries()) {
    const res = await transfer(alice.token, { fromAccount: aliceAcc, toAccount: bobAcc, amount, idempotencyKey: "bad-" + i })
    expect(res.status).toBe(400)
  }
  expect(await balanceOf(alice.token, aliceAcc)).toBe(100)
})

test("a valid decimal amount works", async () => {
  const { alice, aliceAcc, bobAcc } = await twoUsers()
  const res = await transfer(alice.token, { fromAccount: aliceAcc, toAccount: bobAcc, amount: 10.5, idempotencyKey: "dec-1" })
  expect(res.status).toBe(201)
  expect(await balanceOf(alice.token, aliceAcc)).toBe(89.5)
})

test("Missing fields return 400", async () => {
    const { alice, aliceAcc } = await twoUsers();
    const res = await transfer(alice.token, { fromAccount: aliceAcc });
    expect(res.status).toBe(400);
})

test("Insufficient balance returns 422 and records a FAILED transaction", async () => {
    const { alice, aliceAcc, bob, bobAcc } = await twoUsers();

    const res = await transfer(alice.token, {
        fromAccount: aliceAcc,
        toAccount: bobAcc,
        amount: 100.01,
        idempotencyKey: "big-1"
    });

    // The request is valid, but the account has insufficient funds.
    expect(res.status).toBe(422);

    // Neither account should have been affected.
    expect(await balanceOf(alice.token, aliceAcc)).toBe(100);
    expect(await balanceOf(bob.token, bobAcc)).toBe(0);

    // The failed attempt should still be recorded.
    const transaction = await transactionModel.findOne({
        idempotencyKey: "big-1"
    });

    expect(transaction).toBeTruthy();
    expect(transaction.status).toBe("FAILED");
})
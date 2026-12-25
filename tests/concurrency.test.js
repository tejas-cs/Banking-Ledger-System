const { transfer, balanceOf, fund } = require("./helpers");
const { twoUsers } = require("./fixtures");
const ledgerModel = require("../src/models/ledger.model");

const ok = (r) => r.status === 200 || r.status === 201;

test("10 parallel transfers of 30 from a balance of 100: 3 succeed, balance can never be negative", async () => {
    const { alice, aliceAcc, bob, bobAcc } = await twoUsers();
    const results = await Promise.all(Array.from({ length: 10 }, (_, i) => 
        transfer(alice.token, { fromAccount: aliceAcc, toAccount: bobAcc, amount: 30, idempotencyKey: "k-" + i})));
    expect(results.filter(ok).length).toBe(3);
    expect(results.filter((r) => r.status === 422).length).toBe(7);
    expect(await balanceOf(alice.token, aliceAcc)).toBe(10);
    expect(await balanceOf(bob.token, bobAcc)).toBe(90);
})

test("repeat the race several times", async () => {
    for(let round = 0; round < 5; round++) {
        const { alice, aliceAcc, bobAcc} = await twoUsers();
        const results = await Promise.all(Array.from({ length: 8 }, (_, i) =>
            transfer(alice.token, { fromAccount: aliceAcc, toAccount: bobAcc, amount: 40, idempotencyKey: `r${round}-${i}`})));
        expect(results.filter(ok).length).toBe(2);
        expect(await balanceOf(alice.token, aliceAcc)).toBe(20)
    }
}, 120000)

test("Opposite transfers at same time do not deadlock and keeps the book balanced", async () => {
    const { system, alice, aliceAcc, bob, bobAcc } = await twoUsers(100);
    await fund(system.token, bobAcc, 100, "seed-bob");
    const calls = [];
    for(let i = 0; i < 5; i++) {
        calls.push(transfer(alice.token, { fromAccount: aliceAcc, toAccount: bobAcc, amount: 10, idempotencyKey: "ab-"  + i }));
        calls.push(transfer(bob.token, { fromAccount: bobAcc, toAccount: aliceAcc, amount: 10, idempotencyKey: "ba-" + i }));
    }
    const results = await Promise.all(calls);
    expect(results.every(ok)).toBe(true);
    expect(await balanceOf(alice.token, aliceAcc)).toBe(100);
    expect(await balanceOf(bob.token, bobAcc)).toBe(100);
})

test("The whole ledger always sums to zero (every debit has a matching credit)", async () => {
    const { alice, aliceAcc, bob, bobAcc } = await twoUsers();

    // Start six independent transfers concurrently.
    const results = await Promise.all(
        Array.from({ length: 6 }, (_, i) =>
            transfer(alice.token, {
                fromAccount: aliceAcc,
                toAccount: bobAcc,
                amount: 10,
                idempotencyKey: "z-" + i
            })
        )
    );

    // Confirm that all six transfers succeeded.
    expect(results.every(ok)).toBe(true);

    // Confirm the resulting account balances.
    expect(await balanceOf(alice.token, aliceAcc)).toBe(40);
    expect(await balanceOf(bob.token, bobAcc)).toBe(60);

    // Retrieve every ledger entry, including initial funding entries.
    const rows = await ledgerModel.find({});

    // Credits increase the ledger total; debits decrease it.
    const net = rows.reduce(
        (sum, row) =>
            sum + (row.type === "CREDIT" ? row.amount : -row.amount),
        0
    );

    // Every debit must have a corresponding credit.
    expect(net).toBe(0);
});

const { transfer, balanceOf } = require("./helpers")
const { twoUsers } = require("./fixtures")

test("BUG 1: a stranger can move money out of someone else's account", async () => {
  const { alice, aliceAcc, bob, bobAcc } = await twoUsers()
  const res = await transfer(bob.token, { fromAccount: aliceAcc, toAccount: bobAcc, amount: 50, idempotencyKey: "steal-1" })
  console.log("stranger transfer status:", res.status, "alice balance:", await balanceOf(alice.token, aliceAcc))
  expect(res.status).toBe(403)
})

test("BUG 2: concurrent transfers can overdraw", async () => {
  const { alice, aliceAcc, bobAcc } = await twoUsers()
  const results = await Promise.all(Array.from({ length: 10 }, (_, i) =>
    transfer(alice.token, { fromAccount: aliceAcc, toAccount: bobAcc, amount: 30, idempotencyKey: "k-" + i })))
  const ok = results.filter((r) => r.status === 200 || r.status === 201).length
  const bal = await balanceOf(alice.token, aliceAcc)
  console.log("successes:", ok, "alice final balance:", bal)
  expect(ok).toBe(3)
  expect(bal).toBe(10)
})

test("BUG 3: bad amounts are accepted or mishandled", async () => {
  const { alice, aliceAcc, bobAcc } = await twoUsers()
  for (const amount of [-5, "10", 0.001]) {
    const res = await transfer(alice.token, { fromAccount: aliceAcc, toAccount: bobAcc, amount, idempotencyKey: "a-" + String(amount) })
    console.log("amount", JSON.stringify(amount), "->", res.status)
  }
})
const { registerUser, createAccount, makeSystemUser, fund, balanceOf } = require("./helpers")

test("register, create account, receive initial funds, read balance", async() => {
    const system = await makeSystemUser();
    const alice = await registerUser();
    const aliceAccount = await createAccount(alice.token);

    const res = await fund(system.token, aliceAccount, 100, "fund-1")
    expect(res.status).toBe(201);
    expect(await balanceOf(alice.token, aliceAccount)).toBe(100);
})
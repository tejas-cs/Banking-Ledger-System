const { registerUser, createAccount, makeSystemUser, fund } = require("./helpers")

async function twoUsers (initial = 100) {
    const system = await makeSystemUser();
    const alice = await registerUser();
    const aliceAcc = await createAccount(alice.token);
    const bob =  await registerUser();
    const bobAcc = await createAccount(bob.token);
    if (initial > 0) await fund(system.token, aliceAcc, initial, "seed-" + aliceAcc);
    return { system, alice, aliceAcc, bob, bobAcc };
}

module.exports = { twoUsers }
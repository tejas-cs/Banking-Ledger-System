const request =  require("supertest");
const app = require("../src/app");
const userModel = require("../src/models/user.model");
const accountModel = require("../src/models/account.model");

let counter = 0;
const nextEmail = () => `user${Date.now()}${counter++}@example.com`;

async function registerUser (email = nextEmail()) {
    const res = await request(app)
    .post("/api/auth/register")
    .send({ email, name: "Test User", password: "password123" });
    if (res.status !== 201) throw new Error("register failed: " + JSON.stringify(res.body));
    return { token: res.body.token, userId: res.body.user._id, email };
}

async function createAccount (token) {
    const res = await request(app)
    .post("/api/accounts")
    .set("Authorization", `Bearer ${token}`);
    if (res.status !== 201) throw new Error("create account failed: " + JSON.stringify(res.body));
    return res.body.account._id;
}

async function makeSystemUser() {
    const email = nextEmail();
    await userModel.create({ email, name: "System", password: "password123", systemUser: true });
    const login = await request(app).post("/api/auth/login").send({ email, password: "password123" });
    const token = login.body.token;
    const user = await userModel.findOne({ email });
    const account = await accountModel.create({ user: user._id });
    return { token, accountId: String(account._id), userId: String(user._id) };
}

async function fund (systemToken, toAccount, amount, idempotencyKey) {
    return request(app)
    .post("/api/transactions/system/inital-funds")
    .set("Authorization", `Bearer ${systemToken}`)
    .send({ toAccount, amount, idempotencyKey });
}

function transfer (token, body) {
    return request(app)
    .post("/api/transactions")
    .set("Authorization", `Bearer ${token}`)
    .send(body);
}

async function balanceOf (token, accountId) {
    const res = await request(app)
        .get(`/api/accounts/balance/${accountId}`)
        .set("Authorization", `Bearer ${token}`);
    return res.body.balance;
}

module.exports = {
    request, app, registerUser, createAccount, makeSystemUser, fund, transfer, balanceOf
}
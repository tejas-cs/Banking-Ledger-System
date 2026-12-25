const { request, app, registerUser, createAccount } = require("./helpers");
const userModel = require("../src/models/user.model");
const tokenBlackListModel = require("../src/models/blackList.model");

test("Registering stores a hashed password, never the plain one", async () => {
    const { email } = await registerUser();
    const user = await userModel.findOne({ email }).select("+password")
    expect(user.password).not.toBe("password123");
    expect(user.password).toMatch(/^\$2[aby]\$/);
})

test("duplicate email is rejected; short password and non-string input give 400", async () => {
  const { email } = await registerUser();
  let res = await request(app).post("/api/auth/register").send({ email, name: "x", password: "password123" });
  expect(res.status).toBe(422);
  res = await request(app).post("/api/auth/register").send({ email: "a@b.co", name: "x", password: "short" });
  expect(res.status).toBe(400);
  res = await request(app).post("/api/auth/login").send({ email: { $ne: null }, password: { $ne: null } });
  expect(res.status).toBe(400);
})

test("Login failure gives the same message for unknown email and wrong password", async () => {
    const { email } = await registerUser();
    const a = await request(app).post("/api/auth/login").send({ email : "nobody@example.com", password: "password123" });
    const b = await request(app).post("/api/auth/login").send({ email, password: "wrong-password" });
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect(a.body.message).toBe(b.body.message);
})

test("The auth cookie is HttpOnly and SameSite=Lax", async () => {
    const res = await request(app).post("/api/auth/register").send({ email: "c@d.co", name: "x", password: "password123" });
    const cookie = res.header["set-cookie"][0];
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
})

test("Requests without or with a bad token get 401", async () => {
    let res = await request(app).get("/api/accounts");
    expect(res.status).toBe(401);
    res = await request(app).get("/api/accounts").set("Authorization", "Bearer garbage");
    expect(res.status).toBe(401);   
})

test("Logout black lists the token, and loggng out twice does not crash", async () => {
    const { token } = await registerUser();
    const accountId = await createAccount(token);
    expect(accountId).toBeTruthy();
    let res = await request(app).post("/api/auth/logout").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    res = await request(app).get("/api/accounts").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(401);
    res = await request(app).post("/api/auth/logout").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(await tokenBlackListModel.countDocuments({ token })).toBe(1);
})

test("The blacklsit has a TTL index", async () => {
    const idx = await tokenBlackListModel.collection.indexes();
    expect(idx.some((i) => i.expireAfterSeconds === 60 * 60 * 24 * 3)).toBe(true);
})

test("A token for a deleted user is rejcted with 401, not a crash", async () => {
    const { token, userId } = await registerUser();
    await userModel.deleteOne({ _id: userId });
    const res = await request(app).get("/api/accounts").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(401);
})

test("Another user's balance can not be read", async () => {
    const a = await registerUser();
    const accA = await createAccount(a.token);
    const b = await registerUser();
    const res = await request(app).get(`/api/accounts/balance/${accA}`).set("Authorization", `Bearer ${b.token}`);
    expect(res.status).toBe(404);
})
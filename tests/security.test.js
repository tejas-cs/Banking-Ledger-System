const express = require("express");
const request = require("supertest");
const{ app, request: req } = require("./helpers");
const { createLimiter } = require("../src/middleware/rateLimit.middleware");

test("Health check works and security headers are present", async () => {
    const res = await req(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["x-powered-by"]).toBeUndefined();
})

test("Unknown routes return 404 JSON; malformed JSON returns 400", async () => {
    let res = await req(app).get("/nope");
    expect(res.status).toBe(404);
    res = await req(app).post("/api/auth/login").set("Content-Type", "application/json").send("{bad-json");
    expect(res.status).toBe(400);
})

test("Oversized request bodies are rejected", async () => {
    const res = await req(app).post("/api/auth/login").send({ email: "a@b.co", password: "x".repeat(20000) });
    expect(res.status).toBe(413);
})

test("The rate limiter returns 429 after the limit is exceeded", async () => {
    const tiny = express();
    tiny.use(createLimiter({ windowMs : 60000, limit: 3 }));
    tiny.get("/", (_, res) => res.send("ok"));
    const codes = [];
    for (let i = 0; i < 5; i++) codes.push((await request(tiny).get("/")).status);
    expect(codes).toEqual([200, 200, 200, 429, 429])
})
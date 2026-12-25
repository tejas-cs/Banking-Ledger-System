const { rateLimit } = require("express-rate-limit")

function createLimiter({ windowMs, limit, message }) {
    return rateLimit({
        windowMs,
        limit,
        standardHeaders: "draft-7",
        legacyHeaders: false,
        message: {message: message || "Too many requests, please try again"}
    });
}

const authLimiter  = createLimiter({
    windowMs: 15 * 60 * 1000,
    limit: Number(process.env.AUTH_RATE_LIMIT) || 20,
    message: "Too many login attempts, please try again in 15 minutes"
});

const apiLimiter = createLimiter({
    windowMs: 60 * 1000,
    limit: Number(process.env.API_RATE_LIMIT) || 100
});

module.exports = {
    createLimiter, 
    authLimiter,
    apiLimiter
}
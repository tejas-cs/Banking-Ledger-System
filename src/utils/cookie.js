const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;

function baseOptions() {
    return {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax"
    }
}

const authCookieOptions = () => ({
    ...baseOptions(),
    maxAge: THREE_DAYS_MS
});

const clearCookieOptions = () => baseOptions();

module.exports = {
    authCookieOptions,
    clearCookieOptions
}
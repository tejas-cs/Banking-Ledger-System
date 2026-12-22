const MAX_AMOUNT = 10_000_000;

function isValidAmount(value) {
    if(typeof value !== "number" || !Number.isFinite(value)) return false;
    if(value <= 0 || value > MAX_AMOUNT) return false;
    const paise = value * 100;
    return Math.abs(paise - Math.round(paise)) < 1e-6;
}

module.exports = { isValidAmount, MAX_AMOUNT };
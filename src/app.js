const express = require("express");
const cookieParser= require("cookie-parser");
const helmet = require("helmet");

const { authLimiter, apiLimiter } = require("./middleware/rateLimit.middleware");
const authRouter = require("./routes/auth.routes");
const accountRouter = require("./routes/account.routes");
const transactionRoutes = require("./routes/transaction.routes");

const app = express();

app.set("trust proxy", 1);

app.use(helmet());
app.use(express.json({ limit: "10kb" }));
app.use(cookieParser());

app.get("/health", (req, res) => res.status(200).json({ status: "ok" }));

app.use("/api", apiLimiter);
app.use("/api/auth", authLimiter, authRouter);
app.use("/api/accounts", accountRouter);
app.use("/api/transactions", transactionRoutes);

app.use((req, res) => {
  res.status(404).json({ message: "Route not found" })
})

app.use((err, req, res, next) => {
  if (err.name === "CastError" || err.name === "ValidationError") {
    return res.status(400).json({
      message: err.message
    })
  }

  const status = err.statusCode || err.status || 500;
  if (status >= 500) console.error(err)

  const hideDetails = status >= 500 && process.env.NODE_ENV === "production";
  res.status(status).json({
    message: hideDetails ? "Internal server error" : err.message || "Internal server error"
  });
})

module.exports = app
const userModel = require("../models/user.model")
const jwt = require("jsonwebtoken")
const tokenBlackListModel = require("../models/blackList.model")
const { authCookieOptions, clearCookieOptions } = require("../utils/cookie")

function signToken(userId) {
    return jwt.sign({ userId }, process.env.JWT_SECRET, { expiresIn: "3d", algorithm: "HS256" })
}

async function userRegisterController(req, res) {
    const { email, password, name} = req.body;

    if (typeof email !== "string" || typeof password !== "string" || typeof name !== "string") {
        return res.status(400).json({
            message: "email, password and name are required strings"
        });
    }

    const isExists = await userModel.findOne({
        email: email.toLowerCase().trim()
    });

    if (isExists) {
        return res.status(422).json({
            message: "User already exists",
            status: "failed"
        });
    }

    const user = await userModel.create({ email, password, name });
    const token = signToken(user._id);

    res.cookie("token", token, authCookieOptions())

    res.status(201).json({
        user: {
            _id: user._id,
            email: user.email,
            name: user.name
        },
        token
    });
}

async function userLoginController(req, res) {
    const  { email, password } = req.body;

    if (typeof email !== "string" || typeof password !== "string") {
        return res.status(400).json({
            message: "email and password are required strings"
        });
    }

    const user = await userModel.findOne({ email: email.toLowerCase().trim() }).select("+password");

    if (!user) {
        return res.status(401).json({
            message: "Email or password not valid"
        });
    }

    const isValidPassword = await user.comparePassword(password);

    if (!isValidPassword) {
        return res.status(401).json({
            message: "Email or password not valid"
        });
    }

    const token = signToken(user._id);

    res.cookie("token", token, authCookieOptions());

    res.status(200).json({
        user: {
            _id: user._id,
            email: user.email,
            name: user.name
        },
        token
    });
}

async function userLogoutController(req, res) {
    const token = req.cookies?.token || req.headers.authorization?.split(" ")[1];

    if (!token) {
        return res.status(200).json({
            message: "Logged Out"
        });
    }

    await tokenBlackListModel.updateOne(
        { token },
        { $setOnInsert: { token } },
        { upsert: true }
    );

    res.clearCookie("token", clearCookieOptions());

    res.status(200).json({
        message: "User Logged out succesfuly"
    });
}

module.exports = {
    userRegisterController,
    userLoginController,
    userLogoutController
}
const userModel = require("../models/user.model")
const jwt = require("jsonwebtoken")
const tokenBlackListModel = require("../models/blackList.model")

function extractToken(req) {
    return req.cookies?.token || req.headers.authorization?.split(" ")[1]
}

async function authenticate(req, res, next, { requireSystemUser }) {
    const token = extractToken(req);

    if (!token) {
        return res.status(401).json({
            message: "Unauthorized access, token is missing"
        })
    }

    let user;
    try {
        if (await tokenBlackListModel.exists({ token })) {
            return res.status(401).json({
                message: "Unauthorized access, token is invalid"
            });
        }

        const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] });

        const query = userModel.findById(decoded.userId)

        if (requireSystemUser) {
            query.select("+systemUser");
        }
        
        user = await query;

    } catch (err) {
        return res.status(401).json({
            message: "unauthorized access, token is invalid"
        });
    }

    if (!user) {
        return res.status(401).json({
            message: "unauthorized access, token is invalid"
        });
    }

    if (requireSystemUser && !user.systemUser) {
        return res.status(403).json({
            message: "Forbidden access, not a system user"
        });
    }

    req.user = user;
    return next();
}

const authMiddleware  = (req, res, next) => authenticate(req, res, next, {requireSystemUser: false})

const authSystemUserMiddleware = (req, res, next) => authenticate(req, res, next, {requireSystemUser: true});

module.exports = {
    authMiddleware,
    authSystemUserMiddleware
}
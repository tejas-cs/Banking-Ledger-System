const mongoose = require("mongoose");

async function connectToDB() {
    try {
        await mongoose.connect(process.env.MONGO_URL);
        console.log("Server is connected to DB");
    } catch (err) {
        console.log("Error connecting to DB");
        console.log(err);
        process.exit(1);
    }
}

module.exports = connectToDB;
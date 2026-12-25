process.env.AUTH_RATE_LIMIT = "100000";
process.env.API_RATE_LIMIT = "100000";
process.env.JWT_SECRET = "test-secret-test-secret-test-secret";

const mongoose = require("mongoose");
const { MongoMemoryReplSet } = require("mongodb-memory-server");

require("../src/app");

let replset;

beforeAll (async () => {
    replset = await MongoMemoryReplSet.create( { replSet : { count : 1}});
    await mongoose.connect(replset.getUri());
    await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
})

afterEach (async () =>  {
    for (const collection of Object.values(mongoose.connection.collections)) {
        await collection.deleteMany({});
    }
})

afterAll (async () => {
    await mongoose.disconnect();
    await replset.stop();
})
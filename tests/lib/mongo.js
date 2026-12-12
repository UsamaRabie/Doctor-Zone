// Throwaway MongoDB for one suite run. The runner starts this, waits for the
// URI file, then seeds and starts the API against it. Killed with the run.
const { MongoMemoryServer } = require('mongodb-memory-server');
const fs = require('fs');

const PORT = Number(process.env.DZ_MONGO_PORT || 27099);
const URI_FILE = process.env.DZ_MONGO_URI_FILE || '/tmp/doctor-zone-mongo-uri.txt';

(async () => {
  const mongo = await MongoMemoryServer.create({
    instance: { port: PORT, dbName: 'doctorzone' },
  });
  fs.writeFileSync(URI_FILE, mongo.getUri());
  console.log('mongo up', mongo.getUri());
  setInterval(() => {}, 1 << 30);
})().catch((error) => {
  console.error('mongo failed', error);
  process.exit(1);
});

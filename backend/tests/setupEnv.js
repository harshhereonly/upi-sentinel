// Runs before any module loads: isolated test DB, stub ML service, fast hashing.
process.env.NODE_ENV = 'test';
process.env.MONGO_URI = process.env.MONGO_URI_TEST || 'mongodb://127.0.0.1:27017/upi_sentinel_test';
process.env.ML_SERVICE_URL = 'http://127.0.0.1:5999';
process.env.ML_TIMEOUT_MS = '500';
process.env.ML_API_KEY = '';
process.env.JWT_SECRET = 'test-secret-that-is-definitely-longer-than-32-chars';
process.env.BCRYPT_ROUNDS = '4';
process.env.CLIENT_ORIGIN = 'http://localhost:5173';

// MongoDB Initialization Script (used only with --profile full-s3)
const dbName = process.env.MONGO_INITDB_DATABASE || 'zero_knowledge_encryption';
db = db.getSiblingDB(dbName);

db.users.createIndex({ email: 1 }, { unique: true });
db.users.createIndex({ created_at: 1 });

db.encrypted_files.createIndex({ user_id: 1 });
db.encrypted_files.createIndex({ created_at: -1 });

db.activity_logs.createIndex({ user_id: 1, created_at: -1 });
db.activity_logs.createIndex({ created_at: 1 }, { expireAfterSeconds: 7776000 }); // 90 days TTL

db.otp_codes.createIndex({ expires_at: 1 }, { expireAfterSeconds: 0 });

print(`MongoDB initialized for database '${dbName}': indexes created successfully.`);

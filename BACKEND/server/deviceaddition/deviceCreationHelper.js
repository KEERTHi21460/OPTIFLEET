const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const axios = require("axios");

// Implement Fernet encryption in Node.js
function encryptFernet(plaintext, base64Key) {
  let keyBuffer = Buffer.from(base64Key, "base64");
  if (keyBuffer.length !== 32) {
    const normalizedKey = base64Key.replace(/-/g, "+").replace(/_/g, "/");
    keyBuffer = Buffer.from(normalizedKey, "base64");
  }
  if (keyBuffer.length !== 32) {
    throw new Error("Fernet key must be 32 bytes (base64 encoded)");
  }

  const signingKey = keyBuffer.slice(0, 16);
  const encryptionKey = keyBuffer.slice(16, 32);

  const version = Buffer.from([0x80]);
  const timestampSeconds = Math.floor(Date.now() / 1000);
  const timestamp = Buffer.alloc(8);
  timestamp.writeBigUInt64BE(BigInt(timestampSeconds));

  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv("aes-128-cbc", encryptionKey, iv);
  let ciphertext = cipher.update(plaintext, "utf8");
  ciphertext = Buffer.concat([ciphertext, cipher.final()]);

  const hmacInput = Buffer.concat([version, timestamp, iv, ciphertext]);
  const hmac = crypto.createHmac("sha256", signingKey).update(hmacInput).digest();

  const token = Buffer.concat([version, timestamp, iv, ciphertext, hmac]);
  return token.toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

async function runThingsBoardDeviceCreation(deviceName) {
  const secretKeyPath = path.join(__dirname, "secret.key");
  if (!fs.existsSync(secretKeyPath)) {
    throw new Error(`Secret key file not found at ${secretKeyPath}`);
  }
  const secretKey = fs.readFileSync(secretKeyPath, "utf8").trim();

  const baseUrl = (process.env.TB_URL || "http://183.82.114.29:8282").replace(/\/+$/, "");
  let token = null;

  // 1. Try API Key first if configured
  if (process.env.TB_API_KEY) {
    try {
      const headers = { "X-Authorization": `Bearer ${process.env.TB_API_KEY}` };
      // Verify token validity
      await axios.get(`${baseUrl}/api/auth/user`, { headers, timeout: 10000 });
      token = process.env.TB_API_KEY;
    } catch (e) {
      console.warn("TB_API_KEY auth failed, falling back to username/password login...");
    }
  }

  // 2. Fall back to username/password login
  if (!token) {
    if (!process.env.TB_USERNAME || !process.env.TB_PASSWORD) {
      throw new Error("Missing ThingsBoard credentials. Set TB_API_KEY or TB_USERNAME/TB_PASSWORD.");
    }
    const loginResponse = await axios.post(`${baseUrl}/api/auth/login`, {
      username: process.env.TB_USERNAME,
      password: process.env.TB_PASSWORD,
    }, { timeout: 20000 });

    token = loginResponse.data?.token;
    if (!token) {
      throw new Error("ThingsBoard login did not return a JWT token");
    }
  }

  const headers = {
    "X-Authorization": `Bearer ${token}`,
    "Content-Type": "application/json",
  };

  // 3. Create Device
  const deviceResponse = await axios.post(
    `${baseUrl}/api/device`,
    { name: deviceName, type: "default" },
    { headers, timeout: 20000 }
  );

  const thingsboardDeviceId = deviceResponse.data?.id?.id;
  if (!thingsboardDeviceId) {
    throw new Error("ThingsBoard did not return a device id");
  }

  // 4. Get Credentials (Access Token)
  const credentialsResponse = await axios.get(
    `${baseUrl}/api/device/${thingsboardDeviceId}/credentials`,
    { headers, timeout: 20000 }
  );

  const rawAccessToken = credentialsResponse.data?.credentialsId;
  if (!rawAccessToken) {
    throw new Error("ThingsBoard did not return an access token");
  }

  // 5. Encrypt access token using Fernet key
  const encryptedAccessToken = encryptFernet(rawAccessToken, secretKey);

  return {
    success: true,
    thingsboard_device_id: thingsboardDeviceId,
    tb_access_token: encryptedAccessToken,
  };
}

module.exports = {
  runThingsBoardDeviceCreation,
};

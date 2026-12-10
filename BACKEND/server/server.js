require("dotenv").config();

const express = require("express");
const cors = require("cors");
const http = require("http");
const https = require("https");
const { Server } = require("socket.io");
const axios = require("axios");
const db = require("./config/db");

// Configure global Axios defaults to disable keep-alive and prevent connection reuse timeouts (ECONNRESET)
axios.defaults.httpAgent = new http.Agent({ keepAlive: false });
axios.defaults.httpsAgent = new https.Agent({ keepAlive: false });
axios.defaults.headers.common["Connection"] = "close";

// Add response interceptor to transparently retry on connection resets
axios.interceptors.response.use(
  (response) => response,
  async (error) => {
    const { config } = error;
    if (!config || config.__isRetryRequest) {
      return Promise.reject(error);
    }

    const isConnectionReset =
      error.code === "ECONNRESET" ||
      error.message?.includes("ECONNRESET") ||
      error.message?.includes("socket hang up");

    if (isConnectionReset) {
      config.__isRetryRequest = true;
      console.warn(`⚠️ Connection reset detected. Retrying request to ${config.url}...`);
      await new Promise((resolve) => setTimeout(resolve, 500));
      return axios(config);
    }

    return Promise.reject(error);
  }
);

const app = express();
const server = http.createServer(app);


const io = new Server(server, { cors: { origin: "*" } });
app.set("io", io);

io.on("connection", (socket) => {
  console.log("Client connected:", socket.id);
  socket.on("disconnect", () => console.log("Client disconnected:", socket.id));
});

app.use(cors());
app.use(express.json({ limit: "2mb" }));

app.use("/api/auth",               require("./routes/authRoutes"));
app.use("/api/dashboard",          require("./routes/dashboardRoutes"));
app.use("/api/users",              require("./routes/userRoutes"));
app.use("/api/drivers",            require("./routes/driverRoutes"));
app.use("/api/vehicles",           require("./routes/vehicleRoutes"));
app.use("/api/devices",            require("./routes/deviceRoutes"));
app.use("/api/associations",       require("./routes/associationRoutes"));
app.use("/api/admin-associations", require("./routes/adminAssociationRoutes"));
app.use("/api/reports",            require("./routes/reportRoutes"));

// ✅ setIO first, then mount once
const tripController = require("./controllers/tripController");
tripController.setIO(io);
const { startPolling } = require("./controllers/dashboardController");
startPolling(io); // pass your socket.io instance
app.use("/api/trips", require("./routes/tripRoutes"));
// const geofenceAlertRoutes = require("./routes/geofenceAlertRoutes");
// app.use("/api/geofence-alerts", geofenceAlertRoutes);

app.get("/", (req, res) => {
  res.json({
    service: "OPTIFLEET API",
    status: "running",
    endpoints: {
      health: "/health",
      auth: "/api/auth",
      dashboard: "/api/dashboard",
      users: "/api/users",
      drivers: "/api/drivers",
      vehicles: "/api/vehicles",
      devices: "/api/devices",
      associations: "/api/associations",
      adminAssociations: "/api/admin-associations",
      reports: "/api/reports",
      trips: "/api/trips",
    },
  });
});

app.get("/health", (req, res) => res.json({ status: "ok the OPTIFLEET is Running" }));

const port = Number(process.env.PORT) || 5000;
db.ready
  .then(() => server.listen(port, () => console.log(`Server running at http://localhost:${port}`)))
  .catch(() => process.exitCode = 1);

// test-email.js
require('dotenv').config();
const nodemailer = require('nodemailer');

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT) || 587,
  secure: false,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

transporter.verify((error, success) => {
  if (error) {
    console.log('SMTP ERROR:', error);
  } else {
    console.log('SMTP CONNECTION OK:', success);
  }
});
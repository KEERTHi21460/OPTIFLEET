const pool = require("../config/db");

exports.userContext = async (req, res, next) => {
  const client_id = req.headers["x-client-id"];
  const role      = req.headers["x-role"];

  if (!client_id || !role) {
    return res.status(401).json({ message: "Missing x-client-id or x-role header" });
  }

  try {
    const parsedClientId = parseInt(client_id, 10);
    let org_id = null;

    if (!isNaN(parsedClientId)) {
      const userResult = await pool.query(
        "SELECT org_id FROM userdetail WHERE client_id = $1",
        [parsedClientId]
      );
      if (userResult.rows.length > 0) {
        org_id = userResult.rows[0].org_id;
      }
      if (org_id === null) {
        org_id = parsedClientId;
      }
    }

    req.currentUser = { client_id: parsedClientId, role, org_id };
    next();
  } catch (err) {
    console.error("userContext error:", err.message);
    res.status(500).json({ error: "Context identification failed" });
  }
};

exports.optionalUserContext = async (req, res, next) => {
  const client_id = req.headers["x-client-id"];
  const role      = req.headers["x-role"];

  if (client_id && role) {
    try {
      const parsedClientId = parseInt(client_id, 10);
      let org_id = null;

      if (!isNaN(parsedClientId)) {
        const userResult = await pool.query(
          "SELECT org_id FROM userdetail WHERE client_id = $1",
          [parsedClientId]
        );
        if (userResult.rows.length > 0) {
          org_id = userResult.rows[0].org_id;
        }
        if (org_id === null) {
          org_id = parsedClientId;
        }
      }

      req.currentUser = { client_id: parsedClientId, role, org_id };
    } catch (err) {
      console.error("optionalUserContext error:", err.message);
    }
  }

  next();
};
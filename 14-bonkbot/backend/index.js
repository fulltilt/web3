require("dotenv").config();
const express = require("express");
const { userModel } = require("./models");
const { Keypair, Transaction, Connection } = require("@solana/web3.js");
const jwt = require("jsonwebtoken");
const cors = require("cors");
const cookieParser = require("cookie-parser");

const ACCESS_SECRET = "access_secret_key";
const REFRESH_SECRET = "refresh_secret_key";

const app = express();
app.use(express.json());
app.use(cors({ origin: "http://localhost:5173", credentials: true }));
app.use(cookieParser());

export const SOLANA_RPC_URL = `https://long-indulgent-log.solana-devnet.quiknode.pro/${process.env.VITE_RPC_TOKEN}/`;
const connection = new Connection(SOLANA_RPC_URL);

// 👇 allow frontend to send cookies
app.use(
  cors({
    origin: "http://localhost:5173",
    credentials: true,
  })
);

// middleware
const authenticateToken = (req, res, next) => {
  const token = req.cookies.accessToken;

  if (!token) {
    return res.status(401).json({ message: "No token provided" });
  }

  try {
    const decoded = jwt.verify(token, ACCESS_SECRET);
    req.user = decoded; // 👈 attach user info to the request
    next(); // ✅ continue to route
  } catch (err) {
    console.error("JWT verification failed:", err);
    return res.status(403).json({ message: "Invalid or expired token" });
  }
};

const generateTokens = (user) => {
  const payload = {
    username: user.username,
    publicKey: user.publicKey,
    id: user._id, // or user._id.toString() if you want it as a string
  };

  const accessToken = jwt.sign(payload, ACCESS_SECRET, { expiresIn: "15m" });
  const refreshToken = jwt.sign(payload, REFRESH_SECRET, { expiresIn: "7d" });
  return { accessToken, refreshToken };
};

app.post("/api/signup", async (req, res) => {
  const { username, password } = req.body;

  // TODO: validate inputs using zod, check if user already exists, hash the password

  const keypair = new Keypair();
  await userModel.create({
    username,
    password,
    publicKey: keypair.publicKey.toString(),
    privateKey: JSON.stringify(Array.from(keypair.secretKey)), // ✅ Store as JSON array
  });

  res.json({ message: keypair.secretKey.toString() });
});

app.post("/api/signin", async (req, res) => {
  const { username, password } = req.body;

  const user = await userModel.findOne({
    username,
    password,
  });

  if (user) {
    const tokens = generateTokens(user);

    res.cookie("accessToken", tokens.accessToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: false, // set to true in production (with HTTPS)
    });
    res.cookie("refreshToken", tokens.refreshToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: false, // set to true in production (with HTTPS)
    });

    res.json({ message: "Logged in successfully" });
  } else {
    res.status(401).json({ message: "Invalid credentials" });
  }
});

// ---- REFRESH TOKEN ----
app.post("/api/refresh", (req, res) => {
  const refreshToken = req.cookies.refreshToken;
  if (!refreshToken)
    return res.status(401).json({ message: "No refresh token" });

  try {
    const decoded = jwt.verify(refreshToken, REFRESH_SECRET);
    const { accessToken } = generateTokens({ username: decoded.username });
    res.cookie("accessToken", accessToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: false,
    });
    return res.json({ message: "Token refreshed" });
  } catch {
    return res.status(403).json({ message: "Invalid refresh token" });
  }
});

app.get("/api/v1/user", authenticateToken, (req, res) => {
  res.json({ user: req.user });
});

app.post("/api/logout", (req, res) => {
  res.clearCookie("accessToken");
  res.clearCookie("refreshToken");
  res.json({ message: "Logged out" });
});

app.post("/api/v1/sign", authenticateToken, async (req, res) => {
  const serializedTxn = req.body.message;
  const user = await userModel.findById(req.user.id);

  if (!user) {
    return res.status(404).json({ message: "User not found" });
  }

  try {
    // Reconstruct the keypair from the stored private key
    const secretKeyArray = user.privateKey
      .split(",")
      .map((num) => parseInt(num, 10));
    const keypair = Keypair.fromSecretKey(Uint8Array.from(secretKeyArray));

    const tx = Transaction.from(Buffer.from(serializedTxn));
    tx.sign(keypair);

    const signature = await connection.sendRawTransaction(tx.serialize());

    res.json({ message: `Signature: ${signature}` });
  } catch (err) {
    console.log("Error:", err);
  }
});

app.get("/api/v1/txn", (req, res) => {
  res.json({ message: "txn" });
});

app.listen(3000, () => console.log("Listening on port 3000..."));

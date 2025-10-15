require("dotenv").config();
import express from "express";
import { burnTokens, mintTokens, sendNativeTokens } from "./mintTokens";

const app = express();
app.use(express.json());

const HELIUS_RESPONSE = {
  accountData: [
    {
      account: "3EZa9o8W2o3LHxiWDz4fxkNUEqEZnDhsx6RqmisJbirF",
      nativeBalanceChange: -1080000,
      tokenBalanceChanges: [],
    },
    {
      account: "FLkViZTTGAPovxeJgyJPFTuEuqcZqtjLLpaJjBGQVprn",
      nativeBalanceChange: 1000000,
      tokenBalanceChanges: [],
    },
    {
      account: "11111111111111111111111111111111",
      nativeBalanceChange: 0,
      tokenBalanceChanges: [],
    },
    {
      account: "ComputeBudget111111111111111111111111111111",
      nativeBalanceChange: 0,
      tokenBalanceChanges: [],
    },
  ],
  description:
    "3EZa9o8W2o3LHxiWDz4fxkNUEqEZnDhsx6RqmisJbirF transferred 0.001 SOL to FLkViZTTGAPovxeJgyJPFTuEuqcZqtjLLpaJjBGQVprn.",
  events: [],
  fee: 80000,
  feePayer: "3EZa9o8W2o3LHxiWDz4fxkNUEqEZnDhsx6RqmisJbirF",
  instructions: [
    {
      accounts: [],
      data: "3b1H8Rq1T3d1",
      innerInstructions: [],
      programId: "ComputeBudget111111111111111111111111111111",
    },
    {
      accounts: [],
      data: "LKoyXd",
      innerInstructions: [],
      programId: "ComputeBudget111111111111111111111111111111",
    },
    {
      accounts: [
        "3EZa9o8W2o3LHxiWDz4fxkNUEqEZnDhsx6RqmisJbirF",
        "FLkViZTTGAPovxeJgyJPFTuEuqcZqtjLLpaJjBGQVprn",
      ],
      data: "3Bxs4Bc3VYuGVB19",
      innerInstructions: [],
      programId: "11111111111111111111111111111111",
    },
  ],
  nativeTransfers: [
    {
      amount: 1000000,
      fromUserAccount: "3EZa9o8W2o3LHxiWDz4fxkNUEqEZnDhsx6RqmisJbirF",
      toUserAccount: "5ycAk5ZvXM3HffTqoe6DYhAkaxPFMnVF1KzbkRfXHh9i",
    },
  ],
  signature:
    "1v9Nt4t2YRn1bJCf63ncpFoKxu2aE73pxdK2r5xwo1kM13QkyNXvX3xiw6UHnWH9DjyNesn7cbFFCDyTPFGEJQv",
  slot: 414578084,
  source: "SYSTEM_PROGRAM",
  timestamp: 1760460244,
  tokenTransfers: [],
  transactionError: null,
  type: "TRANSFER",
};

// const VAULT = "FLkViZTTGAPovxeJgyJPFTuEuqcZqtjLLpaJjBGQVprn";
const VAULT = "5ycAk5ZvXM3HffTqoe6DYhAkaxPFMnVF1KzbkRfXHh9i";

app.post("/helius", async (req, res) => {
  const incomingTxn = HELIUS_RESPONSE.nativeTransfers.find(
    (x) => x.toUserAccount === VAULT
  );

  if (!incomingTxn) {
    res.json({ message: "processed" });
    return;
  }

  const fromAddress = incomingTxn.fromUserAccount;
  const toAddress = VAULT;
  const amount = incomingTxn.amount;
  const type = "received_native_sol";

  if (type === "received_native_sol") {
    await mintTokens(fromAddress, amount);
  } else {
    // What could go wrong here?
    await burnTokens(fromAddress, toAddress, amount);
    await sendNativeTokens(fromAddress, toAddress, amount);
  }

  res.send("Transaction successful");
});

app.listen(3000, () => {
  console.log("Server is running on port 3000");
});

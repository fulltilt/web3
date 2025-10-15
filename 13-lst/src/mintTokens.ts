import { getOrCreateAssociatedTokenAccount, mintTo } from "@solana/spl-token";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import { PRIVATE_KEY, TOKEN_MINT_ADDRESS } from "./address";
import bs58 from "bs58";

export const SOLANA_RPC_URL = `https://long-indulgent-log.solana-devnet.quiknode.pro/${process.env.VITE_RPC_TOKEN}`;
const connection = new Connection(SOLANA_RPC_URL);

const base58ToKeypair = (base58PrivateKey: string): Keypair => {
  try {
    const privateKeyBuffer = bs58.decode(base58PrivateKey);
    return Keypair.fromSecretKey(privateKeyBuffer);
  } catch (err) {
    throw new Error("Invalid bs58 private key");
  }
};

const payer = base58ToKeypair(PRIVATE_KEY!);

export const mintTokens = async (fromAddress: string, amount: number) => {
  const recipientTokenAccount = await getOrCreateAssociatedTokenAccount(
    connection,
    payer,
    TOKEN_MINT_ADDRESS,
    new PublicKey(fromAddress)
  );

  await mintTo(
    connection,
    payer,
    TOKEN_MINT_ADDRESS,
    recipientTokenAccount.address,
    payer.publicKey,
    amount
  );

  console.log(
    `Minted ${amount} tokens to ${new PublicKey(fromAddress).toString()}`
  );
};

export const burnTokens = async (
  fromAddress: string,
  toAddress: string,
  amount: number
) => {
  console.log("Burning tokens");
};

export const sendNativeTokens = async (
  fromAddress: string,
  toAddress: string,
  amount: number
) => {
  console.log("Sending native tokens");
};

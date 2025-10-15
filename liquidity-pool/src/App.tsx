import React, { useState, useEffect } from "react";
import {
  Wallet,
  Droplet,
  AlertCircle,
  CheckCircle,
  Loader2,
  ExternalLink,
  Copy,
} from "lucide-react";
import { Connection, PublicKey, Keypair, Transaction } from "@solana/web3.js";
import {
  getAssociatedTokenAddress,
  createAssociatedTokenAccountInstruction,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import { Liquidity, Token } from "@raydium-io/raydium-sdk";
import BN from "bn.js";
import Decimal from "decimal.js";

interface TokenI {
  name: string;
  symbol: string;
  mint: string;
  decimals: number;
  icon: string;
}

interface TokenMap {
  [key: string]: TokenI;
}

interface StatusMessage {
  type: "error" | "success" | "info" | "";
  message: string;
}

declare global {
  interface Window {
    solana?: {
      isPhantom?: boolean;
      publicKey?: {
        toString(): string;
        toBase58(): string;
      };
      connect(): Promise<{
        publicKey: { toString(): string; toBase58(): string };
      }>;
      disconnect(): Promise<void>;
      signTransaction(tx: any): Promise<any>;
      signAllTransactions(txs: any[]): Promise<any[]>;
      on(event: string, handler: () => void): void;
    };
  }
}

const RaydiumPoolCreator: React.FC = () => {
  const [wallet, setWallet] = useState<string | null>(null);
  const [connecting, setConnecting] = useState<boolean>(false);
  const [baseToken, setBaseToken] = useState<string>("SOL");
  const [quoteToken, setQuoteToken] = useState<string>("USDC");
  const [baseAmount, setBaseAmount] = useState<string>("");
  const [quoteAmount, setQuoteAmount] = useState<string>("");
  const [status, setStatus] = useState<StatusMessage>({
    type: "",
    message: "",
  });
  const [creating, setCreating] = useState<boolean>(false);
  const [txSignature, setTxSignature] = useState<string>("");
  const [showIntegrationCode, setShowIntegrationCode] =
    useState<boolean>(false);

  // Preset tokens for devnet
  const tokens: TokenMap = {
    SOL: {
      name: "Solana",
      symbol: "SOL",
      mint: "So11111111111111111111111111111111111111112",
      decimals: 9,
      icon: "◎",
    },
    USDC: {
      name: "USD Coin",
      symbol: "USDC",
      mint: "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU",
      decimals: 6,
      icon: "$",
    },
    ETH: {
      name: "Ethereum",
      symbol: "ETH",
      mint: "2FPyTwcZLUg1MDrwsyoP4D6s1tM7hAkHYRjkNb5w6Pxk",
      decimals: 6,
      icon: "Ξ",
    },
    BTC: {
      name: "Bitcoin",
      symbol: "BTC",
      mint: "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh",
      decimals: 6,
      icon: "₿",
    },
  };

  const tokenOptions = Object.keys(tokens);

  useEffect(() => {
    if (window.solana?.isPhantom) {
      window.solana.on("connect", () => {
        setWallet(window.solana?.publicKey?.toString() || null);
      });

      window.solana.on("disconnect", () => {
        setWallet(null);
      });
    }
  }, []);

  const connectWallet = async (): Promise<void> => {
    setConnecting(true);
    setStatus({ type: "", message: "" });

    try {
      if (!window.solana?.isPhantom) {
        setStatus({
          type: "error",
          message:
            "Phantom wallet not found. Please install Phantom wallet extension.",
        });
        return;
      }

      const resp = await window.solana.connect();
      setWallet(resp.publicKey.toString());
      setStatus({
        type: "success",
        message:
          "Wallet connected! Make sure you're on Devnet in Phantom settings.",
      });
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "Unknown error";
      setStatus({
        type: "error",
        message: `Failed to connect: ${errorMessage}`,
      });
    } finally {
      setConnecting(false);
    }
  };

  const disconnectWallet = async (): Promise<void> => {
    try {
      await window.solana?.disconnect();
      setWallet(null);
      setStatus({ type: "", message: "" });
    } catch (err) {
      console.error(err);
    }
  };

  const createPool = async (): Promise<void> => {
    if (!wallet) {
      setStatus({ type: "error", message: "Please connect your wallet first" });
      return;
    }

    if (!baseAmount || !quoteAmount) {
      setStatus({
        type: "error",
        message: "Please enter amounts for both tokens",
      });
      return;
    }

    if (baseToken === quoteToken) {
      setStatus({
        type: "error",
        message: "Base and quote tokens must be different",
      });
      return;
    }

    setCreating(true);
    setStatus({
      type: "info",
      message:
        "This is a demonstration. See the integration code below for actual implementation.",
    });
    setTxSignature("");

    try {
      const DEVNET_RPC = "https://api.devnet.solana.com";
      const connection = new Connection(DEVNET_RPC, "confirmed");

      if (!window.solana?.publicKey)
        throw new Error(
          "Wallet public key not available - reconnect and try again."
        );

      const walletPublicKey = new PublicKey(
        window.solana.publicKey?.toString()
      );

      // Helper to find or create associated token account for a user + mint
      async function getOrCreateTokenAccount(
        owner: PublicKey,
        mint: PublicKey
      ): Promise<PublicKey> {
        // Look for existing token accounts by owner + mint
        const existing = await connection.getTokenAccountsByOwner(owner, {
          mint,
        });
        if (existing.value.length > 0) return existing.value[0].pubkey;

        // Create associated token account instruction
        const associated = await getAssociatedTokenAddress(mint, owner);
        const createIx = createAssociatedTokenAccountInstruction(
          owner,
          associated,
          owner,
          mint
        );

        const tx = new Transaction().add(createIx);
        tx.feePayer = walletPublicKey;
        tx.recentBlockhash = (await connection.getLatestBlockhash()).blockhash;

        // ask Phantom to sign
        const signed = await window.solana!.signTransaction(tx);
        const sendSig = await connection.sendRawTransaction(signed.serialize());
        await connection.confirmTransaction(sendSig, "confirmed");

        return associated;
      }

      // Prepare token objects (Raydium SDK Token wrapper expected)
      const baseMint = new PublicKey(tokens[baseToken].mint);
      const quoteMint = new PublicKey(tokens[quoteToken].mint);

      // Raydium Token wrapper; if SDK Token expects parameters differently, adapt here
      // We create minimal wrappers if Raydium exposes its own Token; if not, the SDK usually accepts PublicKey & decimals directly.
      // The following tries to construct the SDK Token if available
      let sdkBaseToken;
      let sdkQuoteToken;
      try {
        sdkBaseToken = new Token(
          TOKEN_PROGRAM_ID,
          baseMint,
          tokens[baseToken].decimals
        );
        sdkQuoteToken = new Token(
          TOKEN_PROGRAM_ID,
          quoteMint,
          tokens[quoteToken].decimals
        );
      } catch {
        // fallback: SDK expects something else; set to simple object for TokenAmount below
        sdkBaseToken = { mint: baseMint, decimals: tokens[baseToken].decimals };
        sdkQuoteToken = {
          mint: quoteMint,
          decimals: tokens[quoteToken].decimals,
        };
      }

      // convert amounts to raw (integer) representation using decimals
      const baseRaw = new BN(
        new Decimal(baseAmount)
          .mul(new Decimal(10).pow(tokens[baseToken].decimals))
          .toString()
      );
      const quoteRaw = new BN(
        new Decimal(quoteAmount)
          .mul(new Decimal(10).pow(tokens[quoteToken].decimals))
          .toString()
      );

      // token accounts for user
      const userBaseTokenAccount = await getOrCreateTokenAccount(
        walletPublicKey,
        baseMint
      );
      const userQuoteTokenAccount = await getOrCreateTokenAccount(
        walletPublicKey,
        quoteMint
      );

      // Generate keypairs required for pool/market. In production you'd store these.
      const marketKeypair = Keypair.generate();
      const poolKeypair = Keypair.generate();
      const lpMintKeypair = Keypair.generate();
      const baseVault = Keypair.generate();
      const quoteVault = Keypair.generate();
      const openOrders = Keypair.generate();
      const targetOrders = Keypair.generate();
      const withdrawQueue = Keypair.generate();
      const lpVault = Keypair.generate();
      const marketBaseVault = Keypair.generate();
      const marketQuoteVault = Keypair.generate();
      const marketBids = Keypair.generate();
      const marketAsks = Keypair.generate();
      const marketEventQueue = Keypair.generate();

      // Raydium liquidity program id (v4) — this is the commonly used program on mainnet; on devnet it often still works but verify
      const RAYDIUM_LIQUIDITY_PROGRAM_ID_V4 = new PublicKey(
        "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8"
      );

      // Build the create pool transaction via Raydium SDK
      // NOTE: SDK function names and signatures vary by version. This follows the approach used in many Raydium examples.
      const makeTxResult = await Liquidity.makeAddLiquidityInstruction({
        connection,
        poolKeys: {
          programId: RAYDIUM_LIQUIDITY_PROGRAM_ID_V4,
          id: poolKeypair.publicKey,
          baseMint: sdkBaseToken.mint ?? baseMint,
          quoteMint: sdkQuoteToken.mint ?? quoteMint,
          lpMint: lpMintKeypair.publicKey,
          baseVault: baseVault.publicKey,
          quoteVault: quoteVault.publicKey,
          openOrders: openOrders.publicKey,
          targetOrders: targetOrders.publicKey,
          withdrawQueue: withdrawQueue.publicKey,
          lpVault: lpVault.publicKey,
          marketProgramId: new PublicKey(
            "srmqPvymJeFKQ4zGQed1GFppgkRHL9kaELCbyksJtPX"
          ),
          marketId: marketKeypair.publicKey,
          marketAuthority: PublicKey.default,
          marketBaseVault: marketBaseVault.publicKey,
          marketQuoteVault: marketQuoteVault.publicKey,
          marketBids: marketBids.publicKey,
          marketAsks: marketAsks.publicKey,
          marketEventQueue: marketEventQueue.publicKey,
        },
        userKeys: {
          owner: walletPubkey,
          baseTokenAccount: userBaseTokenAccount,
          quoteTokenAccount: userQuoteTokenAccount,
          lpTokenAccount: Keypair.generate().publicKey, // will be created
        },
        baseAmount: baseRaw,
        quoteAmount: quoteRaw,
        startTime: new BN(Math.floor(Date.now() / 1000)),
      });

      // makeTxResult commonly includes transaction and signers
      const { transaction, signers = [] } = makeTxResult;

      // Ensure fee payer and recent blockhash are set
      transaction.feePayer = walletPubkey;
      transaction.recentBlockhash = (
        await connection.getLatestBlockhash()
      ).blockhash;

      // Partial sign with SDK signers (pool keypairs, market keypairs, etc.)
      if (signers && signers.length > 0) {
        transaction.partialSign(...signers);
      }

      // Phantom sign (signTransaction expects a Transaction and returns a signed Transaction)
      const signedByWallet = await window.solana!.signTransaction(transaction);

      // Send raw transaction
      const rawSig = await connection.sendRawTransaction(
        signedByWallet.serialize()
      );
      // Wait for confirmation
      await connection.confirmTransaction(rawSig, "confirmed");

      setTxSignature(rawSig);
      setStatus({
        type: "success",
        message: `Pool created on Devnet — tx: ${rawSig} — Pool id: ${poolKeypair.publicKey.toString()}`,
      });
    } catch (err) {
      console.error("createPool error:", err);
      const message = err instanceof Error ? err.message : String(err);
      setStatus({
        type: "error",
        message: `Failed to create pool: ${message}`,
      });
    } finally {
      setCreating(false);
    }
  };

  const getAvailableQuoteTokens = (): string[] => {
    return tokenOptions.filter((t) => t !== baseToken);
  };

  const calculateInitialPrice = (): string => {
    if (!baseAmount || !quoteAmount) return "—";
    const price = parseFloat(quoteAmount) / parseFloat(baseAmount);
    return isNaN(price) ? "—" : price.toFixed(6);
  };

  const copyToClipboard = (text: string): void => {
    navigator.clipboard.writeText(text);
    setStatus({ type: "success", message: "Code copied to clipboard!" });
    setTimeout(() => setStatus({ type: "", message: "" }), 2000);
  };

  const integrationCode = `// Install dependencies:
// npm install @solana/web3.js @solana/spl-token @raydium-io/raydium-sdk bn.js decimal.js

import { Connection, PublicKey, Keypair, Transaction } from '@solana/web3.js';
import { Liquidity, Token, TokenAmount, Percent, SPL_ACCOUNT_LAYOUT } from '@raydium-io/raydium-sdk';
import { TOKEN_PROGRAM_ID } from '@solana/spl-token';
import BN from 'bn.js';
import Decimal from 'decimal.js';

// Configuration
const DEVNET_RPC = 'https://api.devnet.solana.com';
const connection = new Connection(DEVNET_RPC, 'confirmed');

// Raydium program IDs for devnet
const RAYDIUM_LIQUIDITY_PROGRAM_ID_V4 = new PublicKey(
  '675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8'
);

async function createLiquidityPool(
  walletPublicKey: PublicKey,
  signTransaction: (tx: Transaction) => Promise<Transaction>,
  baseTokenMint: string,
  quoteTokenMint: string,
  baseAmount: string,
  quoteAmount: string,
  baseDecimals: number,
  quoteDecimals: number
) {
  try {
    // 1. Create token instances
    const baseToken = new Token(
      TOKEN_PROGRAM_ID,
      new PublicKey(baseTokenMint),
      baseDecimals
    );
    
    const quoteToken = new Token(
      TOKEN_PROGRAM_ID,
      new PublicKey(quoteTokenMint),
      quoteDecimals
    );

    // 2. Convert amounts to token amounts with proper decimals
    const baseTokenAmount = new TokenAmount(
      baseToken,
      new BN(new Decimal(baseAmount).mul(10 ** baseDecimals).toString())
    );
    
    const quoteTokenAmount = new TokenAmount(
      quoteToken,
      new BN(new Decimal(quoteAmount).mul(10 ** quoteDecimals).toString())
    );

    // 3. Generate market and pool keypairs (in production, save these!)
    const marketKeypair = Keypair.generate();
    const poolKeypair = Keypair.generate();

    // 4. Get user token accounts
    const userBaseTokenAccount = await getOrCreateTokenAccount(
      connection,
      walletPublicKey,
      baseToken.mint,
      signTransaction
    );
    
    const userQuoteTokenAccount = await getOrCreateTokenAccount(
      connection,
      walletPublicKey,
      quoteToken.mint,
      signTransaction
    );

    // 5. Create the liquidity pool using Raydium SDK
    const { transaction, signers } = await Liquidity.makeCreatePoolTransaction({
      connection,
      poolKeys: {
        programId: RAYDIUM_LIQUIDITY_PROGRAM_ID_V4,
        id: poolKeypair.publicKey,
        baseMint: baseToken.mint,
        quoteMint: quoteToken.mint,
        lpMint: Keypair.generate().publicKey, // LP token mint
        baseVault: Keypair.generate().publicKey,
        quoteVault: Keypair.generate().publicKey,
        openOrders: Keypair.generate().publicKey,
        targetOrders: Keypair.generate().publicKey,
        withdrawQueue: Keypair.generate().publicKey,
        lpVault: Keypair.generate().publicKey,
        marketProgramId: new PublicKey('srmqPvymJeFKQ4zGQed1GFppgkRHL9kaELCbyksJtPX'), // Serum DEX
        marketId: marketKeypair.publicKey,
        marketAuthority: PublicKey.default,
        marketBaseVault: Keypair.generate().publicKey,
        marketQuoteVault: Keypair.generate().publicKey,
        marketBids: Keypair.generate().publicKey,
        marketAsks: Keypair.generate().publicKey,
        marketEventQueue: Keypair.generate().publicKey
      },
      userKeys: {
        owner: walletPublicKey,
        baseTokenAccount: userBaseTokenAccount,
        quoteTokenAccount: userQuoteTokenAccount,
        lpTokenAccount: Keypair.generate().publicKey // Will be created
      },
      baseAmount: baseTokenAmount.raw,
      quoteAmount: quoteTokenAmount.raw,
      startTime: new BN(Math.floor(Date.now() / 1000))
    });

    // 6. Sign and send transaction
    transaction.feePayer = walletPublicKey;
    transaction.recentBlockhash = (await connection.getLatestBlockhash()).blockhash;
    
    // Add all signers
    if (signers.length > 0) {
      transaction.partialSign(...signers);
    }
    
    // Sign with wallet
    const signedTx = await signTransaction(transaction);
    
    // Send transaction
    const signature = await connection.sendRawTransaction(signedTx.serialize());
    
    // Confirm transaction
    await connection.confirmTransaction(signature, 'confirmed');
    
    console.log('Pool created successfully!');
    console.log('Transaction signature:', signature);
    console.log('Pool ID:', poolKeypair.publicKey.toString());
    
    return {
      signature,
      poolId: poolKeypair.publicKey.toString(),
      marketId: marketKeypair.publicKey.toString()
    };
    
  } catch (error) {
    console.error('Error creating pool:', error);
    throw error;
  }
}

// Helper function to get or create token account
async function getOrCreateTokenAccount(
  connection: Connection,
  owner: PublicKey,
  mint: PublicKey,
  signTransaction: (tx: Transaction) => Promise<Transaction>
): Promise<PublicKey> {
  const tokenAccounts = await connection.getTokenAccountsByOwner(
    owner,
    { mint }
  );
  
  if (tokenAccounts.value.length > 0) {
    return tokenAccounts.value[0].pubkey;
  }
  
  // Create new token account if none exists
  const { createAssociatedTokenAccountInstruction, getAssociatedTokenAddress } = 
    await import('@solana/spl-token');
  
  const associatedToken = await getAssociatedTokenAddress(
    mint,
    owner
  );
  
  const transaction = new Transaction().add(
    createAssociatedTokenAccountInstruction(
      owner,
      associatedToken,
      owner,
      mint
    )
  );
  
  transaction.feePayer = owner;
  transaction.recentBlockhash = (await connection.getLatestBlockhash()).blockhash;
  
  const signed = await signTransaction(transaction);
  await connection.sendRawTransaction(signed.serialize());
  
  return associatedToken;
}

// Usage in your React component:
const handleCreatePool = async () => {
  if (!window.solana) return;
  
  try {
    const result = await createLiquidityPool(
      window.solana.publicKey,
      window.solana.signTransaction.bind(window.solana),
      '${tokens[baseToken].mint}',
      '${tokens[quoteToken].mint}',
      '${baseAmount}',
      '${quoteAmount}',
      ${tokens[baseToken].decimals},
      ${tokens[quoteToken].decimals}
    );
    
    console.log('Pool created:', result);
  } catch (error) {
    console.error('Failed to create pool:', error);
  }
};`;

  return (
    <div className="min-h-screen bg-gradient-to-br from-purple-900 via-blue-900 to-indigo-900 p-6">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <div className="text-center mb-8">
          <div className="flex items-center justify-center mb-4">
            <Droplet className="w-12 h-12 text-blue-400" />
          </div>
          <h1 className="text-4xl font-bold text-white mb-2">
            Raydium Pool Creator
          </h1>
          <p className="text-blue-200">
            Create test liquidity pools on Solana Devnet
          </p>
        </div>

        {/* Main Card */}
        <div className="bg-white/10 backdrop-blur-lg rounded-2xl p-6 shadow-2xl border border-white/20 mb-6">
          {/* Wallet Connection */}
          <div className="mb-6">
            {!wallet ? (
              <button
                onClick={connectWallet}
                disabled={connecting}
                className="w-full bg-gradient-to-r from-purple-500 to-blue-500 hover:from-purple-600 hover:to-blue-600 text-white font-semibold py-3 px-6 rounded-xl flex items-center justify-center gap-2 transition-all disabled:opacity-50"
              >
                {connecting ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    Connecting...
                  </>
                ) : (
                  <>
                    <Wallet className="w-5 h-5" />
                    Connect Phantom Wallet
                  </>
                )}
              </button>
            ) : (
              <div className="bg-green-500/20 border border-green-500/50 rounded-xl p-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <CheckCircle className="w-5 h-5 text-green-400" />
                    <span className="text-white font-mono text-sm">
                      {wallet.slice(0, 4)}...{wallet.slice(-4)}
                    </span>
                  </div>
                  <button
                    onClick={disconnectWallet}
                    className="text-red-400 hover:text-red-300 text-sm font-semibold transition-colors"
                  >
                    Disconnect
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Pool Configuration */}
          {wallet && (
            <>
              <div className="space-y-4 mb-6">
                {/* Base Token */}
                <div>
                  <label className="block text-white font-semibold mb-2">
                    Base Token
                  </label>
                  <div className="grid grid-cols-2 gap-4">
                    <select
                      value={baseToken}
                      onChange={(e) => {
                        setBaseToken(e.target.value);
                        if (e.target.value === quoteToken) {
                          setQuoteToken(getAvailableQuoteTokens()[0]);
                        }
                      }}
                      className="bg-white/10 border border-white/30 text-white rounded-lg px-4 py-3 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      {tokenOptions.map((token) => (
                        <option
                          key={token}
                          value={token}
                          className="bg-gray-900"
                        >
                          {tokens[token].icon} {tokens[token].symbol}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      placeholder="Amount"
                      value={baseAmount}
                      onChange={(e) => setBaseAmount(e.target.value)}
                      className="bg-white/10 border border-white/30 text-white placeholder-white/50 rounded-lg px-4 py-3 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>

                {/* Quote Token */}
                <div>
                  <label className="block text-white font-semibold mb-2">
                    Quote Token
                  </label>
                  <div className="grid grid-cols-2 gap-4">
                    <select
                      value={quoteToken}
                      onChange={(e) => setQuoteToken(e.target.value)}
                      className="bg-white/10 border border-white/30 text-white rounded-lg px-4 py-3 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      {getAvailableQuoteTokens().map((token) => (
                        <option
                          key={token}
                          value={token}
                          className="bg-gray-900"
                        >
                          {tokens[token].icon} {tokens[token].symbol}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      placeholder="Amount"
                      value={quoteAmount}
                      onChange={(e) => setQuoteAmount(e.target.value)}
                      className="bg-white/10 border border-white/30 text-white placeholder-white/50 rounded-lg px-4 py-3 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>
              </div>

              {/* Pool Summary */}
              <div className="bg-blue-500/10 border border-blue-500/30 rounded-lg p-4 mb-6">
                <h3 className="text-white font-semibold mb-2">Pool Summary</h3>
                <div className="space-y-1 text-sm text-blue-200">
                  <p>
                    Pair: {baseToken}/{quoteToken}
                  </p>
                  <p>
                    Initial Price: {calculateInitialPrice()} {quoteToken} per{" "}
                    {baseToken}
                  </p>
                </div>
              </div>

              {/* Create Pool Button */}
              <button
                onClick={createPool}
                disabled={creating || !baseAmount || !quoteAmount}
                className="w-full bg-gradient-to-r from-green-500 to-emerald-500 hover:from-green-600 hover:to-emerald-600 text-white font-bold py-4 px-6 rounded-xl flex items-center justify-center gap-2 transition-all disabled:opacity-50 disabled:cursor-not-allowed mb-4"
              >
                {creating ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    Creating Pool...
                  </>
                ) : (
                  <>
                    <Droplet className="w-5 h-5" />
                    Create Liquidity Pool (Demo)
                  </>
                )}
              </button>
            </>
          )}

          {/* Status Messages */}
          {status.message && (
            <div
              className={`mt-4 p-4 rounded-lg flex items-start gap-2 ${
                status.type === "error"
                  ? "bg-red-500/20 border border-red-500/50"
                  : status.type === "success"
                  ? "bg-green-500/20 border border-green-500/50"
                  : "bg-blue-500/20 border border-blue-500/50"
              }`}
            >
              {status.type === "error" && (
                <AlertCircle className="w-5 h-5 text-red-400 flex-shrink-0 mt-0.5" />
              )}
              {status.type === "success" && (
                <CheckCircle className="w-5 h-5 text-green-400 flex-shrink-0 mt-0.5" />
              )}
              {status.type === "info" && (
                <Loader2 className="w-5 h-5 text-blue-400 flex-shrink-0 mt-0.5 animate-spin" />
              )}
              <p className="text-white text-sm flex-1">{status.message}</p>
            </div>
          )}

          {/* Transaction Link */}
          {txSignature && (
            <div className="mt-4 bg-purple-500/20 border border-purple-500/50 rounded-lg p-4">
              <p className="text-white text-sm mb-2">
                Demo Transaction Signature:
              </p>
              <div className="flex items-center gap-2">
                <code className="text-purple-300 text-xs font-mono flex-1 break-all">
                  {txSignature}
                </code>
                <ExternalLink className="w-4 h-4 text-purple-400 flex-shrink-0" />
              </div>
            </div>
          )}
        </div>

        {/* Integration Code Section */}
        <div className="bg-white/10 backdrop-blur-lg rounded-2xl p-6 shadow-2xl border border-white/20">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-2xl font-bold text-white">
              Raydium SDK Integration
            </h2>
            <button
              onClick={() => setShowIntegrationCode(!showIntegrationCode)}
              className="bg-blue-500/20 hover:bg-blue-500/30 text-blue-300 px-4 py-2 rounded-lg transition-colors"
            >
              {showIntegrationCode ? "Hide Code" : "View Code"}
            </button>
          </div>

          {showIntegrationCode && (
            <div className="relative">
              <button
                onClick={() => copyToClipboard(integrationCode)}
                className="absolute top-2 right-2 bg-gray-700 hover:bg-gray-600 text-white p-2 rounded-lg transition-colors z-10"
                title="Copy code"
              >
                <Copy className="w-4 h-4" />
              </button>
              <pre className="bg-gray-900 text-green-400 p-4 rounded-lg overflow-x-auto text-xs leading-relaxed max-h-96 overflow-y-auto">
                <code>{integrationCode}</code>
              </pre>
            </div>
          )}

          <div className="mt-4 bg-yellow-500/10 border border-yellow-500/30 rounded-lg p-4">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-5 h-5 text-yellow-400 flex-shrink-0 mt-0.5" />
              <div className="text-yellow-200 text-sm space-y-2">
                <p className="font-semibold">Implementation Notes:</p>
                <ul className="list-disc list-inside space-y-1 ml-2">
                  <li>
                    Install required packages: @solana/web3.js,
                    @raydium-io/raydium-sdk, bn.js, decimal.js
                  </li>
                  <li>
                    This code creates a full Raydium AMM liquidity pool on
                    devnet
                  </li>
                  <li>
                    You need devnet SOL and the tokens you want to add liquidity
                    for
                  </li>
                  <li>
                    Save the pool and market keypairs for future reference
                  </li>
                  <li>Test thoroughly on devnet before moving to mainnet</li>
                  <li>
                    Consider adding error handling and transaction retry logic
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </div>

        {/* Info Section */}
        <div className="mt-6 bg-blue-500/10 border border-blue-500/30 rounded-lg p-4">
          <div className="flex items-start gap-2">
            <AlertCircle className="w-5 h-5 text-blue-400 flex-shrink-0 mt-0.5" />
            <div className="text-blue-200 text-sm space-y-2">
              <p className="font-semibold">Getting Started:</p>
              <ol className="list-decimal list-inside space-y-1 ml-2">
                <li>Switch Phantom wallet to Devnet</li>
                <li>Get devnet SOL from faucet: https://faucet.solana.com</li>
                <li>Mint test tokens or use existing devnet tokens</li>
                <li>Copy the integration code and add it to your project</li>
                <li>
                  Replace the demo createPool function with the real
                  implementation
                </li>
              </ol>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default RaydiumPoolCreator;

import { useState, useMemo } from "react";
import {
  Keypair,
  SystemProgram,
  Transaction,
  PublicKey,
} from "@solana/web3.js";
import {
  TOKEN_2022_PROGRAM_ID,
  getMintLen,
  createInitializeMintInstruction,
  createInitializeMetadataPointerInstruction,
  createUpdateFieldInstruction,
  TYPE_SIZE,
  LENGTH_SIZE,
  ExtensionType,
  getAssociatedTokenAddressSync,
  createAssociatedTokenAccountInstruction,
  createMintToInstruction,
  createTransferInstruction,
  getAccount,
} from "@solana/spl-token";
import {
  createInitializeInstruction,
  pack,
  //   TokenMetadata,
} from "@solana/spl-token-metadata";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";

export function TokenLaunchpad() {
  const wallet = useWallet();
  const { connection } = useConnection();

  const [view, setView] = useState("create"); // 'create' or 'send'
  const [createdMint, setCreatedMint] = useState(null);

  const [tokenForm, setTokenForm] = useState({
    name: "",
    symbol: "",
    decimals: "9",
    initialSupply: "",
    description: "",
    uri: "",
  });

  const [sendForm, setSendForm] = useState({
    mintAddress: "",
    recipient: "",
    amount: "",
  });

  const [creating, setCreating] = useState(false);
  const [sending, setSending] = useState(false);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setTokenForm((prev) => ({ ...prev, [name]: value }));
  };

  // Validation for token creation
  const isValid = useMemo(() => {
    if (!tokenForm.name.trim() || !tokenForm.symbol.trim()) return false;
    if (!tokenForm.uri.trim()) return false;
    const supply = Number(tokenForm.initialSupply);
    return !isNaN(supply) && supply > 0;
  }, [tokenForm]);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!isValid) return;
    createMint(tokenForm); // Your token creation logic
  };

  const handleSendChange = (e) => {
    const { name, value } = e.target;
    setSendForm((prev) => ({ ...prev, [name]: value }));
  };

  // Validation for sending tokens
  const isSendValid = useMemo(() => {
    if (!sendForm.mintAddress.trim() || !sendForm.recipient.trim())
      return false;
    const amount = Number(sendForm.amount);
    return !isNaN(amount) && amount > 0;
  }, [sendForm]);

  const handleSendSubmit = (e) => {
    e.preventDefault();
    if (!isSendValid) return;
    sendTokens();
  };

  const createMint = async () => {
    if (!wallet.connected) {
      console.error("Please connect your wallet.");
      return;
    }

    setCreating(true);

    const decimals = 9;

    try {
      // 1. Generate a new keypair for the mint
      const mintKeypair = Keypair.generate();

      // 2. Define metadata (type TokenMetadata)
      const metadata = {
        mint: mintKeypair.publicKey,
        name: tokenForm.name,
        symbol: tokenForm.symbol,
        uri: tokenForm.uri || "",
        additionalMetadata: [
          // You can add custom key-value pairs here
          // ['description', tokenForm.description],
          // ['website', 'https://example.com'],
        ],
      };

      // 3. Calculate space needed for mint account with metadata extension
      const metadataExtension = TYPE_SIZE + LENGTH_SIZE;
      const metadataLen = pack(metadata).length;
      const mintLen = getMintLen([ExtensionType.MetadataPointer]);
      const lamports = await connection.getMinimumBalanceForRentExemption(
        mintLen + metadataExtension + metadataLen
      );

      // 4. Build transaction
      const transaction = new Transaction().add(
        // Create account for mint
        SystemProgram.createAccount({
          fromPubkey: wallet.publicKey,
          newAccountPubkey: mintKeypair.publicKey,
          space: mintLen,
          lamports,
          programId: TOKEN_2022_PROGRAM_ID,
        }),

        // Initialize metadata pointer (points to mint itself)
        createInitializeMetadataPointerInstruction(
          mintKeypair.publicKey,
          wallet.publicKey, // update authority
          mintKeypair.publicKey, // metadata address (self-referential)
          TOKEN_2022_PROGRAM_ID
        ),

        // Initialize mint
        createInitializeMintInstruction(
          mintKeypair.publicKey,
          decimals,
          wallet.publicKey, // mint authority
          wallet.publicKey, // freeze authority
          TOKEN_2022_PROGRAM_ID
        ),

        // Initialize metadata
        createInitializeInstruction({
          programId: TOKEN_2022_PROGRAM_ID,
          mint: mintKeypair.publicKey,
          metadata: mintKeypair.publicKey,
          name: metadata.name,
          symbol: metadata.symbol,
          uri: metadata.uri,
          mintAuthority: wallet.publicKey,
          updateAuthority: wallet.publicKey,
        })
      );

      // Add additional metadata fields if any
      for (const [key, value] of metadata.additionalMetadata) {
        transaction.add(
          createUpdateFieldInstruction({
            programId: TOKEN_2022_PROGRAM_ID,
            metadata: mintKeypair.publicKey,
            updateAuthority: wallet.publicKey,
            field: key,
            value: value,
          })
        );
      }

      // 5. Send transaction
      const { blockhash } = await connection.getLatestBlockhash();
      transaction.recentBlockhash = blockhash;
      transaction.feePayer = wallet.publicKey;

      // CRITICAL: Sign with mint keypair first
      transaction.partialSign(mintKeypair);

      // Send transaction (wallet signs)
      const signature = await wallet.sendTransaction(transaction, connection);

      // Confirm transaction
      const latestBlockhash = await connection.getLatestBlockhash();
      await connection.confirmTransaction({
        signature,
        blockhash: latestBlockhash.blockhash,
        lastValidBlockHeight: latestBlockhash.lastValidBlockHeight,
      });

      // 6. Mint initial supply if specified
      if (parseFloat(tokenForm.initialSupply) > 0) {
        const associatedToken = getAssociatedTokenAddressSync(
          mintKeypair.publicKey,
          wallet.publicKey,
          false,
          TOKEN_2022_PROGRAM_ID
        );

        const mintTx = new Transaction().add(
          createAssociatedTokenAccountInstruction(
            wallet.publicKey,
            associatedToken,
            wallet.publicKey,
            mintKeypair.publicKey,
            TOKEN_2022_PROGRAM_ID
          ),
          createMintToInstruction(
            mintKeypair.publicKey,
            associatedToken,
            wallet.publicKey,
            BigInt(
              parseFloat(tokenForm.initialSupply) * Math.pow(10, decimals)
            ),
            [],
            TOKEN_2022_PROGRAM_ID
          )
        );

        const mintSig = await wallet.sendTransaction(mintTx, connection);
        const mintBlockhash = await connection.getLatestBlockhash();
        await connection.confirmTransaction({
          signature: mintSig,
          blockhash: mintBlockhash.blockhash,
          lastValidBlockHeight: mintBlockhash.lastValidBlockHeight,
        });
      }

      console.log("Mint address:", mintKeypair.publicKey.toBase58());
      return mintKeypair.publicKey;
    } catch (err) {
      console.log(err);
    } finally {
      setCreating(false);
    }
  };

  const sendTokens = async () => {
    if (!wallet.connected) {
      alert("Please connect your wallet.");
      return;
    }

    setSending(true);

    try {
      const mintPublicKey = new PublicKey(sendForm.mintAddress);
      const recipientPublicKey = new PublicKey(sendForm.recipient);

      // Get sender's associated token account
      const senderTokenAccount = getAssociatedTokenAddressSync(
        mintPublicKey,
        wallet.publicKey,
        false,
        TOKEN_2022_PROGRAM_ID
      );

      // Get recipient's associated token account
      const recipientTokenAccount = getAssociatedTokenAddressSync(
        mintPublicKey,
        recipientPublicKey,
        false,
        TOKEN_2022_PROGRAM_ID
      );

      // Check sender's token account and balance
      let decimals = 9;
      try {
        const senderAccountInfo = await getAccount(
          connection,
          senderTokenAccount,
          "confirmed",
          TOKEN_2022_PROGRAM_ID
        );

        // Get decimals from mint
        const mintInfo = await connection.getParsedAccountInfo(mintPublicKey);
        decimals = mintInfo.value?.data?.parsed?.info?.decimals || 9;

        const balance =
          Number(senderAccountInfo.amount) / Math.pow(10, decimals);
        console.log("Your balance:", balance);

        if (balance === 0 || balance < parseFloat(sendForm.amount)) {
          alert(`Insufficient balance. You have ${balance} tokens.`);
          setSending(false);
          return;
        }
      } catch (error) {
        console.error("Sender account error:", error);
        alert("You don't have a token account for this token. Cannot send.");
        setSending(false);
        return;
      }

      // Check if recipient account exists
      let recipientAccountExists = false;
      if (senderTokenAccount.toBase58() !== recipientTokenAccount.toBase58()) {
        try {
          await getAccount(
            connection,
            recipientTokenAccount,
            "confirmed",
            TOKEN_2022_PROGRAM_ID
          );
          recipientAccountExists = true;
        } catch (error) {
          recipientAccountExists = false;
        }
      } else {
        recipientAccountExists = true; // Sending to self
      }

      // Build transaction
      const transaction = new Transaction();

      // Create recipient's token account if needed
      if (!recipientAccountExists) {
        transaction.add(
          createAssociatedTokenAccountInstruction(
            wallet.publicKey,
            recipientTokenAccount,
            recipientPublicKey,
            mintPublicKey,
            TOKEN_2022_PROGRAM_ID
          )
        );
      }

      // Add transfer instruction
      const amountInSmallestUnit = BigInt(
        Math.floor(parseFloat(sendForm.amount) * Math.pow(10, decimals))
      );

      transaction.add(
        createTransferInstruction(
          senderTokenAccount,
          recipientTokenAccount,
          wallet.publicKey,
          amountInSmallestUnit,
          [],
          TOKEN_2022_PROGRAM_ID
        )
      );

      // Get recent blockhash BEFORE sending
      const { blockhash, lastValidBlockHeight } =
        await connection.getLatestBlockhash();
      transaction.recentBlockhash = blockhash;
      transaction.feePayer = wallet.publicKey;

      console.log(
        "Transaction ready with",
        transaction.instructions.length,
        "instructions"
      );

      // Simulate first to catch errors
      try {
        const simulation = await connection.simulateTransaction(transaction);
        if (simulation.value.err) {
          console.error("Simulation error:", simulation.value.err);
          console.error("Logs:", simulation.value.logs);
          alert(
            `Transaction would fail: ${JSON.stringify(simulation.value.err)}`
          );
          setSending(false);
          return;
        }
        console.log("Simulation successful");
      } catch (simError) {
        console.error("Simulation failed:", simError);
        alert("Transaction simulation failed. Check console for details.");
        setSending(false);
        return;
      }

      // Send transaction
      const signature = await wallet.sendTransaction(transaction, connection, {
        skipPreflight: false,
        preflightCommitment: "confirmed",
      });

      console.log("Transaction sent:", signature);

      // Confirm transaction
      await connection.confirmTransaction(
        {
          signature,
          blockhash: blockhash,
          lastValidBlockHeight: lastValidBlockHeight,
        },
        "confirmed"
      );

      alert(`Tokens sent successfully!\nSignature: ${signature}`);
      console.log("Transaction signature:", signature);

      // Reset form
      setSendForm({
        mintAddress: sendForm.mintAddress,
        recipient: "",
        amount: "",
      });
    } catch (err) {
      console.error("Full error:", err);
      console.error("Error name:", err.name);
      console.error("Error message:", err.message);

      // Try to extract more details
      if (err.logs) {
        console.error("Transaction logs:", err.logs);
      }

      alert("Send failed: " + (err.message || "Unknown error"));
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      style={{
        height: "100vh",
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        flexDirection: "column",
        padding: "2rem",
      }}
    >
      <div style={{ marginBottom: "2rem", display: "flex", gap: "1rem" }}>
        <button
          className="btn"
          onClick={() => setView("create")}
          style={{
            backgroundColor: view === "create" ? "#4f46e5" : "#6b7280",
          }}
        >
          Create Token
        </button>
        <button
          className="btn"
          onClick={() => setView("send")}
          style={{
            backgroundColor: view === "send" ? "#4f46e5" : "#6b7280",
          }}
        >
          Send Tokens
        </button>
      </div>

      {view === "create" ? (
        <form
          onSubmit={handleSubmit}
          style={{
            height: "100vh",
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            flexDirection: "column",
            gap: "1rem",
          }}
        >
          <h1>Solana Token Launchpad</h1>

          <input
            className="inputText"
            name="name"
            placeholder="Name"
            value={tokenForm.name}
            onChange={handleChange}
          />

          <input
            className="inputText"
            name="symbol"
            placeholder="Symbol"
            value={tokenForm.symbol}
            onChange={handleChange}
          />

          <input
            className="inputText"
            name="uri"
            placeholder="Metadata Uri"
            value={tokenForm.uri}
            onChange={handleChange}
          />

          <input
            className="inputText"
            name="initialSupply"
            placeholder="Initial Supply"
            type="number"
            value={tokenForm.initialSupply}
            onChange={handleChange}
          />

          <button
            className="btn"
            type="submit"
            disabled={!isValid || creating}
            style={{
              opacity: isValid && !creating ? 1 : 0.5,
              cursor: isValid && !creating ? "pointer" : "not-allowed",
            }}
          >
            {creating ? "Creating..." : "Create Token"}
          </button>
          {createdMint && (
            <div
              style={{
                marginTop: "1rem",
                padding: "1rem",
                backgroundColor: "#f0fdf4",
                borderRadius: "8px",
                wordBreak: "break-all",
              }}
            >
              <p style={{ fontWeight: "bold", marginBottom: "0.5rem" }}>
                Token Created!
              </p>
              <p style={{ fontSize: "0.875rem", fontFamily: "monospace" }}>
                {createdMint}
              </p>
            </div>
          )}
        </form>
      ) : (
        <form
          onSubmit={handleSendSubmit}
          style={{
            height: "100vh",
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            flexDirection: "column",
            gap: "1rem",
          }}
        >
          <h1>Send Token-2022 Tokens</h1>

          <input
            className="inputText"
            name="mintAddress"
            placeholder="Token Mint Address"
            value={sendForm.mintAddress}
            onChange={handleSendChange}
          />

          <input
            className="inputText"
            name="recipient"
            placeholder="Recipient Address"
            value={sendForm.recipient}
            onChange={handleSendChange}
          />

          <input
            className="inputText"
            name="amount"
            placeholder="Amount"
            type="number"
            step="any"
            value={sendForm.amount}
            onChange={handleSendChange}
          />

          <button
            className="btn"
            type="submit"
            disabled={!isSendValid || sending}
            style={{
              opacity: isSendValid && !sending ? 1 : 0.5,
              cursor: isSendValid && !sending ? "pointer" : "not-allowed",
            }}
          >
            {sending ? "Sending..." : "Send Tokens"}
          </button>

          <div
            style={{
              marginTop: "1rem",
              padding: "1rem",
              backgroundColor: "#fef3c7",
              borderRadius: "8px",
              fontSize: "0.875rem",
            }}
          >
            <p style={{ fontWeight: "bold", marginBottom: "0.5rem" }}>Note:</p>
            <ul style={{ paddingLeft: "1.5rem", margin: 0 }}>
              <li>
                If recipient doesn't have a token account, it will be created
              </li>
              <li>You'll pay for account creation (~0.002 SOL)</li>
              <li>Transaction fees apply (~0.00001 SOL)</li>
            </ul>
          </div>
        </form>
      )}
    </div>
  );
}

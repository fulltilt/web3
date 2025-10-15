import { useState } from "react";
import {
  Transaction,
  Connection,
  PublicKey,
  SystemProgram,
  LAMPORTS_PER_SOL,
} from "@solana/web3.js";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";

export const SOLANA_RPC_URL = `https://long-indulgent-log.solana-devnet.quiknode.pro/${
  import.meta.env.VITE_RPC_TOKEN
}/`;

const connection = new Connection(SOLANA_RPC_URL);

export const Dashboard = ({
  user,
}: {
  user?: { username: string; publicKey: string };
}) => {
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const [amount, setAmount] = useState(0);
  const [address, setAddress] = useState("");

  const logoutMutation = useMutation({
    mutationFn: async () => {
      await fetch("http://localhost:3000/api/logout", {
        method: "POST",
        credentials: "include",
      });
    },
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: ["me"] });
      navigate("/login");
    },
  });

  const sendSol = async () => {
    const fromPubKey = new PublicKey(user?.publicKey!);

    const instruction = SystemProgram.transfer({
      fromPubkey: fromPubKey,
      toPubkey: new PublicKey(address),
      lamports: amount * LAMPORTS_PER_SOL,
    });
    const txn = new Transaction().add(instruction);

    const { blockhash } = await connection.getLatestBlockhash();
    txn.recentBlockhash = blockhash;
    txn.feePayer = fromPubKey;

    // convert transaction to a bunch of bytes
    const serializedTx = txn.serialize({
      requireAllSignatures: false,
      verifySignatures: false,
    });

    const res = await fetch("http://localhost:3000/api/v1/sign", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      credentials: "include", // 👈 sends cookies
      body: JSON.stringify({
        message: serializedTx,
        retry: false,
      }),
    });

    if (!res.ok) {
      throw new Error(`Failed to sign transaction: ${res.statusText}`);
    }

    const data = await res.json();
    console.log("✅ Signed transaction:", data);
  };

  return (
    <div>
      <input
        type="number"
        placeholder="Amount"
        value={amount}
        onChange={(evt) => setAmount(parseFloat(evt.target.value))}
      />
      <input
        type="text"
        placeholder="Address"
        value={address}
        onChange={(evt) => setAddress(evt.target.value)}
      />
      <button onClick={sendSol}>Submit</button>
      <button onClick={() => logoutMutation.mutate()}>Logout</button>
    </div>
  );
};

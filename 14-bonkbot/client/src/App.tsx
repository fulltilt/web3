import { useEffect } from "react";
import "./App.css";
import { useQuery } from "@tanstack/react-query";
import { Route, Routes, useNavigate } from "react-router-dom";
import { LoginPage } from "./components/LoginPage";
import { Dashboard } from "./components/Dashboard";

async function fetchUser() {
  const res = await fetch("http://localhost:3000/api/v1/user", {
    credentials: "include",
  });

  if (res.status === 401 || res.status === 403) {
    // try refreshing token
    const refreshRes = await fetch("http://localhost:3000/api/refresh", {
      method: "POST",
      credentials: "include",
    });

    if (!refreshRes.ok) throw new Error("Session expired");
    // try fetching user again
    const retry = await fetch("http://localhost:3000/api/v1/user", {
      credentials: "include",
    });

    if (!retry.ok) throw new Error("Unauthorized");
    return retry.json();
  }
  return res.json();
}

function App() {
  const navigate = useNavigate();

  const {
    data: user,
    isLoading,
    isError,
  } = useQuery({
    queryKey: ["me"],
    queryFn: fetchUser,
    retry: false,
  });

  useEffect(() => {
    if (!isLoading && isError) navigate("/login");
  }, [isError, isLoading]);

  if (isLoading) return <p>Loading...</p>;

  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/" element={<Dashboard user={user?.user} />} />
    </Routes>
  );
}

export default App;

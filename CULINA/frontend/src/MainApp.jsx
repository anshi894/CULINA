import React, { useState, useEffect } from "react";
import { BrowserRouter as Router, Routes, Route, Navigate } from "react-router-dom";
import SignUp from "./pages/SignUp";
import SignIn from "./pages/SignIn";
import ForgotPassword from "./pages/ForgotPassword";
import App from "./App";
import { auth } from "./firebaseConfig";
import { onAuthStateChanged } from "firebase/auth";

const MainApp = () => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // Listen for Firebase Auth state changes
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-950 text-white">
        Loading...
      </div>
    );
  }

  return (
    <Router>
      <Routes>
        {/* Redirect logged-in users to dashboard */}
        <Route path="/signin" element={!user ? <SignIn onSignInSuccess={setUser} /> : <Navigate to="/dashboard" />} />
        <Route path="/signup" element={!user ? <SignUp onSignUpSuccess={setUser} /> : <Navigate to="/dashboard" />} />
        <Route path="/forgot-password" element={!user ? <ForgotPassword /> : <Navigate to="/dashboard" />} />

        {/* Protected dashboard route */}
        <Route path="/dashboard" element={user ? <App /> : <Navigate to="/signin" />} />

        {/* Default route */}
        <Route path="*" element={<Navigate to={user ? "/dashboard" : "/signin"} />} />
      </Routes>
    </Router>
  );
};

export default MainApp;

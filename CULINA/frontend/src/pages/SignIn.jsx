import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { auth, googleProvider } from "../firebaseConfig";
import {
  signInWithEmailAndPassword,
  signInWithPopup,
  sendEmailVerification,
  updateProfile
} from "firebase/auth";

const SignIn = ({ onSignInSuccess }) => {
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: "", password: "" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleChange = (field) => (e) => {
    setForm((prev) => ({ ...prev, [field]: e.target.value }));
  };

  const handleEmailSignIn = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const userCredential = await signInWithEmailAndPassword(
        auth,
        form.email,
        form.password
      );

      // Set display name
    await updateProfile(userCredential.user, {
      displayName: form.displayName,
    });

      if (!userCredential.user.emailVerified) {
        await sendEmailVerification(userCredential.user);
        alert(
          `Your email is not verified. Verification email sent to ${form.email}. Please verify before signing in.`
        );
        setLoading(false);
        return;
      }

      onSignInSuccess(userCredential.user);
      navigate("/dashboard");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError("");
    setLoading(true);
    try {
      const result = await signInWithPopup(auth, googleProvider);

      if (!result.user.emailVerified) {
        await sendEmailVerification(result.user);
        alert(
          `Your email is not verified. Verification email sent to ${result.user.email}. Please verify before signing in.`
        );
        setLoading(false);
        return;
      }

      onSignInSuccess(result.user);
      navigate("/dashboard");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-950 p-4">
      <form
        onSubmit={handleEmailSignIn}
        className="w-full max-w-md space-y-6 rounded-2xl bg-slate-900/70 p-8 shadow-xl"
      >
        <h2 className="text-2xl font-bold text-white text-center">
          Sign In
        </h2>

        {error && (
          <p className="text-sm text-rose-400 text-center">{error}</p>
        )}

        <input
          type="email"
          placeholder="Email"
          value={form.email}
          onChange={handleChange("email")}
          required
          className="w-full rounded-2xl border border-white/10 bg-slate-950/60 px-4 py-3 text-white placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-emerald-400"
        />
        <input
          type="password"
          placeholder="Password"
          value={form.password}
          onChange={handleChange("password")}
          required
          className="w-full rounded-2xl border border-white/10 bg-slate-950/60 px-4 py-3 text-white placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-emerald-400"
        />

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-2xl bg-emerald-400 px-4 py-3 font-semibold text-emerald-950 hover:bg-emerald-300 disabled:opacity-60"
        >
          {loading ? "Signing in..." : "Sign In"}
        </button>

        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={loading}
          className="w-full rounded-2xl border border-white/20 px-4 py-3 text-white hover:bg-white/10 disabled:opacity-60"
        >
          Sign In with Google
        </button>

        <p className="text-sm text-slate-400 text-center">
          Don't have an account?{" "}
          <span
            className="cursor-pointer text-emerald-400 hover:underline"
            onClick={() => navigate("/signup")}
          >
            Sign Up
          </span>
        </p>
        <p
          className="text-sm text-slate-400 text-center cursor-pointer hover:underline"
          onClick={() => navigate("/forgot-password")}
        >
          Forgot Password?
        </p>
      </form>
    </div>
  );
};

export default SignIn;

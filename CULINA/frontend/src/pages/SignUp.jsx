import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { auth, googleProvider } from "../firebaseConfig";
import {
  createUserWithEmailAndPassword,
  signInWithPopup,
  sendEmailVerification,
  updateProfile,
} from "firebase/auth";

const SignUp = ({ onSignUpSuccess }) => {
  const navigate = useNavigate();
  const [form, setForm] = useState({
    displayName: "",
    email: "",
    password: "",
    confirmPassword: "",
  });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleChange = (field) => (e) => {
    setForm((prev) => ({ ...prev, [field]: e.target.value }));
  };

  const handleEmailSignUp = async (e) => {
    e.preventDefault();
    setError("");
    if (form.password !== form.confirmPassword) {
      setError("Passwords do not match");
      return;
    }
    setLoading(true);
    try {
      const userCredential = await createUserWithEmailAndPassword(
        auth,
        form.email,
        form.password
      );

      // Set display name
      await updateProfile(userCredential.user, {
        displayName: form.displayName,
      });

      // Send OTP email verification
      await sendEmailVerification(userCredential.user);

      alert(
        `Verification email sent to ${form.email}. Please verify before signing in.`
      );

      onSignUpSuccess(userCredential.user);
      navigate("/dashboard");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };


  const handleGoogleSignUp = async () => {
    setError("");
    setLoading(true);
    try {
      const result = await signInWithPopup(auth, googleProvider);

      if (!result.user.emailVerified) {
        await sendEmailVerification(result.user);
      }

      onSignUpSuccess(result.user);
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
        onSubmit={handleEmailSignUp}
        className="w-full max-w-md space-y-6 rounded-2xl bg-slate-900/70 p-8 shadow-xl"
      >
        <h2 className="text-2xl font-bold text-white text-center">
          Sign Up
        </h2>

        {error && (
          <p className="text-sm text-rose-400 text-center">{error}</p>
        )}

        <input
          type="text"
          placeholder="Display Name"
          value={form.displayName}
          onChange={handleChange("displayName")}
          required
          className="w-full rounded-2xl border border-white/10 bg-slate-950/60 px-4 py-3 text-white placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-emerald-400"
        />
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
        <input
          type="password"
          placeholder="Confirm Password"
          value={form.confirmPassword}
          onChange={handleChange("confirmPassword")}
          required
          className="w-full rounded-2xl border border-white/10 bg-slate-950/60 px-4 py-3 text-white placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-emerald-400"
        />

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-2xl bg-emerald-400 px-4 py-3 font-semibold text-emerald-950 hover:bg-emerald-300 disabled:opacity-60"
        >
          {loading ? "Signing up..." : "Sign Up"}
        </button>

        <button
          type="button"
          onClick={handleGoogleSignUp}
          disabled={loading}
          className="w-full rounded-2xl border border-white/20 px-4 py-3 text-white hover:bg-white/10 disabled:opacity-60"
        >
          Sign Up with Google
        </button>

        <p className="text-sm text-slate-400 text-center">
          Already have an account?{" "}
          <span
            className="cursor-pointer text-emerald-400 hover:underline"
            onClick={() => navigate("/signin")}
          >
            Sign In
          </span>
        </p>
      </form>
    </div>
  );

};

export default SignUp;

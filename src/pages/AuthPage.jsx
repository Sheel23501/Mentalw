import React, { useState, useEffect } from 'react';
import { auth } from '../config/firebase';
import {
  signInWithPhoneNumber,
  RecaptchaVerifier,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
} from 'firebase/auth';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext.jsx';
import { FaUserMd, FaUser, FaGoogle, FaPhone, FaEnvelope } from 'react-icons/fa';
import { db } from '../config/firebase';
import { doc, setDoc } from 'firebase/firestore';
import { storage } from '../config/firebase';
import { ref, uploadBytes } from 'firebase/storage';
import { saveUserProfile } from '../services/firestore';
import { requestRole } from '../services/roles.js';
import { Link } from 'react-router-dom';
import { updateUserProfile } from '../services/firestore';
import { TERMS_VERSION } from './Legal.jsx';

function AuthPage() {
  const [method, setMethod] = useState('email');
  // Email + password (step 3.1): 'signin' | 'signup' | 'reset'
  const [emailMode, setEmailMode] = useState('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [info, setInfo] = useState(null);
  const [busy, setBusy] = useState(false);
  const [userType, setUserType] = useState('patient');
  const [inviteCode, setInviteCode] = useState(''); // step 5.1: optional organisation invite code
  const [acceptedTerms, setAcceptedTerms] = useState(false); // step 5.5: terms accepted at sign-up
  const [phoneNumber, setPhoneNumber] = useState('');
  const [otp, setOtp] = useState('');
  const [verificationId, setVerificationId] = useState(null);
  const [recaptchaVerifier, setRecaptchaVerifier] = useState(null);
  const [error, setError] = useState(null);
  const [confirmationResultObj, setConfirmationResultObj] = useState(null); 

  const navigate = useNavigate();
  const { currentUser, userRole } = useAuth();

  // Leave the page only once the role is known (set by the server, step 1.6)
  useEffect(() => {
    if (currentUser && userRole) {
      navigate('/dashboard');
    }
  }, [currentUser, userRole, navigate]);

  const ROLE_CONFLICT_MESSAGE = 'This email is already registered with a different role. Please use the correct role or a different email.';

  // After Firebase sign-in: ask the server for the chosen role, then save the profile.
  // On failure the user is signed out again so the next attempt starts clean.
  const finishSignIn = async (user) => {
    try {
      await requestRole(user, userType, inviteCode.trim() || null);
    } catch (err) {
      // Admins and institution admins have no role button; signing in with Patient/Doctor selected
      // is a ROLE_CONFLICT against their existing claim. Let them through to their panel (5.3, 5.4).
      if (err.code === 'ROLE_CONFLICT' && (err.role === 'admin' || err.role === 'org_admin')) {
        await saveUserProfile(user);
        window.location.reload();
        return;
      }
      setError(err.code === 'ROLE_CONFLICT' ? ROLE_CONFLICT_MESSAGE
        : err.code === 'INVITE_INVALID' ? 'That invite code is not valid. Check it with your institution, or leave it blank.'
          : err.code === 'ORG_CONFLICT' ? 'This account already belongs to another organisation. Leave the invite code blank to sign in.'
            : err.code === 'ORG_FULL' ? 'Your organisation has no seats left. Please contact your institution.'
              : err.message);
      console.error('Role request failed:', err.code || err.message);
      await signOut(auth);
      return;
    }
    await saveUserProfile(user);
    // Step 5.5: record the user's acceptance of the terms (set on every sign-up path)
    try { await updateUserProfile(user.uid, { termsAcceptedAt: new Date().toISOString(), termsVersion: TERMS_VERSION }); }
    catch (e) { console.warn('Could not record terms acceptance:', e.code || e.message); }
    // Force reload to ensure AuthContext picks up the new role claim
    window.location.reload();
  };

  useEffect(() => {
    const handleScrollOnMobile = () => {
      if (window.innerWidth < 768) { // Assuming 768px is the breakpoint for mobile
        window.scrollTo({ top: 80, behavior: 'smooth' }); // Scroll down by 50px
      }
    };
    
    // Scroll on mount
    handleScrollOnMobile();

    // Optional: Re-evaluate on window resize if needed, though usually not necessary for initial scroll
    // window.addEventListener('resize', handleScrollOnMobile);
    // return () => {
    //   window.removeEventListener('resize', handleScrollOnMobile);
    // };
  }, []); // Empty dependency array means this runs once on mount

  useEffect(() => {
    if (method === 'phone' && !recaptchaVerifier) {
      try {
        const verifier = new RecaptchaVerifier(auth, 'recaptcha-container', { 'size': 'invisible' });
        verifier.render();
        setRecaptchaVerifier(verifier);
      } catch (err) {
        console.error("Recaptcha error: ", err);
        setError("Failed to load ReCAPTCHA. Please try again.");
      }
    }
    // Cleanup function if needed
    return () => {
      // if (recaptchaVerifier) {
      //   recaptchaVerifier.clear();
      // }
    };
  }, [method, recaptchaVerifier, auth]); // Added auth to dependency array


  const handlePhoneAuth = async (e) => {
    e.preventDefault();
    setError(null);
    try {
      if (!recaptchaVerifier) {
        setError("ReCAPTCHA not loaded. Please try again.");
        return;
      }
      const confirmationResult = await signInWithPhoneNumber(auth, phoneNumber, recaptchaVerifier);
      setConfirmationResultObj(confirmationResult); // Store the confirmationResult object
      setVerificationId(confirmationResult.verificationId); // Keep verificationId for UI logic
      console.log('OTP sent!');
      // Prompt user for OTP
    } catch (error) {
      setError(error.message);
      console.error('Phone auth error:', error);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setError(null);
    try {
      if (confirmationResultObj) {
        const result = await confirmationResultObj.confirm(otp);
        // Email/role conflicts are checked by the server in requestRole (step 1.7)
        await finishSignIn(result.user);
      } else {
        setError("Please send OTP first.");
      }
    } catch (error) {
      setError(error.message);
      console.error('OTP verification error:', error);
    }
  };

  const handleGoogleAuth = async () => {
    setError(null);
    try {
      const provider = new GoogleAuthProvider();
      const result = await signInWithPopup(auth, provider);
      // Email/role conflicts are checked by the server in requestRole (step 1.7)
      await finishSignIn(result.user);
    } catch (error) {
      setError(error.message);
      console.error('Google auth error:', error);
    }
  };

  // ---------- email + password (step 3.1) ----------
  const AUTH_ERRORS = {
    'auth/email-already-in-use': 'An account with this email already exists. Sign in instead, or reset your password.',
    'auth/invalid-email': 'Please enter a valid email address.',
    'auth/weak-password': 'Please choose a password of at least 8 characters.',
    'auth/invalid-credential': 'Email or password is incorrect.',
    'auth/wrong-password': 'Email or password is incorrect.',
    'auth/user-not-found': 'Email or password is incorrect.',
    'auth/too-many-requests': 'Too many attempts. Please wait a few minutes and try again.',
    'auth/operation-not-allowed': 'Email sign-in is not enabled yet. Please use Google for now.',
  };
  const authMessage = (err) => AUTH_ERRORS[err?.code] || err?.message || 'Something went wrong. Please try again.';

  const switchEmailMode = (mode) => {
    setEmailMode(mode);
    setError(null);
    setInfo(null);
  };

  const handleEmailAuth = async (e) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    if (emailMode === 'reset') {
      setBusy(true);
      try {
        await sendPasswordResetEmail(auth, email.trim());
        setInfo('If an account exists for this email, a password reset link is on its way. Check your inbox and spam folder.');
      } catch (err) {
        // Don't reveal whether the account exists
        if (err.code === 'auth/user-not-found') setInfo('If an account exists for this email, a password reset link is on its way. Check your inbox and spam folder.');
        else setError(authMessage(err));
      } finally {
        setBusy(false);
      }
      return;
    }
    if (emailMode === 'signup') {
      if (password.length < 8) return setError('Please choose a password of at least 8 characters.');
      if (password !== confirmPassword) return setError('The passwords do not match.');
      if (!acceptedTerms) return setError('Please accept the Terms of Service and Privacy Policy to create an account.');
    }
    setBusy(true);
    try {
      if (emailMode === 'signup') {
        const { user } = await createUserWithEmailAndPassword(auth, email.trim(), password);
        try {
          await sendEmailVerification(user);
        } catch (err) {
          console.warn('Verification email not sent:', err.code || err.message); // can be resent from the dashboard
        }
        await finishSignIn(user);
      } else {
        const { user } = await signInWithEmailAndPassword(auth, email.trim(), password);
        await finishSignIn(user);
      }
    } catch (err) {
      setError(authMessage(err));
      console.error('Email auth error:', err.code || err.message);
    } finally {
      setBusy(false);
    }
  };

  // Update user type selection handler
  const handleUserTypeChange = (type) => {
    setUserType(type);
  };

  // If the user is fully signed in, don't render the auth page to prevent flickering before redirect
  if (currentUser && userRole) {
      return null;
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-green-50 to-green-100 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full space-y-8 bg-white p-4 sm:p-8 rounded-2xl shadow-xl">
        {/* Header */}
        <div className="text-center">
          <h2 className="text-3xl font-bold text-gray-900">
            Welcome to TruCare
          </h2>
          <p className="mt-2 text-sm text-gray-600">
            Choose how you'd like to continue
          </p>
        </div>

        {/* User Type Selector */}
        <div className="grid grid-cols-2 gap-4">
          <button
            onClick={() => handleUserTypeChange('patient')}
            className={`flex items-center justify-center space-x-2 py-3 px-4 rounded-xl text-sm font-medium transition-all duration-200 ${
              userType === 'patient' 
                ? 'bg-green-50 text-green-700 border-2 border-green-500' 
                : 'bg-gray-50 text-gray-600 border-2 border-transparent hover:bg-gray-100'
            }`}
          >
            <FaUser className="text-lg" />
            <span>Patient</span>
          </button>
          <button
            onClick={() => handleUserTypeChange('doctor')}
            className={`flex items-center justify-center space-x-2 py-3 px-4 rounded-xl text-sm font-medium transition-all duration-200 ${
              userType === 'doctor' 
                ? 'bg-green-50 text-green-700 border-2 border-green-500' 
                : 'bg-gray-50 text-gray-600 border-2 border-transparent hover:bg-gray-100'
            }`}
          >
            <FaUserMd className="text-lg" />
            <span>Doctor</span>
          </button>
        </div>

        {/* Role Description */}
        <p className="text-center text-sm text-gray-600 bg-gray-50 p-3 rounded-lg">
          {userType === 'doctor' 
            ? 'Sign in as a healthcare professional to provide care and support'
            : 'Sign in as a patient to access mental health support and resources'}
        </p>

        {/* Organisation invite code (step 5.1). Institution email addresses join automatically. */}
        <div>
          <input
            type="text"
            autoComplete="off"
            aria-label="Invite code"
            className="block w-full px-3 py-2.5 border-2 border-gray-200 rounded-xl text-sm placeholder-gray-400 focus:outline-none focus:border-green-500 focus:ring-1 focus:ring-green-500 uppercase"
            placeholder="Invite code from your institution (optional)"
            value={inviteCode}
            onChange={(e) => setInviteCode(e.target.value)}
            maxLength={16}
          />
          <p className="mt-1 text-xs text-gray-400 text-center">Using your college or company email? You join your institution automatically.</p>
        </div>

        {/* Step 5.5: click-through consent for Google/phone sign-up (email sign-up uses a checkbox) */}
        <p className="text-center text-xs text-gray-400">
          By continuing with Google or phone, you agree to our{' '}
          <Link to="/terms" target="_blank" className="text-green-700 hover:underline">Terms</Link> and{' '}
          <Link to="/privacy" target="_blank" className="text-green-700 hover:underline">Privacy Policy</Link>.
        </p>

        {/* Auth Methods */}
        <div className="space-y-4">
          <button
            onClick={handleGoogleAuth}
            className="w-full flex items-center justify-center space-x-3 py-3 px-4 rounded-xl text-sm font-medium bg-white border-2 border-gray-200 hover:bg-gray-50 transition-all duration-200"
          >
            <FaGoogle className="text-lg text-red-500" />
            <span>Continue with Google</span>
          </button>

          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-gray-200"></div>
            </div>
            <div className="relative flex justify-center text-sm">
              <span className="px-2 bg-white text-gray-500">or</span>
            </div>
          </div>

          {/* Email or phone */}
          <div className="grid grid-cols-2 gap-2">
            {[{ id: 'email', label: 'Email', icon: <FaEnvelope /> }, { id: 'phone', label: 'Phone', icon: <FaPhone /> }].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => { setMethod(m.id); setError(null); setInfo(null); }}
                className={`flex items-center justify-center space-x-2 py-2 px-3 rounded-xl text-sm font-medium transition-all duration-200 ${
                  method === m.id ? 'bg-green-50 text-green-700 border-2 border-green-500' : 'bg-gray-50 text-gray-600 border-2 border-transparent hover:bg-gray-100'
                }`}
              >
                {m.icon}
                <span>{m.label}</span>
              </button>
            ))}
          </div>

          {method === 'email' && (
            <form onSubmit={handleEmailAuth} className="space-y-4">
              <input
                type="email"
                required
                autoComplete="email"
                className="block w-full px-3 py-3 border-2 border-gray-200 rounded-xl text-sm placeholder-gray-400 focus:outline-none focus:border-green-500 focus:ring-1 focus:ring-green-500"
                placeholder="Email address"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              {emailMode !== 'reset' && (
                <input
                  type="password"
                  required
                  autoComplete={emailMode === 'signup' ? 'new-password' : 'current-password'}
                  className="block w-full px-3 py-3 border-2 border-gray-200 rounded-xl text-sm placeholder-gray-400 focus:outline-none focus:border-green-500 focus:ring-1 focus:ring-green-500"
                  placeholder={emailMode === 'signup' ? 'Password (at least 8 characters)' : 'Password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              )}
              {emailMode === 'signup' && (
                <input
                  type="password"
                  required
                  autoComplete="new-password"
                  className="block w-full px-3 py-3 border-2 border-gray-200 rounded-xl text-sm placeholder-gray-400 focus:outline-none focus:border-green-500 focus:ring-1 focus:ring-green-500"
                  placeholder="Confirm password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
              )}

              {emailMode === 'signup' && (
                <label className="flex items-start gap-2 text-sm text-gray-600">
                  <input type="checkbox" aria-label="Accept terms" checked={acceptedTerms} onChange={(e) => setAcceptedTerms(e.target.checked)} className="mt-0.5" />
                  <span>I agree to the <Link to="/terms" target="_blank" className="text-green-700 hover:underline">Terms of Service</Link> and <Link to="/privacy" target="_blank" className="text-green-700 hover:underline">Privacy Policy</Link>.</span>
                </label>
              )}

              {error && <p className="text-sm text-red-600 bg-red-50 p-3 rounded-lg">{error}</p>}
              {info && <p className="text-sm text-green-700 bg-green-50 p-3 rounded-lg">{info}</p>}

              <button
                type="submit"
                disabled={busy || (emailMode === 'signup' && !acceptedTerms)}
                className="w-full flex items-center justify-center space-x-2 py-3 px-4 rounded-xl text-sm font-medium text-white bg-green-600 hover:bg-green-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-green-500 transition-all duration-200 disabled:opacity-60"
              >
                {busy ? 'Please wait…' : emailMode === 'signup' ? 'Create account' : emailMode === 'reset' ? 'Send reset link' : 'Sign in'}
              </button>

              <div className="flex items-center justify-between text-sm">
                {emailMode === 'signin' ? (
                  <>
                    <button type="button" onClick={() => switchEmailMode('reset')} className="text-green-700 hover:underline">Forgot password?</button>
                    <button type="button" onClick={() => switchEmailMode('signup')} className="text-green-700 hover:underline">Create an account</button>
                  </>
                ) : (
                  <button type="button" onClick={() => switchEmailMode('signin')} className="text-green-700 hover:underline">Back to sign in</button>
                )}
              </div>
            </form>
          )}

          {method === 'phone' && (
            <>
              <p className="text-sm text-gray-500 text-center italic">Phone signup is currently under development. Please use Google sign-in.</p>
              <form onSubmit={verificationId ? handleVerifyOtp : handlePhoneAuth} className="space-y-4">
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                    <FaPhone className="text-gray-400" />
                  </div>
                  <input
                    type="tel"
                    required
                    className="block w-full pl-4 sm:pl-10 pr-3 py-3 border-2 border-gray-200 rounded-xl text-sm placeholder-gray-400 focus:outline-none focus:border-green-500 focus:ring-1 focus:ring-green-500"
                    placeholder="Phone Number (e.g., +91 934567890)"
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    disabled={!!verificationId}
                  />
                </div>
                
                {verificationId && (
                  <div className="relative">
                    <input
                      type="text"
                      required
                      className="block w-full pl-3 pr-3 py-3 border-2 border-gray-200 rounded-xl text-sm placeholder-gray-400 focus:outline-none focus:border-green-500 focus:ring-1 focus:ring-green-500"
                      placeholder="Enter OTP"
                      value={otp}
                      onChange={(e) => setOtp(e.target.value)}
                    />
                  </div>
                )}

                {error && (
                  <p className="text-sm text-red-600 bg-red-50 p-3 rounded-lg">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  className="w-full flex items-center justify-center space-x-2 py-3 px-4 rounded-xl text-sm font-medium text-white bg-green-600 hover:bg-green-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-green-500 transition-all duration-200"
                >
                  {verificationId ? 'Verify OTP' : 'Send OTP'}
                </button>
              </form>
            </>
          )}
        </div>

        <div id="recaptcha-container"></div>
      </div>
    </div>
  );
}

export default AuthPage; 
import React, { createContext, useContext, useEffect, useState } from 'react';
import { auth, db } from '../config/firebase';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { saveUserProfile } from '../services/firestore';
import { resolveUserRole } from '../services/roles.js';

const AuthContext = createContext();

export const useAuth = () => {
  return useContext(AuthContext);
};

export const AuthProvider = ({ children }) => {
  const [currentUser, setCurrentUser] = useState(null);
  const [userRole, setUserRole] = useState(null);
  const [roleStatus, setRoleStatus] = useState(null); // doctors: 'pending' | 'approved' (step 3.8)
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (user) {
        // Role comes from the ID-token claims set by the server (step 1.6),
        // never from the Firestore profile, which the user could edit.
        const { role, status } = await resolveUserRole(user);
        const userDoc = await getDoc(doc(db, 'userProfiles', user.uid));
        if (userDoc.exists()) {
          // Update user profile with latest Google data (does not touch role)
          await saveUserProfile(user);
        }
        setUserRole(role);
        setRoleStatus(status);
        setCurrentUser({
          ...user,
          ...userDoc.data(),
          role,
        });
      } else {
        setCurrentUser(null);
        setUserRole(null);
        setRoleStatus(null);
      }
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  // Step 3.8: after an admin approves a counsellor, fetch fresh claims without signing out
  const refreshRoleStatus = async () => {
    if (!auth.currentUser) return null;
    await auth.currentUser.getIdToken(true);
    const { claims } = await auth.currentUser.getIdTokenResult();
    setRoleStatus(claims.status || null);
    return claims.status || null;
  };

  const logout = () => {
    return signOut(auth);
  };

  const value = {
    currentUser,
    userRole,
    roleStatus,
    refreshRoleStatus,
    logout,
  };

  return (
    <AuthContext.Provider value={value}>
      {!loading && children}
    </AuthContext.Provider>
  );
}; 
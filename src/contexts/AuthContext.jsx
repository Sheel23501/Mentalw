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
  const [orgId, setOrgId] = useState(null); // step 5.1: the user's organisation, from the orgId claim
  const [org, setOrg] = useState(null); // { id, name, type } from orgs/{orgId}, readable by members
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (user) {
        // Role comes from the ID-token claims set by the server (step 1.6),
        // never from the Firestore profile, which the user could edit.
        const { role, status, orgId: claimOrg } = await resolveUserRole(user);
        const userDoc = await getDoc(doc(db, 'userProfiles', user.uid));
        if (userDoc.exists()) {
          // Update user profile with latest Google data (does not touch role)
          await saveUserProfile(user);
        }
        setUserRole(role);
        setRoleStatus(status);
        setOrgId(claimOrg || null);
        setCurrentUser({
          ...user,
          ...userDoc.data(),
          role,
        });
      } else {
        setCurrentUser(null);
        setUserRole(null);
        setRoleStatus(null);
        setOrgId(null);
      }
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  // Step 5.1: the organisation's name for the sidebar (members may read their own org)
  useEffect(() => {
    if (!orgId) { setOrg(null); return undefined; }
    let cancelled = false;
    getDoc(doc(db, 'orgs', orgId))
      .then((snap) => { if (!cancelled) setOrg(snap.exists() ? { id: snap.id, name: snap.get('name'), type: snap.get('type') } : { id: orgId, name: orgId }); })
      .catch((err) => { console.error('Could not load organisation:', err.code || err.message); if (!cancelled) setOrg({ id: orgId, name: orgId }); });
    return () => { cancelled = true; };
  }, [orgId]);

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
    orgId,
    org,
    refreshRoleStatus,
    logout,
  };

  return (
    <AuthContext.Provider value={value}>
      {!loading && children}
    </AuthContext.Provider>
  );
}; 
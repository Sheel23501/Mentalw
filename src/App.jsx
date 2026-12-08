import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext.jsx';
import { SocketProvider } from './contexts/SocketContext.jsx';
import Layout from './components/layout/Layout';
import { useAuth } from './contexts/AuthContext.jsx';
import IncomingCallNotification from './components/dashboard/IncomingCallNotification.jsx';

// Pages
import Home from './pages/Home';
import AuthPage from './pages/AuthPage';
import Dashboard from './pages/Dashboard.jsx';
import DoctorDashboard from './pages/Dashboard/DoctorDashboard.jsx';
import ChatPage from './pages/Dashboard/ChatPage.jsx';
import MentalHealthTest from './pages/Dashboard/MentalHealthTest.jsx';
import AIChat from './pages/AIChat.jsx';
import AdminPanel from './pages/AdminPanel.jsx';
import OrgAdminPanel from './pages/OrgAdminPanel.jsx';
import LegalPage from './pages/Legal.jsx';

// Basic placeholder components to avoid errors for now
const Login = () => <div>Login Page</div>;
const Signup = () => <div>Signup Page</div>;

// Updated ProtectedRoute component with role-based redirection
const ProtectedRoute = ({ children, requiredRole }) => {
  const { currentUser, userRole } = useAuth();
  
  // No role yet means sign-up is not finished: back to the sign-in page
  if (!currentUser || !userRole) {
    return <Navigate to="/login" replace />;
  }

  if (requiredRole && userRole !== requiredRole) {
    // Redirect to appropriate dashboard based on role
    if (userRole === 'doctor') {
      return <Navigate to="/dashboard/doctor" replace />;
    }
    if (userRole === 'patient') {
      return <Navigate to="/dashboard" replace />;
    }
    if (userRole === 'admin') {
      return <Navigate to="/admin" replace />;
    }
    if (userRole === 'org_admin') {
      return <Navigate to="/org" replace />;
    }
    return <Navigate to="/" replace />;
  }

  return children;
};

function App() {
  return (
    <Router>
      <AuthProvider>
        <SocketProvider>
          <Layout>
            {/* Incoming call notification renders on any page */}
            <IncomingCallNotification />
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/privacy" element={<LegalPage which="privacy" />} />
              <Route path="/terms" element={<LegalPage which="terms" />} />
              <Route path="/login" element={<AuthPage />} />
              <Route path="/signup" element={<AuthPage />} />
              
              {/* Patient Dashboard */}
              <Route
                path="/dashboard"
                element={
                  <ProtectedRoute requiredRole="patient">
                    <Dashboard />
                  </ProtectedRoute>
                }
              />
              
              {/* Doctor Dashboard */}
              <Route
                path="/dashboard/doctor"
                element={
                  <ProtectedRoute requiredRole="doctor">
                    <DoctorDashboard />
                  </ProtectedRoute>
                }
              />
              
              {/* Common Dashboard Routes */}
              <Route
                path="/dashboard/tests"
                element={
                  <ProtectedRoute>
                    <MentalHealthTest />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dashboard/chat"
                element={
                  <ProtectedRoute>
                    <ChatPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dashboard/ai-chat"
                element={
                  <ProtectedRoute>
                    <AIChat />
                  </ProtectedRoute>
                }
              />

              {/* Platform admin panel (step 5.3) */}
              <Route
                path="/admin"
                element={
                  <ProtectedRoute requiredRole="admin">
                    <AdminPanel />
                  </ProtectedRoute>
                }
              />

              {/* Institution admin view (step 5.4) */}
              <Route
                path="/org"
                element={
                  <ProtectedRoute requiredRole="org_admin">
                    <OrgAdminPanel />
                  </ProtectedRoute>
                }
              />
            </Routes>
          </Layout>
        </SocketProvider>
      </AuthProvider>
    </Router>
  );
}

export default App;


// Backend server for Twilio token generation
// This runs on Node.js and securely generates video call tokens
// Run with: node server.js

import express from 'express';
import cors from 'cors';
import twilio from 'twilio';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { createServer } from 'http';
import { Server as SocketIOServer } from 'socket.io';
import { chatWithCompanion, analyzeChatSession, isConfigured as isGeminiConfigured, GeminiError } from './server/ai.js';
import { isChatId, saveExchange } from './server/aiChats.js';
import { startHandoff, HANDOFF_REASONS } from './server/handoff.js';
import * as admin from './server/admin.js';
import * as orgAdmin from './server/orgAdmin.js';
import * as account from './server/account.js';
import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import cron from 'node-cron';

// Load environment variables
dotenv.config(); // loads .env by default
// Also load .env.local if present (won't override existing exports)
try {
  const localEnvPath = path.join(process.cwd(), '.env.local');
  if (fs.existsSync(localEnvPath)) {
    dotenv.config({ path: localEnvPath, override: false });
  }
} catch {}

const app = express();

// Log stray promise rejections instead of exiting (Node's default). Google client
// libraries can reject internally on bad or missing credentials (seen in step 1.6).
process.on('unhandledRejection', (reason) => {
  console.error('Unhandled promise rejection:', reason?.message || reason);
});

// ============== Auth (step 1.5) ==============
// Imported after dotenv so server/auth.js sees FIREBASE_* from .env.
const { requireAuth, socketAuth, describeAuth } = await import('./server/auth.js');
const { registerRole, RoleError } = await import('./server/roles.js');
const { analyzeText, describeEmotionService, EmotionServiceError, MAX_TEXT_CHARS } = await import('./server/emotion.js');
const { scoreChatMessage, scoreAiMessage, ScoreError } = await import('./server/scores.js');
const { adminApisAvailable } = await import('./server/firebaseAdmin.js');
const booking = await import('./server/booking.js');
const appointments = await import('./server/appointments.js');
const reminders = await import('./server/reminders.js');
const reviews = await import('./server/reviews.js');
const clients = await import('./server/clients.js');

// ============== CORS ==============
// Allowed browser origins: ALLOWED_ORIGINS (comma-separated, e.g. https://app.example.org)
// plus any localhost / 127.0.0.1 port for development.
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((o) => o.trim().replace(/\/$/, ''))
  .filter(Boolean);

const corsOriginCheck = (origin, callback) => {
  // Requests with no Origin header (curl, server-to-server) carry no CORS risk
  if (!origin) return callback(null, true);
  if (ALLOWED_ORIGINS.includes(origin)) return callback(null, true);
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return callback(null, true);
  // Not allowed: answer without CORS headers (the browser blocks the response)
  return callback(null, false);
};

const corsOptions = {
  origin: corsOriginCheck,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
};

app.use(cors(corsOptions));

app.use(express.json());

// ============== Rate limiting + auth for every /api route (step 1.5) ==============
const perMinute = (name, fallback) => {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};
const rateLimited = { success: false, code: 'RATE_LIMITED', error: 'Too many requests, please slow down' };

// Per IP, before auth, so unauthenticated traffic is capped too
const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: perMinute('API_RATE_LIMIT_PER_MIN', 300),
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: rateLimited,
});
// Per signed-in user for the AI routes (they cost money)
const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: perMinute('AI_RATE_LIMIT_PER_MIN', 30),
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => req.user?.uid || ipKeyGenerator(req.ip),
  message: rateLimited,
});

app.use('/api', apiLimiter);
app.use('/api', requireAuth); // every /api route needs a Firebase ID token
app.use('/api/ai', aiLimiter);
// Per signed-in user for emotion scoring (one call per chat message, step 2.3)
const emotionLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: perMinute('EMOTION_RATE_LIMIT_PER_MIN', 60),
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => req.user?.uid || ipKeyGenerator(req.ip),
  message: rateLimited,
});
app.use('/api/emotion', emotionLimiter);

// Twilio credentials - keep these server-side only!
const TWILIO_ACCOUNT_SID = process.env.TWILIO_ACCOUNT_SID || '';
const TWILIO_AUTH_TOKEN = process.env.TWILIO_AUTH_TOKEN || '';
const TWILIO_API_KEY = process.env.TWILIO_API_KEY || '';

const twilio_client = twilio(TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN);

// Hugging Face config
const HUGGINGFACE_API_KEY = process.env.HUGGINGFACE_API_KEY || '';
const HF_TOKEN = process.env.HF_TOKEN || HUGGINGFACE_API_KEY; // used by /api/hf/chat

// Track active call rooms in memory (for demo; use database in production)
const activeRooms = new Map();

/**
 * POST /api/auth/register  (step 1.6)
 * Body: { role?: 'patient' | 'doctor', inviteCode?: string }   (inviteCode: step 5.1)
 * Sets the caller's role as an Auth custom claim (server-side only). Never changes an
 * existing role: a different request gets 409. With no role in the body it only
 * migrates a pre-1.6 profile role, or returns { role: null }.
 * Response: { success, role, status, orgId, changed } — when changed, the client must refresh its ID token.
 */
app.post('/api/auth/register', async (req, res) => {
  const requested = req.body?.role ?? null;
  const inviteCode = typeof req.body?.inviteCode === 'string' && req.body.inviteCode.trim() ? req.body.inviteCode.trim().slice(0, 32) : null;
  try {
    const result = await registerRole(req.user.uid, requested, inviteCode);
    return res.json({ success: true, ...result });
  } catch (err) {
    if (err instanceof RoleError) {
      return res.status(err.status).json({ success: false, code: err.code, error: err.message, ...err.extra });
    }
    console.error('register role error:', err?.message || err);
    return res.status(500).json({ success: false, code: 'ROLE_FAILED', error: 'Could not set the role' });
  }
});

/**
 * POST /api/twilio/create-room
 * Create or get a video call room
 */
app.post('/api/twilio/create-room', async (req, res) => {
  try {
    const { callSessionId, doctorId, patientId } = req.body;

    if (!callSessionId) {
      return res.status(400).json({ message: 'callSessionId is required' });
    }

    const roomName = `call-${callSessionId}`;
    
    // Check if room already exists
    if (activeRooms.has(roomName)) {
      return res.json({ 
        success: true, 
        roomName, 
        message: 'Existing room retrieved' 
      });
    }

    // Create a new room in Twilio
    try {
      const room = await twilio_client.video.rooms.create({
        uniqueName: roomName,
        type: 'peer-to-peer', // Use peer-to-peer for 1-on-1 calls, or 'group' for multiple participants
        recordParticipantsOnConnect: false,
        statusCallback: 'https://example.com/twilio-callback', // Add your callback URL here
      });

      activeRooms.set(roomName, {
        sid: room.sid,
        name: roomName,
        createdAt: new Date(),
        participants: []
      });

      console.log(`✅ Room created: ${roomName} (SID: ${room.sid})`);

      res.json({ 
        success: true, 
        roomName,
        roomSid: room.sid,
        message: 'Room created successfully' 
      });
    } catch (err) {
      // Room might already exist, that's fine
      if (err.code === 54301) {
        activeRooms.set(roomName, {
          name: roomName,
          createdAt: new Date(),
          participants: []
        });
        return res.json({ 
          success: true, 
          roomName,
          message: 'Existing room retrieved' 
        });
      }
      throw err;
    }
  } catch (error) {
    console.error('Error creating room:', error);
    res.status(500).json({ message: 'Failed to create room', error: error.message });
  }
});

/**
 * POST /api/twilio/token
 * Generate an access token for Twilio Video
 */
app.post('/api/twilio/token', async (req, res) => {
  try {
    const { identity, roomName } = req.body;

    if (!identity || !roomName) {
      return res.status(400).json({ message: 'identity and roomName are required' });
    }

    if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN) {
      return res.status(500).json({ message: 'Twilio credentials not configured' });
    }

    // Create access token
    const AccessToken = twilio.jwt.AccessToken;
    const VideoGrant = AccessToken.VideoGrant;

    const token = new AccessToken(TWILIO_ACCOUNT_SID, TWILIO_API_KEY || TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, { identity });
    token.addGrant(new VideoGrant({ room: roomName }));

    // Track participant in room
    if (activeRooms.has(roomName)) {
      const room = activeRooms.get(roomName);
      if (!room.participants.includes(identity)) {
        room.participants.push(identity);
      }
    }

    console.log(`✅ Token generated for ${identity} in room ${roomName}`);

    res.json({ token: token.toJwt(), roomName });
  } catch (error) {
    console.error('Error generating token:', error);
    res.status(500).json({ message: 'Failed to generate token', error: error.message });
  }
});

/**
 * GET /api/twilio/rooms
 * List active video rooms
 */
app.get('/api/twilio/rooms', async (req, res) => {
  try {
    const rooms = await twilio_client.video.rooms.list({ status: 'in-progress', limit: 100 });
    res.json({ 
      rooms: rooms.map(r => ({ 
        sid: r.sid, 
        name: r.uniqueName,
        participantCount: r.participantCount,
        duration: r.duration
      })) 
    });
  } catch (error) {
    console.error('Error listing rooms:', error);
    res.status(500).json({ message: 'Failed to list rooms', error: error.message });
  }
});

/**
 * GET /api/twilio/rooms/:roomName/info
 * Get room info
 */
app.get('/api/twilio/rooms/:roomName/info', (req, res) => {
  try {
    const { roomName } = req.params;
    
    if (activeRooms.has(roomName)) {
      const room = activeRooms.get(roomName);
      return res.json({ 
        success: true,
        room: {
          name: room.name,
          participants: room.participants,
          createdAt: room.createdAt
        }
      });
    }

    res.status(404).json({ message: 'Room not found' });
  } catch (error) {
    console.error('Error getting room info:', error);
    res.status(500).json({ message: 'Failed to get room info', error: error.message });
  }
});

/**
 * DELETE /api/twilio/rooms/:roomName
 * Close a video room
 */
app.delete('/api/twilio/rooms/:roomName', async (req, res) => {
  try {
    const { roomName } = req.params;

    // Find room by unique name and close it
    const rooms = await twilio_client.video.rooms.list({ status: 'in-progress', limit: 100 });
    const room = rooms.find(r => r.uniqueName === roomName);

    if (room) {
      await twilio_client.video.rooms(room.sid).update({ status: 'completed' });
      console.log(`✅ Room closed: ${roomName}`);
    }

    activeRooms.delete(roomName);
    res.json({ success: true, message: 'Room closed' });
  } catch (error) {
    console.error('Error closing room:', error);
    res.status(500).json({ message: 'Failed to close room', error: error.message });
  }
});

const PORT = 4000; // Changed port from 3001 to 4000

// Create HTTP server and attach Socket.IO for WebRTC signaling
const httpServer = createServer(app);
const io = new SocketIOServer(httpServer, {
  cors: { origin: corsOriginCheck, credentials: true, methods: ['GET', 'POST'] },
});

// Every socket must present a valid Firebase ID token in the handshake (auth.token)
io.use(socketAuth);

// ============== WebRTC Signaling Server ==============
const connectedUsers = new Map(); // socketId -> { userId, userName }
const userSocketMap = new Map(); // userId -> socketId (reverse lookup for call routing)
const videoRooms = new Map(); // roomId -> { participants: [], createdAt }

io.on('connection', (socket) => {
  console.log(`🔌 Socket connected: ${socket.id}`);

  // Register user
  socket.on('user:register', (data, callback) => {
    // Identity comes from the verified token, never from the client payload
    const userId = socket.data.user.uid;
    const userName = data?.userName || socket.data.user.name || 'User';
    const userImage = data?.userImage;
    if (data?.userId && data.userId !== userId) {
      console.warn(`⚠️  user:register ignored client userId that does not match the signed-in user (socket ${socket.id})`);
    }
    connectedUsers.set(socket.id, { userId, userName, userImage, socketId: socket.id });
    userSocketMap.set(userId, socket.id); // reverse lookup
    console.log(`✅ User registered: ${userName} (${userId}) -> socket ${socket.id}`);
    
    if (callback) callback({ success: true, socketId: socket.id });
    socket.emit('user:registered', { success: true, socketId: socket.id });
  });

  // ============== Call Notification Events ==============

  // Initiate a call to a specific user
  socket.on('call:initiate', (data, callback) => {
    const { targetUserId, callerName, callerImage, roomId } = data;
    const caller = connectedUsers.get(socket.id);
    const targetSocketId = userSocketMap.get(targetUserId);

    console.log(`📞 Call initiated: ${caller?.userName} -> ${targetUserId} (room: ${roomId})`);

    if (!targetSocketId) {
      console.log(`❌ Target user ${targetUserId} not online`);
      if (callback) callback({ success: false, reason: 'user_offline' });
      socket.emit('call:failed', { reason: 'user_offline', message: 'User is not online' });
      return;
    }

    // Send incoming call notification to target user
    io.to(targetSocketId).emit('call:incoming', {
      callerId: caller?.userId,
      callerName: callerName || caller?.userName || 'Unknown',
      callerImage: callerImage || caller?.userImage || '',
      callerSocketId: socket.id,
      roomId,
      timestamp: Date.now(),
    });

    console.log(`📲 Incoming call sent to socket ${targetSocketId}`);
    if (callback) callback({ success: true, message: 'Call notification sent' });
  });

  // Accept an incoming call
  socket.on('call:accept', (data) => {
    const { callerId, callerSocketId, roomId } = data;
    const accepter = connectedUsers.get(socket.id);

    // Notify the caller that the call was accepted
    const targetSocketId = callerSocketId || userSocketMap.get(callerId);
    if (targetSocketId) {
      io.to(targetSocketId).emit('call:accepted', {
        acceptedBy: accepter?.userId,
        acceptedByName: accepter?.userName,
        acceptedBySocketId: socket.id,
        roomId,
      });
      console.log(`✅ Call accepted: ${accepter?.userName} accepted call from ${callerId}`);
    }
  });

  // Reject an incoming call
  socket.on('call:reject', (data) => {
    const { callerId, callerSocketId, roomId } = data;
    const rejecter = connectedUsers.get(socket.id);

    const targetSocketId = callerSocketId || userSocketMap.get(callerId);
    if (targetSocketId) {
      io.to(targetSocketId).emit('call:rejected', {
        rejectedBy: rejecter?.userId,
        rejectedByName: rejecter?.userName,
        roomId,
      });
      console.log(`❌ Call rejected: ${rejecter?.userName} rejected call from ${callerId}`);
    }
  });

  // Cancel an outgoing call (caller hangs up before answer)
  socket.on('call:cancel', (data) => {
    const { targetUserId, roomId } = data;
    const canceller = connectedUsers.get(socket.id);

    const targetSocketId = userSocketMap.get(targetUserId);
    if (targetSocketId) {
      io.to(targetSocketId).emit('call:cancelled', {
        cancelledBy: canceller?.userId,
        cancelledByName: canceller?.userName,
        roomId,
      });
      console.log(`🚫 Call cancelled: ${canceller?.userName} cancelled call to ${targetUserId}`);
    }
  });

  // End an active call — notify everyone else in the room
  socket.on('call:end', (data) => {
    const { roomId } = data;
    const ender = connectedUsers.get(socket.id);

    console.log(`📴 Call ended by: ${ender?.userName} in room ${roomId}`);

    // Broadcast to all other sockets in the room
    if (roomId) {
      socket.to(roomId).emit('call:ended', {
        endedBy: ender?.userId,
        endedByName: ender?.userName,
        roomId,
      });
    }
  });

  // Create room
  socket.on('room:create', (data, callback) => {
    const { roomName } = data;
    const roomId = roomName || `room-${Date.now()}`;
    const user = connectedUsers.get(socket.id);
    
    videoRooms.set(roomId, {
      participants: [{ ...user, socketId: socket.id }],
      createdAt: new Date(),
      hostSocketId: socket.id
    });
    
    socket.join(roomId);
    console.log(`🏠 Room created: ${roomId} by ${user?.userName}`);
    
    if (callback) callback({ success: true, roomId, roomName: roomId });
    // Also emit event for clients waiting on it
    socket.emit('room:created', { success: true, roomId, roomName: roomId });
  });

  // Join room
  socket.on('room:join', (data, callback) => {
    const { roomId } = data;
    const user = connectedUsers.get(socket.id);
    
    if (!videoRooms.has(roomId)) {
      // Create room if it doesn't exist
      videoRooms.set(roomId, {
        participants: [],
        createdAt: new Date()
      });
    }
    
    const room = videoRooms.get(roomId);
    room.participants.push({ ...user, socketId: socket.id });
    socket.join(roomId);
    
    // Notify others in room
    socket.to(roomId).emit('room:participantJoined', {
      participant: { ...user, socketId: socket.id },
      allParticipants: room.participants
    });
    
    console.log(`👤 ${user?.userName} joined room: ${roomId}`);
    
    const response = { 
      success: true, 
      roomId, 
      participants: room.participants
    };
    
    if (callback) callback(response);
    // Also emit event for clients waiting on it
    socket.emit('room:joined', response);
  });

  // Leave room
  socket.on('room:leave', (data) => {
    const { roomId } = data;
    const user = connectedUsers.get(socket.id);
    
    if (videoRooms.has(roomId)) {
      const room = videoRooms.get(roomId);
      room.participants = room.participants.filter(p => p.socketId !== socket.id);
      
      // Notify others
      socket.to(roomId).emit('room:participantLeft', {
        participant: { ...user, socketId: socket.id },
        allParticipants: room.participants
      });
      
      // Clean up empty rooms
      if (room.participants.length === 0) {
        videoRooms.delete(roomId);
        console.log(`🗑️ Room deleted: ${roomId}`);
      }
    }
    
    socket.leave(roomId);
    console.log(`👋 ${user?.userName} left room: ${roomId}`);
  });

  // WebRTC Signaling: Offer
  socket.on('webrtc:offer', (data) => {
    const { roomId, to, offer } = data;
    console.log(`📤 Offer from ${socket.id} to ${to}`);
    io.to(to).emit('webrtc:offer', {
      from: socket.id,
      offer
    });
  });

  // WebRTC Signaling: Answer
  socket.on('webrtc:answer', (data) => {
    const { roomId, to, answer } = data;
    console.log(`📥 Answer from ${socket.id} to ${to}`);
    io.to(to).emit('webrtc:answer', {
      from: socket.id,
      answer
    });
  });

  // WebRTC Signaling: ICE Candidate
  socket.on('webrtc:ice-candidate', (data) => {
    const { roomId, to, candidate } = data;
    io.to(to).emit('webrtc:ice-candidate', {
      from: socket.id,
      candidate
    });
  });

  // Handle disconnect
  socket.on('disconnect', () => {
    const user = connectedUsers.get(socket.id);
    console.log(`❌ Socket disconnected: ${socket.id} (${user?.userName || 'unknown'})`);
    
    // Clean up from all rooms
    videoRooms.forEach((room, roomId) => {
      const wasInRoom = room.participants.some(p => p.socketId === socket.id);
      if (wasInRoom) {
        room.participants = room.participants.filter(p => p.socketId !== socket.id);
        
        // Notify others
        io.to(roomId).emit('room:participantLeft', {
          participant: { ...user, socketId: socket.id },
          allParticipants: room.participants
        });
        
        // Clean up empty rooms
        if (room.participants.length === 0) {
          videoRooms.delete(roomId);
        }
      }
    });
    
    connectedUsers.delete(socket.id);
    // Clean up reverse lookup
    if (user?.userId) {
      userSocketMap.delete(user.userId);
    }
  });
});

// API endpoint to create room (HTTP)
app.post('/api/rooms', (req, res) => {
  const { userId, userName, roomName } = req.body;
  const roomId = roomName || `room-${Date.now()}`;
  
  videoRooms.set(roomId, {
    participants: [],
    createdAt: new Date()
  });
  
  res.json({ success: true, roomId, roomName: roomId });
});

// API endpoint to get room info
app.get('/api/rooms/:roomId', (req, res) => {
  const { roomId } = req.params;
  const room = videoRooms.get(roomId);
  
  if (!room) {
    return res.status(404).json({ success: false, error: 'Room not found' });
  }
  
  res.json({ success: true, roomId, participants: room.participants });
});

// ── Serve built frontend in production ──────────────────────────────────────
const distPath = path.join(process.cwd(), 'dist');
if (fs.existsSync(distPath)) {
  app.use(express.static(distPath));
  // SPA catch-all: serve index.html for any non-API route
  app.use((req, res, next) => {
    if (req.method !== 'GET') return next();
    if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) return next();
    res.sendFile(path.join(distPath, 'index.html'));
  });
  console.log('📂 Serving static frontend from /dist');
}

/**
 * Session reminders (step 3.6): every 15 minutes (REMINDER_CRON, "off" to disable) send the
 * 24-hour and 1-hour reminders that are due, as in-app notifications plus email when SMTP is set.
 */
let reminderTask = null;
if (reminders.remindersEnabled() && adminApisAvailable()) {
  reminderTask = cron.schedule(reminders.REMINDER_CRON, async () => {
    try {
      await reminders.runReminders();
    } catch (err) {
      console.error('[reminders] run failed:', err.message);
    }
  }, { name: 'session-reminders', noOverlap: true });
}

httpServer.listen(PORT, () => {
  console.log(`🚀 Server running on http://localhost:${PORT}`);
  console.log('📡 WebRTC Signaling Server ready (Socket.IO)');
  console.log('Available endpoints:');
  console.log('  POST /api/twilio/token - Generate video call token');
  console.log('  POST /api/twilio/rooms - List active rooms');
  console.log('  GET /api/twilio/rooms/:roomSid/participants - List room participants');
  console.log('  POST /api/emotion/text - Emotion + risk for one message (proxy to the emotion service)');
  console.log('  GET /api/counsellors/free-this-week - Free sessions per counsellor, next 7 days');
  console.log('  GET /api/counsellors/:id/slots, POST /api/appointments[/:id/cancel|/:id/reschedule|/:id/review] - Slot booking, ratings');
  console.log(reminderTask ? `⏰ Session reminders: cron "${reminders.REMINDER_CRON}", ${reminders.describeEmail()}` : '⏰ Session reminders: off (REMINDER_CRON=off or no Admin SDK credentials)');
  console.log('  GET|PUT /api/clients/:patientId/record - Client record for their counsellor');
  console.log('  POST /api/auth/register - Set the caller\'s role claim (patient | doctor)');
  console.log('  POST /api/ai/chat - AI companion reply (Gemini, server-side)');
  console.log('  POST /api/handoff - Talk to a human: counsellor, earliest slot, alert');
  console.log('  GET/POST /api/admin/* - Platform admin panel (admins only, step 5.3)');
  console.log('  GET/POST /api/org/* - Institution admin view (org admins only, step 5.4)');
  console.log('  POST /api/ai/analyze - Session summary (Gemini, server-side)');
  console.log('  POST /api/hf/chat - Hugging Face Router (OpenAI-compatible) chat completions');
  console.log(`🔐 ${describeAuth()}; all /api routes and sockets require a Firebase ID token`);
  console.log(ALLOWED_ORIGINS.length ? `🌐 ALLOWED_ORIGINS: ${ALLOWED_ORIGINS.join(', ')} (+ localhost)` : '🌐 CORS: localhost only (set ALLOWED_ORIGINS for production)');
  console.log(isGeminiConfigured() ? '🤖 Gemini: configured' : '⚠️  Gemini: GEMINI_API_KEY not set — /api/ai/* will return 503');
  describeEmotionService().then((line) => console.log(line));
});

/**
 * POST /api/emotion/text  (step 2.3: proxy to the emotion service)
 * Body: { text: string }
 * Response: { success, emotions, top, risk, keywords_hit, risk_reason, provider, model,
 *             latency_ms, model_error, candidates }   (candidates = emotions, old field name)
 * 400 bad text, 503 EMOTION_UNAVAILABLE when the service is down or slow.
 *
 * Step 2.4, counsellor chat: Body { chatId, messageId } instead of text. The server reads the
 * caller's own message, scores it and saves { emotion, emotionScore, risk, keywords_hit,
 * riskReason, scoredAt } on it, plus a record in userProfiles/{uid}/emotionScores.
 * Response: { success, saved: true, alreadyScored, emotion, emotionScore, risk, keywords_hit, risk_reason,
 *             rolling_risk, crisis }   (step 2.5: crisis = this message is high risk; the
 *             patient's counsellor gets an alerts/{id} doc)
 * 404 NOT_FOUND unless it's the caller's message, 503 SCORING_UNAVAILABLE without admin access.
 */
const isDocId = (v) => typeof v === 'string' && v.length > 0 && v.length <= 200 && !v.includes('/');

const scoreStoredMessage = async (req, res) => {
  const { chatId, messageId } = req.body;
  if (!isDocId(chatId) || !isDocId(messageId)) {
    return res.status(400).json({ success: false, code: 'INVALID_REQUEST', error: 'chatId and messageId must be document ids' });
  }
  try {
    const { fields, alreadyScored, rolling } = await scoreChatMessage(req.user.uid, chatId, messageId);
    return res.json({ success: true, saved: true, alreadyScored, ...fields, risk_reason: fields.riskReason,
      rolling_risk: rolling, crisis: fields.risk === 'high' });
  } catch (err) {
    if (err instanceof ScoreError || err instanceof EmotionServiceError) {
      if (err.status >= 500) console.warn('emotion scoring:', err.message);
      return res.status(err.status).json({ success: false, code: err.code, error: err.message });
    }
    console.error('Error scoring chat message:', err?.message || err);
    return res.status(500).json({ success: false, code: 'EMOTION_FAILED', error: 'Emotion analysis failed' });
  }
};

app.post('/api/emotion/text', async (req, res) => {
  if (req.body?.chatId !== undefined || req.body?.messageId !== undefined) return scoreStoredMessage(req, res);
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  if (!text) return res.status(400).json({ success: false, code: 'INVALID_TEXT', error: 'text is required' });
  if (text.length > MAX_TEXT_CHARS) {
    return res.status(400).json({ success: false, code: 'INVALID_TEXT', error: `text is longer than ${MAX_TEXT_CHARS} characters` });
  }
  try {
    const result = await analyzeText(text);
    return res.json({ success: true, ...result, candidates: result.emotions });
  } catch (err) {
    if (err instanceof EmotionServiceError) {
      if (err.status !== 400) console.warn('emotion service:', err.message);
      return res.status(err.status).json({ success: false, code: err.code, error: err.message });
    }
    console.error('Error in /api/emotion/text:', err?.message || err);
    return res.status(500).json({ success: false, code: 'EMOTION_FAILED', error: 'Emotion analysis failed' });
  }
});

/**
 * GET /api/counsellors/free-this-week  (step 3.4)
 * Free-slot counts per counsellor for the next 7 days (availability minus booked sessions),
 * for the "Available this week" filter. Only counts leave the server, never appointments.
 * Response: { success, from, to, counts: { [doctorId]: number } }
 */
const requireAdminApis = (res) => {
  if (adminApisAvailable()) return true;
  res.status(503).json({ success: false, code: 'BOOKING_UNAVAILABLE', error: 'Booking service is not configured on the server' });
  return false;
};

// Step 5.3: platform-admin routes. The role claim is verified in requireAuth; this refuses
// everyone else before any admin logic runs.
const requireAdmin = (req, res, next) => {
  if (!requireAdminApis(res)) return undefined;
  if (req.user.role !== 'admin') return res.status(403).json({ success: false, code: 'ADMIN_ONLY', error: 'Admins only' });
  return next();
};
const sendAdminError = (res, err, what) => {
  if (err instanceof RoleError) return res.status(err.status).json({ success: false, code: err.code, error: err.message, ...err.extra });
  console.error(`${what} failed:`, err?.message || err);
  return res.status(500).json({ success: false, error: `${what} failed. Please try again.` });
};
const asBool = (v) => v === true || v === 'true' || v === 1 || v === '1';

/**
 * Platform admin API (step 5.3). All under requireAdmin.
 *   GET  /api/admin/overview                       analytics (totals + weekly counts)
 *   GET  /api/admin/counsellors/pending            pending counsellors + credential paths
 *   POST /api/admin/counsellors/:uid/decision      { approve: bool }
 *   GET  /api/admin/users?role=&orgId=&search=      users (merges Auth disabled flag)
 *   POST /api/admin/users/:uid/role                 { role }
 *   POST /api/admin/users/:uid/disabled            { disabled: bool }
 *   GET  /api/admin/bookings                        recent bookings (all orgs)
 *   GET  /api/admin/reviews                         reviews (for moderation)
 *   POST /api/admin/reviews/:id/hide                hide a review and correct the average
 */
// Step 5.4: institution-admin routes, for role 'org_admin', scoped to their own org.
const requireOrgAdmin = (req, res, next) => {
  if (!requireAdminApis(res)) return undefined;
  if (req.user.role !== 'org_admin') return res.status(403).json({ success: false, code: 'ORG_ADMIN_ONLY', error: 'Institution admins only' });
  return next();
};
app.get('/api/org/overview', requireOrgAdmin, async (req, res) => {
  try { return res.json({ success: true, ...(await orgAdmin.orgOverview(req.user)) }); }
  catch (err) { return sendAdminError(res, err, 'Loading your organisation'); }
});
app.get('/api/org/counsellors', requireOrgAdmin, async (req, res) => {
  try { return res.json({ success: true, counsellors: await orgAdmin.orgCounsellors(req.user) }); }
  catch (err) { return sendAdminError(res, err, 'Loading counsellors'); }
});
app.post('/api/org/counsellors/:uid/decision', requireOrgAdmin, async (req, res) => {
  if (!isDocId(req.params.uid)) return res.status(400).json({ success: false, code: 'INVALID_REQUEST', error: 'Bad user id' });
  try { return res.json({ success: true, ...(await orgAdmin.decideOrgCounsellor(req.user, req.params.uid, asBool(req.body?.approve))) }); }
  catch (err) { return sendAdminError(res, err, 'Updating the counsellor'); }
});
app.get('/api/org/invites', requireOrgAdmin, async (req, res) => {
  try { return res.json({ success: true, invites: await orgAdmin.listOrgInvites(req.user) }); }
  catch (err) { return sendAdminError(res, err, 'Loading invite codes'); }
});
app.post('/api/org/invites', requireOrgAdmin, async (req, res) => {
  const maxUses = Number(req.body?.maxUses) || 0;
  const days = req.body?.days !== undefined ? Number(req.body.days) : 30;
  try { return res.json({ success: true, ...(await orgAdmin.createOrgInvite(req.user, { maxUses, days })) }); }
  catch (err) { return sendAdminError(res, err, 'Creating an invite code'); }
});

/**
 * Data export and deletion (step 5.6). Any signed-in user, on their own account only.
 *   GET    /api/me/export   download all of the caller's data as JSON
 *   DELETE /api/me          delete the caller's Auth user and Firestore data
 */
app.get('/api/me/export', async (req, res) => {
  if (!requireAdminApis(res)) return undefined;
  try {
    const data = await account.exportUserData(req.user.uid);
    res.setHeader('Content-Disposition', 'attachment; filename="trucare-my-data.json"');
    return res.json(data);
  } catch (err) {
    console.error('Data export failed:', err?.message || err);
    return res.status(500).json({ success: false, error: 'Could not export your data. Please try again.' });
  }
});
app.delete('/api/me', async (req, res) => {
  if (!requireAdminApis(res)) return undefined;
  try {
    const summary = await account.deleteUserAccount(req.user.uid);
    return res.json({ success: true, deleted: summary });
  } catch (err) {
    console.error('Account deletion failed:', err?.message || err);
    return res.status(500).json({ success: false, error: 'Could not delete your account. Please try again.' });
  }
});

app.get('/api/admin/overview', requireAdmin, async (req, res) => {
  try { return res.json({ success: true, ...(await admin.analytics({ weeks: 8 })) }); }
  catch (err) { return sendAdminError(res, err, 'Loading analytics'); }
});
app.get('/api/admin/counsellors/pending', requireAdmin, async (req, res) => {
  try { return res.json({ success: true, counsellors: await admin.listPendingCounsellors() }); }
  catch (err) { return sendAdminError(res, err, 'Loading pending counsellors'); }
});
app.post('/api/admin/counsellors/:uid/decision', requireAdmin, async (req, res) => {
  if (!isDocId(req.params.uid)) return res.status(400).json({ success: false, code: 'INVALID_REQUEST', error: 'Bad user id' });
  try { return res.json({ success: true, ...(await admin.decideCounsellor(req.user, req.params.uid, asBool(req.body?.approve))) }); }
  catch (err) { return sendAdminError(res, err, 'Updating the counsellor'); }
});
app.get('/api/admin/users', requireAdmin, async (req, res) => {
  try { return res.json({ success: true, users: await admin.listUsers({ role: req.query.role || null, orgId: req.query.orgId !== undefined ? (req.query.orgId || null) : undefined, search: req.query.search || null }) }); }
  catch (err) { return sendAdminError(res, err, 'Loading users'); }
});
app.post('/api/admin/users/:uid/role', requireAdmin, async (req, res) => {
  if (!isDocId(req.params.uid)) return res.status(400).json({ success: false, code: 'INVALID_REQUEST', error: 'Bad user id' });
  try { return res.json({ success: true, ...(await admin.changeUserRole(req.user, req.params.uid, req.body?.role)) }); }
  catch (err) { return sendAdminError(res, err, 'Changing the role'); }
});
app.post('/api/admin/users/:uid/disabled', requireAdmin, async (req, res) => {
  if (!isDocId(req.params.uid)) return res.status(400).json({ success: false, code: 'INVALID_REQUEST', error: 'Bad user id' });
  try { return res.json({ success: true, ...(await admin.setUserDisabled(req.user, req.params.uid, asBool(req.body?.disabled))) }); }
  catch (err) { return sendAdminError(res, err, 'Updating the account'); }
});
app.get('/api/admin/bookings', requireAdmin, async (req, res) => {
  try { return res.json({ success: true, bookings: await admin.listBookings({}) }); }
  catch (err) { return sendAdminError(res, err, 'Loading bookings'); }
});
app.get('/api/admin/reviews', requireAdmin, async (req, res) => {
  try { return res.json({ success: true, reviews: await admin.listReviews({}) }); }
  catch (err) { return sendAdminError(res, err, 'Loading reviews'); }
});
app.post('/api/admin/reviews/:id/hide', requireAdmin, async (req, res) => {
  if (!isDocId(req.params.id)) return res.status(400).json({ success: false, code: 'INVALID_REQUEST', error: 'Bad review id' });
  try { return res.json({ success: true, ...(await admin.hideReview(req.user, req.params.id)) }); }
  catch (err) { return sendAdminError(res, err, 'Hiding the review'); }
});

app.get('/api/counsellors/free-this-week', async (req, res) => {
  if (!requireAdminApis(res)) return;
  try {
    const result = await booking.freeSlotCounts(7, new Date(), req.user.orgId);
    return res.json({ success: true, ...result });
  } catch (err) {
    console.error('free-this-week failed:', err?.message || err);
    return res.status(500).json({ success: false, error: 'Could not load availability' });
  }
});

/**
 * Slot booking (step 3.5). Bookings go through the server only (firestore.rules refuse client
 * creates); a transaction on slotLocks/{doctorId}_{startMs} makes double booking impossible.
 *   GET  /api/counsellors/:doctorId/slots?days=14  -> { slots: [{ start, end, date, time }], sessionLength, hasAvailability }
 *   POST /api/appointments                         { doctorId, start, reason? } -> { appointment }
 *   POST /api/appointments/:id/cancel              (patient, > 12 h before)
 *   POST /api/appointments/:id/reschedule          { start } (patient, > 12 h before)
 * Errors: { code } 400 INVALID_REQUEST, 403 NOT_PATIENT | EMAIL_NOT_VERIFIED, 404 NOT_FOUND |
 * DOCTOR_NOT_FOUND, 409 SLOT_TAKEN | SLOT_UNAVAILABLE | TOO_LATE | NOT_CHANGEABLE.
 */
const sendBookingError = (res, err, what) => {
  if (err instanceof appointments.BookingError) return res.status(err.status).json({ success: false, code: err.code, error: err.message });
  console.error(`${what} failed:`, err?.message || err);
  return res.status(500).json({ success: false, error: `${what} failed. Please try again.` });
};

app.get('/api/counsellors/:doctorId/slots', async (req, res) => {
  if (!requireAdminApis(res)) return;
  if (!isDocId(req.params.doctorId)) return res.status(400).json({ success: false, code: 'INVALID_REQUEST', error: 'Bad counsellor id' });
  try {
    const result = await appointments.listSlots(req.params.doctorId, Number(req.query.days) || 14, req.user);
    return res.json({ success: true, ...result });
  } catch (err) {
    return sendBookingError(res, err, 'Loading slots');
  }
});

app.post('/api/appointments', async (req, res) => {
  if (!requireAdminApis(res)) return;
  const { doctorId, start, reason } = req.body || {};
  if (!isDocId(doctorId) || typeof start !== 'string') return res.status(400).json({ success: false, code: 'INVALID_REQUEST', error: 'doctorId and start are required' });
  try {
    const appointment = await appointments.bookSlot(req.user, { doctorId, start, reason });
    return res.status(201).json({ success: true, appointment });
  } catch (err) {
    return sendBookingError(res, err, 'Booking');
  }
});

app.post('/api/appointments/:id/cancel', async (req, res) => {
  if (!requireAdminApis(res)) return;
  if (!isDocId(req.params.id)) return res.status(400).json({ success: false, code: 'INVALID_REQUEST', error: 'Bad appointment id' });
  try {
    return res.json({ success: true, appointment: await appointments.cancelAppointment(req.user, req.params.id) });
  } catch (err) {
    return sendBookingError(res, err, 'Cancelling');
  }
});

app.post('/api/appointments/:id/reschedule', async (req, res) => {
  if (!requireAdminApis(res)) return;
  const { start } = req.body || {};
  if (!isDocId(req.params.id) || typeof start !== 'string') return res.status(400).json({ success: false, code: 'INVALID_REQUEST', error: 'start is required' });
  try {
    return res.json({ success: true, appointment: await appointments.rescheduleAppointment(req.user, req.params.id, start) });
  } catch (err) {
    return sendBookingError(res, err, 'Rescheduling');
  }
});

/**
 * POST /api/appointments/:id/review   { rating: 1-5, comment? } (step 3.7)
 * The patient rates a Completed session once; the counsellor's average on their profile updates
 * in the same transaction. -> { review: { appointmentId, rating, doctorRating, ratingCount } }
 */
app.post('/api/appointments/:id/review', async (req, res) => {
  if (!requireAdminApis(res)) return;
  if (!isDocId(req.params.id)) return res.status(400).json({ success: false, code: 'INVALID_REQUEST', error: 'Invalid appointment' });
  try {
    return res.status(201).json({ success: true, review: await reviews.submitReview(req.user, req.params.id, req.body) });
  } catch (err) {
    return sendBookingError(res, err, 'Rating');
  }
});

/**
 * Client record (step 3.9), for the counsellor's own client only (appointment or chat with them):
 *   GET /api/clients/:patientId/record  -> { record: { patient, tests, moods, alerts, sessions, goals, safetyPlan } }
 *   PUT /api/clients/:patientId/record  { goals?, safetyPlan? } -> { saved }
 */
app.get('/api/clients/:patientId/record', async (req, res) => {
  if (!requireAdminApis(res)) return;
  if (!isDocId(req.params.patientId)) return res.status(400).json({ success: false, code: 'INVALID_REQUEST', error: 'Invalid client' });
  try {
    return res.json({ success: true, record: await clients.getClientRecord(req.user, req.params.patientId) });
  } catch (err) {
    return sendBookingError(res, err, 'Loading the client record');
  }
});

app.put('/api/clients/:patientId/record', async (req, res) => {
  if (!requireAdminApis(res)) return;
  if (!isDocId(req.params.patientId)) return res.status(400).json({ success: false, code: 'INVALID_REQUEST', error: 'Invalid client' });
  try {
    return res.json({ success: true, saved: await clients.saveClientRecord(req.user, req.params.patientId, req.body) });
  } catch (err) {
    return sendBookingError(res, err, 'Saving the client record');
  }
});

/**
 * POST /api/ai/chat
 * Body: { messages: [{ role: 'user'|'assistant', content }], options?: { skipEmotionAnalysis }, chatId? }
 * Companion reply from Gemini (server/ai.js). Risk comes from the emotion service (step 2.4):
 * response adds risk (low|medium|high|null), risk_source (emotion_service|gemini_fallback|null),
 * emotion_top, keywords_hit, crisis, score_saved, rolling_risk (step 2.5; a high-risk message also
 * raises an alert for the user's counsellor).
 * Step 4.6: with a chatId, the user's latest message and the reply are saved to
 * userProfiles/{uid}/aiChats/{chatId}/messages (server-only writes); response adds chatId, history_saved.
 */
const MAX_AI_MESSAGES = 60;
const MAX_AI_CHARS = 4000;

const validateChatMessages = (messages) => {
  if (!Array.isArray(messages) || messages.length === 0) return 'messages array is required';
  if (messages.length > MAX_AI_MESSAGES) return `at most ${MAX_AI_MESSAGES} messages per request`;
  for (const m of messages) {
    if (!m || typeof m.content !== 'string' || !['user', 'assistant'].includes(m.role)) {
      return 'each message needs role (user|assistant) and string content';
    }
    if (m.content.length > MAX_AI_CHARS) return `message content over ${MAX_AI_CHARS} characters`;
  }
  return null;
};

const sendAiError = (res, error) => {
  if (error instanceof GeminiError) {
    return res.status(error.status).json({ success: false, error: error.message });
  }
  console.error('AI route error:', error);
  return res.status(500).json({ success: false, error: 'AI request failed' });
};

app.post('/api/ai/chat', async (req, res) => {
  const { messages, options = {}, chatId = null } = req.body || {};
  const problem = validateChatMessages(messages);
  if (problem) return res.status(400).json({ success: false, error: problem });
  if (chatId !== null && !isChatId(chatId)) return res.status(400).json({ success: false, error: 'invalid chatId' });
  if (!isGeminiConfigured()) return res.status(503).json({ success: false, error: 'AI is not configured on the server (GEMINI_API_KEY missing)' });
  try {
    // Step 2.4: RoBERTa scores the user's latest message alongside the Gemini call and the
    // score is saved (no text); its risk, not Gemini's, decides the crisis reply.
    const skip = Boolean(options.skipEmotionAnalysis);
    const last = messages[messages.length - 1];
    const lastText = last.role === 'user' ? last.content.trim() : '';
    const scoring = !skip && lastText ? scoreAiMessage(req.user.uid, lastText) : Promise.resolve(null);
    const result = await chatWithCompanion(
      messages.map((m) => ({ role: m.role, content: m.content })),
      { skipEmotionAnalysis: skip, riskCheck: scoring }
    );
    // Step 4.6: keep the conversation. A failed save never costs the user their reply.
    let history_saved = false;
    if (chatId && lastText && typeof result.response === 'string' && adminApisAvailable()) {
      try {
        await saveExchange(req.user.uid, chatId, { userText: lastText, reply: result.response, crisis: Boolean(result.crisis) });
        history_saved = true;
      } catch (err) {
        console.error('Could not save AI chat history:', err?.message || err);
      }
    }
    return res.json({ success: true, ...result, chatId, history_saved });
  } catch (error) {
    return sendAiError(res, error);
  }
});

/**
 * POST /api/handoff  (step 4.7)
 * Body: { reason: 'button'|'crisis', chatId? }
 * Patients only. Returns { counsellor, earliestSlot, hasAvailability, alert, notified } and raises
 * (or adds to) an alert for the patient's counsellor, or for admins when there is none.
 */
app.post('/api/handoff', async (req, res) => {
  if (!requireAdminApis(res)) return;
  if (req.user.role !== 'patient') return res.status(403).json({ success: false, code: 'NOT_PATIENT', error: 'Only patients can ask for a handoff' });
  const { reason, chatId = null } = req.body || {};
  if (!HANDOFF_REASONS.includes(reason)) return res.status(400).json({ success: false, code: 'INVALID_REQUEST', error: 'reason must be button or crisis' });
  if (chatId !== null && !isChatId(chatId)) return res.status(400).json({ success: false, code: 'INVALID_REQUEST', error: 'invalid chatId' });
  try {
    return res.json({ success: true, ...(await startHandoff(req.user, { reason, chatId })) });
  } catch (err) {
    console.error('Handoff failed:', err?.message || err);
    return res.status(500).json({ success: false, error: 'Could not reach the care team. Please call a helpline.' });
  }
});

/**
 * POST /api/ai/analyze
 * Body: { messages: [{ senderRole: 'doctor'|'patient', text }] }
 * Whole-session clinical summary for the counsellor's record.
 */
app.post('/api/ai/analyze', async (req, res) => {
  const { messages } = req.body || {};
  if (!Array.isArray(messages) || messages.length === 0) return res.status(400).json({ success: false, error: 'messages array is required' });
  if (messages.length > 500) return res.status(400).json({ success: false, error: 'at most 500 messages per request' });
  if (!messages.every((m) => m && typeof m.text === 'string')) return res.status(400).json({ success: false, error: 'each message needs string text' });
  if (!isGeminiConfigured()) return res.status(503).json({ success: false, error: 'AI is not configured on the server (GEMINI_API_KEY missing)' });
  try {
    const analysis = await analyzeChatSession(messages.map((m) => ({ senderRole: m.senderRole, text: m.text })));
    return res.json({ success: true, analysis });
  } catch (error) {
    return sendAiError(res, error);
  }
});

/**
 * POST /api/hf/chat
 * Body: { model: string, messages: Array<{role, content}>, options? }
 * Proxies to Hugging Face Router (OpenAI-compatible) chat completions endpoint.
 */
app.post('/api/hf/chat', async (req, res) => {
  try {
    if (!HF_TOKEN) {
      return res.status(500).json({ success: false, error: 'Missing HF_TOKEN or HUGGINGFACE_API_KEY' });
    }

    const { model = 'moonshotai/Kimi-K2-Instruct-0905', messages = [], ...rest } = req.body || {};
    if (!Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({ success: false, error: 'messages array is required' });
    }

    const resp = await fetch('https://router.huggingface.co/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${HF_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ model, messages, ...rest }),
    });

    const data = await resp.json();
    if (!resp.ok) {
      return res.status(resp.status).json({ success: false, error: data?.error || 'HF Router request failed', raw: data });
    }
    return res.json({ success: true, ...data });
  } catch (error) {
    console.error('Error in /api/hf/chat:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

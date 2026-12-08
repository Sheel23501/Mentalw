import React, { useState, useRef, useEffect } from 'react';
import { FiSend, FiX, FiMessageCircle, FiMic, FiMicOff, FiVolume2, FiVolumeX, FiPlus } from 'react-icons/fi';
import { BsRobot } from 'react-icons/bs';
import { FaHeart } from 'react-icons/fa';
import { getGeminiResponse, resetConversationTracking } from '../../services/gemini';
import { useVoiceAssistant } from '../../utils/useVoiceAssistant';
import CrisisBanner from './CrisisBanner.jsx';
import { useAuth } from '../../contexts/AuthContext';
import { loadLatestChat, newChatId } from '../../services/aiChats';
import { updateUserProfile } from '../../services/firestore';
import HandoffPanel from './HandoffPanel.jsx';

// Step 4.6: shown at the top of the chat at all times
const AI_LABEL = 'You are talking to an AI, not a counsellor';
// Messages sent per request (the server accepts up to 60); older ones stay in the saved history
const CONTEXT_MESSAGES = 40;
const greeting = () => ({
  id: 'greeting',
  role: 'assistant',
  content: "Hey! I'm so glad you're here 💛 Whatever's on your mind — big or small — I want to hear it. How are you doing today? Like, how are you REALLY doing?",
  timestamp: new Date(),
});

// Helper to get emoji for emotion
const getEmotionEmoji = (emotion) => {
  const emojiMap = {
    happy: '😊', sad: '😢', angry: '😠', fear: '😨',
    surprised: '😲', neutral: '😐', disgust: '🤢', unknown: '❓',
    stressed: '😰', anxious: '😟', overwhelmed: '😩', lonely: '😔',
    hopeless: '😞', exhausted: '🥱', grateful: '🙏', hopeful: '🌟',
    confused: '🤔', frustrated: '😤',
    // go_emotions labels from the emotion service (step 2.4)
    sadness: '😢', joy: '😊', anger: '😠', nervousness: '😟', grief: '😞', remorse: '😔',
    disappointment: '😞', embarrassment: '😳', caring: '🤗', love: '❤️', gratitude: '🙏',
    optimism: '🌟', relief: '😌', excitement: '🤩', amusement: '😄', admiration: '👏',
    approval: '👍', disapproval: '👎', annoyance: '😒', curiosity: '🤔', confusion: '🤔',
    desire: '✨', pride: '😌', realization: '💡', surprise: '😲',
  };
  return emojiMap[emotion?.toLowerCase()] || '🎭';
};

const AITherapistChat = ({ autoOpen = false }) => {
  const { currentUser } = useAuth();
  const uid = currentUser?.uid;
  const [messages, setMessages] = useState(() => [greeting()]);
  // Step 4.6: the conversation is saved by the server under this id and reloaded on refresh
  const [chatId, setChatId] = useState(null);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyNotice, setHistoryNotice] = useState('');
  const [inputMessage, setInputMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isOpen, setIsOpen] = useState(autoOpen);
  const [error, setError] = useState(null);
  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);
  
  // New: Track AI-detected emotion from text
  const [textEmotion, setTextEmotion] = useState(null);
  // Risk of the latest message from the emotion service (step 2.4): 'low' | 'medium' | 'high'
  const [riskLevel, setRiskLevel] = useState(null);
  // Crisis banner with helplines when a message is high risk (step 2.5)
  const [showCrisis, setShowCrisis] = useState(false);
  // Talk-to-a-human panel (step 4.7): null, or why it opened ('button' | 'crisis'); count re-keys it
  const [handoff, setHandoff] = useState(null);
  const [handoffCount, setHandoffCount] = useState(0);
  const openHandoff = (why) => { setHandoff(why); setHandoffCount((n) => n + 1); };
  const [currentTip, setCurrentTip] = useState(null);

  // Step 5.5: consent for AI emotion & risk analysis. null = not decided yet (ask before the
  // first message); true = analyse (crisis detection on); false = reply only, no analysis.
  // Mirrors userProfiles.aiAnalysisConsent; the settings tab has the off switch.
  const [aiConsent, setAiConsent] = useState(
    currentUser?.aiAnalysisConsent === undefined ? null : currentUser.aiAnalysisConsent
  );
  const [savingConsent, setSavingConsent] = useState(false);
  const decideConsent = async (allow) => {
    setAiConsent(allow);
    if (!uid) return;
    setSavingConsent(true);
    try {
      await updateUserProfile(uid, { aiAnalysisConsent: allow, aiAnalysisConsentAt: new Date().toISOString() });
    } catch (err) {
      console.error('Could not save AI analysis consent:', err?.message || err);
    } finally {
      setSavingConsent(false);
    }
  };

  // Voice assistant hook
  const {
    isSpeaking,
    isListening,
    transcript,
    interimTranscript,
    voiceEnabled,
    canSpeak,
    canListen,
    speak,
    stopSpeaking,
    startListening,
    stopListening,
    setVoiceEnabled,
    clearTranscript,
  } = useVoiceAssistant();

  // Reload the most recent conversation (step 4.6)
  useEffect(() => {
    if (!uid) return undefined;
    let cancelled = false;
    setHistoryLoading(true);
    loadLatestChat(uid)
      .then((chat) => {
        if (cancelled) return;
        if (chat && chat.messages.length) {
          setChatId(chat.chatId);
          setMessages([greeting(), ...chat.messages]);
          const lastReply = [...chat.messages].reverse().find((m) => m.role === 'assistant');
          if (lastReply?.crisis) setShowCrisis(true);
        } else {
          setChatId(newChatId());
        }
      })
      .catch((err) => {
        console.error('Could not load AI chat history:', err.code || err.message);
        if (!cancelled) {
          setChatId(newChatId());
          setHistoryNotice('Your earlier conversation could not be loaded.');
        }
      })
      .finally(() => { if (!cancelled) setHistoryLoading(false); });
    return () => { cancelled = true; };
  }, [uid]);

  const startNewChat = () => {
    if (isSpeaking) stopSpeaking();
    resetConversationTracking();
    setChatId(newChatId());
    setMessages([greeting()]);
    setShowCrisis(false);
    setTextEmotion(null);
    setRiskLevel(null);
    setCurrentTip(null);
    setError(null);
    setHistoryNotice('');
    setInputMessage('');
  };

  // Auto-scroll to bottom when new messages arrive
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // Speak AI responses when voice is enabled
  useEffect(() => {
    if (voiceEnabled && messages.length > 0) {
      const lastMessage = messages[messages.length - 1];
      if (lastMessage.role === 'assistant' && !lastMessage.isError) {
        speak(lastMessage.content);
      }
    }
  }, [messages, voiceEnabled, speak]);

  // Handle voice transcript - set as input when user stops speaking
  useEffect(() => {
    if (transcript && !isListening) {
      setInputMessage(transcript);
      clearTranscript();
    }
  }, [transcript, isListening, clearTranscript]);

  // Focus input when chat opens
  useEffect(() => {
    if (isOpen && inputRef.current) {
      inputRef.current.focus();
    }
  }, [isOpen]);

  const handleSendMessage = async (e) => {
    e.preventDefault();
    
    if (!inputMessage.trim() || isLoading || historyLoading) return;

    const userMessage = {
      id: Date.now(),
      role: 'user',
      content: inputMessage.trim(),
      timestamp: new Date()
    };

    // Add user message to chat
    setMessages(prev => [...prev, userMessage]);
    setInputMessage('');
    setIsLoading(true);
    setError(null);

    try {
      // Prepare conversation history for API
      const conversationHistory = [...messages, userMessage]
        .filter(msg => !msg.isError)
        .slice(-CONTEXT_MESSAGES)
        .map(msg => ({
          role: msg.role,
          content: msg.content
        }));

      // Get AI response; when the user has turned analysis off (5.5) the server skips emotion
      // scoring and crisis detection. The server saves the exchange under chatId (4.6).
      const result = await getGeminiResponse(conversationHistory, { skipEmotionAnalysis: aiConsent === false }, chatId);
      if (typeof result === 'object' && chatId) {
        setHistoryNotice(result.history_saved === false ? 'This conversation is not being saved right now.' : '');
      }
      
      // Handle both old string format and new object format
      const aiResponseText = typeof result === 'string' ? result : result.response;
      const emotion = typeof result === 'object' ? (result.emotion_top?.label || result.emotion) : null;
      const tip = typeof result === 'object' ? result.tip : null;
      const escalated = typeof result === 'object' ? result.escalated : false;
      const risk = typeof result === 'object' ? result.risk : null;

      // Emotion and risk come from the emotion service (Gemini only if it was down)
      if (emotion && emotion !== 'Unknown') {
        setTextEmotion(emotion);
      }
      if (risk) {
        setRiskLevel(risk);
      }
      if (typeof result === 'object' && result.crisis) {
        setShowCrisis(true);
        if (!handoff) openHandoff('crisis'); // step 4.7: offer a person straight away
      }
      if (tip) {
        setCurrentTip(tip);
      }

      // Add AI response to chat
      const assistantMessage = {
        id: Date.now() + 1,
        role: 'assistant',
        content: aiResponseText,
        timestamp: new Date(),
        emotion: emotion,
        escalated: escalated,
      };

      setMessages(prev => [...prev, assistantMessage]);
    } catch (err) {
      console.error('Error getting AI response:', err);
      setError('Sorry, I encountered an error. Please try again.');
      
      // Add error message to chat
      const errorMessage = {
        id: Date.now() + 1,
        role: 'assistant',
        content: "I apologize, but I'm having trouble connecting right now. Please try again in a moment.",
        timestamp: new Date(),
        isError: true
      };
      setMessages(prev => [...prev, errorMessage]);
    } finally {
      setIsLoading(false);
    }
  };

  const formatTime = (date) => {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  const quickPrompts = [
    "I'm feeling anxious",
    "I need someone to talk to",
    "Help me manage stress",
    "I'm feeling overwhelmed"
  ];

  const handleQuickPrompt = (prompt) => {
    setInputMessage(prompt);
    if (inputRef.current) {
      inputRef.current.focus();
    }
  };

  if (!isOpen) {
    return (
      <div className="bg-white rounded-2xl shadow-lg p-6 border border-green-100">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 bg-gradient-to-br from-green-400 to-green-600 rounded-full flex items-center justify-center">
              <BsRobot className="w-6 h-6 text-white" />
            </div>
            <div>
              <h2 className="text-xl font-semibold text-gray-900">AI Companion</h2>
              <p className="text-sm text-gray-500">24/7 Emotional Support</p>
            </div>
          </div>
        </div>
        
        <p className="mb-3 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs font-semibold text-amber-800" data-testid="ai-label">
          {AI_LABEL}.
        </p>
        <p className="text-gray-600 mb-4 text-sm">
          Chat with our AI companion for immediate emotional support. It is not a counsellor
          and not an emergency service. Available anytime you need someone to talk to.
        </p>

        <button
          onClick={() => setIsOpen(true)}
          className="w-full bg-gradient-to-r from-green-500 to-green-600 text-white py-3 px-6 rounded-xl font-semibold hover:from-green-600 hover:to-green-700 transition-all duration-200 flex items-center justify-center gap-2 shadow-md"
        >
          <FiMessageCircle className="w-5 h-5" />
          {messages.length > 1 ? 'Continue Conversation' : 'Start Conversation'}
        </button>
      </div>
    );
  }

  return (
    <div className="relative bg-white rounded-2xl shadow-xl border border-green-100 flex flex-col h-[600px] overflow-hidden">
      {handoff && <HandoffPanel key={handoffCount} reason={handoff} chatId={chatId} onClose={() => setHandoff(null)} />}

      {/* Step 5.5: ask consent for AI analysis before the first message */}
      {aiConsent === null && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-white/95 px-6" data-testid="ai-consent-gate">
          <div className="max-w-sm text-center">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-green-100">
              <BsRobot className="h-6 w-6 text-green-600" />
            </div>
            <h3 className="mb-2 text-lg font-semibold text-gray-900">Before we start</h3>
            <p className="mb-4 text-sm text-gray-600">
              TruCare can analyse your messages for emotion and risk so it can offer the right support
              and reach out if you&apos;re in crisis. Your messages aren&apos;t stored for this analysis — only
              the result. You can turn this off any time in Settings.
            </p>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => decideConsent(true)}
                disabled={savingConsent}
                data-testid="ai-consent-allow"
                className="w-full rounded-xl bg-gradient-to-r from-green-500 to-green-600 py-3 text-sm font-semibold text-white hover:from-green-600 hover:to-green-700 disabled:opacity-50"
              >
                Allow analysis
              </button>
              <button
                type="button"
                onClick={() => decideConsent(false)}
                disabled={savingConsent}
                data-testid="ai-consent-decline"
                className="w-full rounded-xl border border-gray-200 bg-white py-3 text-sm font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-50"
              >
                Chat without analysis
              </button>
            </div>
            <p className="mt-3 text-[11px] text-gray-400">
              Either way you can talk to the AI companion. This is not an emergency service.
            </p>
          </div>
        </div>
      )}
      {/* Header */}
      <div className="bg-gradient-to-r from-green-500 to-green-600 text-white px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-white/20 rounded-full flex items-center justify-center">
            <BsRobot className="w-5 h-5 text-white" />
          </div>
          <div>
            <h3 className="text-lg font-semibold">AI Companion</h3>
            <p className="text-xs text-green-100">Online • Always here for you</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {/* Voice Status Indicator */}
          {isSpeaking && (
            <div className="flex items-center gap-1 bg-blue-400/30 px-2 py-1 rounded-lg animate-pulse">
              <FiVolume2 className="w-3 h-3" />
              <span className="text-xs">Speaking...</span>
            </div>
          )}
          {isListening && (
            <div className="flex items-center gap-1 bg-red-400/30 px-2 py-1 rounded-lg animate-pulse">
              <FiMic className="w-3 h-3" />
              <span className="text-xs">Listening...</span>
            </div>
          )}
          {/* Text-based Emotion Display (AI detected) */}
          {textEmotion && (
            <div className="flex items-center gap-1 bg-purple-400/30 px-2 py-1 rounded-lg" title="Detected from your messages">
              <FaHeart className="w-3 h-3" />
              <span className="text-xs">{getEmotionEmoji(textEmotion)} {textEmotion}</span>
            </div>
          )}
          {/* Risk Indicator (emotion service, step 2.4) */}
          {riskLevel && (
            <div className={`flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium ${
              riskLevel === 'high' ? 'bg-red-400/40 animate-pulse' :
              riskLevel === 'medium' ? 'bg-yellow-400/30' :
              'bg-green-400/20'
            }`} title="Risk of your latest message">
              <span>{riskLevel === 'high' ? '🔴' : riskLevel === 'medium' ? '🟡' : '🟢'}</span>
              <span>Risk: {riskLevel.charAt(0).toUpperCase() + riskLevel.slice(1)}</span>
            </div>
          )}
          {/* Voice Toggle */}
          {canSpeak && (
            <button
              onClick={() => {
                if (isSpeaking) stopSpeaking();
                setVoiceEnabled(!voiceEnabled);
              }}
              className={`${voiceEnabled ? 'bg-blue-400 text-white' : 'bg-white/20 text-white'} hover:bg-white/30 p-2 rounded-full transition`}
              title={voiceEnabled ? 'Disable Voice Output' : 'Enable Voice Output'}
            >
              {voiceEnabled ? <FiVolume2 className="w-4 h-4" /> : <FiVolumeX className="w-4 h-4" />}
            </button>
          )}
          <button
            type="button"
            onClick={startNewChat}
            disabled={isLoading || historyLoading || messages.length <= 1}
            className="flex items-center gap-1 bg-white/20 hover:bg-white/30 px-2.5 py-1.5 rounded-full text-xs font-medium transition disabled:opacity-50"
            title="Start a new conversation (this one stays saved)"
          >
            <FiPlus className="w-3.5 h-3.5" /> New chat
          </button>
          <button
            onClick={() => {
              setIsOpen(false);
              resetConversationTracking(); // Reset escalation when closing
            }}
            className="text-white hover:text-green-100 transition-colors p-1"
            aria-label="Minimize chat"
          >
            <FiX size={24} />
          </button>
        </div>
      </div>

      {/* Step 4.6: always say who the user is talking to */}
      <div role="note" data-testid="ai-label" className="px-4 py-2 bg-amber-50 border-b border-amber-200 text-center">
        <p className="text-xs font-semibold text-amber-800">
          {AI_LABEL}.{' '}
          <button type="button" onClick={() => openHandoff('button')} className="ml-1 rounded-full bg-amber-600 px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-amber-700">
            Talk to a person
          </button>
        </p>
        <p className="text-[11px] text-amber-700">It can get things wrong and cannot help in an emergency.{historyNotice ? ` ${historyNotice}` : ' Your conversation is saved so you can come back to it; only you can see it.'}</p>
      </div>

      {/* Messages Area */}
      <div className="flex-1 overflow-y-auto px-4 py-6 bg-gradient-to-b from-green-50/30 to-white space-y-4">
        {historyLoading && (
          <p className="text-center text-xs text-gray-400">Loading your conversation...</p>
        )}
        {messages.map((message) => (
          <div
            key={message.id}
            data-role={message.role}
            className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'} animate-fadeIn`}
          >
            <div
              className={`max-w-[75%] rounded-2xl px-4 py-3 ${
                message.role === 'user'
                  ? 'bg-gradient-to-r from-green-500 to-green-600 text-white rounded-br-sm'
                  : message.isError
                  ? 'bg-red-50 text-red-700 border border-red-200 rounded-bl-sm'
                  : 'bg-white text-gray-800 border border-green-100 shadow-sm rounded-bl-sm'
              }`}
            >
              <p className="text-sm leading-relaxed whitespace-pre-wrap break-words">
                {message.content}
              </p>
              <span
                className={`text-xs mt-1 block ${
                  message.role === 'user' ? 'text-green-100' : 'text-gray-400'
                }`}
              >
                {formatTime(message.timestamp)}
              </span>
            </div>
          </div>
        ))}

        {/* Typing Indicator */}
        {isLoading && (
          <div className="flex justify-start animate-fadeIn">
            <div className="bg-white text-gray-800 border border-green-100 shadow-sm rounded-2xl rounded-bl-sm px-4 py-3">
              <div className="flex space-x-2">
                <div className="w-2 h-2 bg-green-400 rounded-full animate-bounce" />
                <div className="w-2 h-2 bg-green-400 rounded-full animate-bounce delay-100" />
                <div className="w-2 h-2 bg-green-400 rounded-full animate-bounce delay-200" />
              </div>
            </div>
          </div>
        )}

        {/* Error Message */}
        {error && (
          <div className="flex justify-center">
            <div className="bg-red-50 text-red-600 text-sm px-4 py-2 rounded-lg border border-red-200">
              {error}
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Quick Prompts */}
      {messages.length <= 1 && (
        <div className="px-4 py-3 bg-green-50/50 border-t border-green-100">
          <p className="text-xs text-gray-600 mb-2 font-medium">Quick prompts:</p>
          <div className="flex flex-wrap gap-2">
            {quickPrompts.map((prompt, index) => (
              <button
                key={index}
                onClick={() => handleQuickPrompt(prompt)}
                className="text-xs bg-white text-green-700 px-3 py-1.5 rounded-full border border-green-200 hover:bg-green-50 transition-colors"
              >
                {prompt}
              </button>
            ))}
          </div>
        </div>
      )}

      {showCrisis && <CrisisBanner onClose={() => setShowCrisis(false)} />}

      {/* Current Wellness Tip */}
      {currentTip && messages.length > 1 && (
        <div className="px-4 py-2 bg-gradient-to-r from-purple-50 to-green-50 border-t border-purple-100">
          <div className="flex items-start gap-2">
            <span className="text-lg">💡</span>
            <div>
              <p className="text-xs font-medium text-purple-700">Wellness Tip</p>
              <p className="text-xs text-gray-600">{currentTip}</p>
            </div>
          </div>
        </div>
      )}

      {/* Input Area */}
      <form onSubmit={handleSendMessage} className="px-4 py-4 bg-white border-t border-green-100">
        {/* Voice Input Transcript Display */}
        {(isListening || interimTranscript) && (
          <div className="mb-2 p-2 bg-red-50 border border-red-200 rounded-lg">
            <div className="flex items-center gap-2 text-sm text-red-700">
              <FiMic className="w-4 h-4 animate-pulse" />
              <span>{interimTranscript || 'Listening...'}</span>
            </div>
          </div>
        )}
        <div className="flex gap-2">
          {/* Microphone Button */}
          {canListen && (
            <button
              type="button"
              onClick={isListening ? stopListening : startListening}
              disabled={isLoading || isSpeaking}
              className={`${isListening ? 'bg-red-500 hover:bg-red-600 animate-pulse' : 'bg-gray-100 hover:bg-gray-200 text-gray-600'} p-3 rounded-full transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center ${isListening ? 'text-white' : ''}`}
              aria-label={isListening ? 'Stop listening' : 'Start voice input'}
              title={isListening ? 'Stop listening' : 'Speak your message'}
            >
              {isListening ? <FiMicOff size={18} /> : <FiMic size={18} />}
            </button>
          )}
          <input
            ref={inputRef}
            type="text"
            value={inputMessage}
            onChange={(e) => setInputMessage(e.target.value)}
            placeholder={isListening ? "Listening..." : "Type or speak your message..."}
            className="flex-1 border border-green-200 rounded-full px-4 py-3 focus:outline-none focus:ring-2 focus:ring-green-400 focus:border-transparent text-sm bg-green-50/30"
            disabled={isLoading || isListening}
          />
          <button
            type="submit"
            disabled={!inputMessage.trim() || isLoading}
            className="bg-gradient-to-r from-green-500 to-green-600 text-white px-6 py-3 rounded-full hover:from-green-600 hover:to-green-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-md flex items-center justify-center"
            aria-label="Send message"
          >
            <FiSend size={18} />
          </button>
        </div>
        {/* Voice Mode Hint */}
        {voiceEnabled && (
          <p className="text-xs text-center text-green-600 mt-2">
            🔊 Voice mode enabled - AI will speak responses
          </p>
        )}
      </form>
    </div>
  );
};

export default AITherapistChat;

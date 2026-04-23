/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Send, 
  Mic, 
  MicOff, 
  User as UserIcon, 
  Bot, 
  Sparkles, 
  GraduationCap, 
  Map, 
  History, 
  ChevronRight,
  Loader2,
  Volume2,
  VolumeX,
  X,
  ExternalLink,
  Target,
  LogOut,
  LogIn,
  Crown,
  Lock,
  SmartphoneNfc,
  Building2,
  Wallet,
  CheckCircle2,
  CreditCard
} from 'lucide-react';
import { chatStream } from './services/geminiService';
import { SpeechRecognitionService, textToSpeech } from './services/voiceService';
import { auth, signInWithGoogle, logout, saveChatSession, getLastSession, getUserProfile, createUserProfile, upgradeToPro, getGoals, saveGoal } from './services/firebaseService';
import { onAuthStateChanged, User } from 'firebase/auth';

const FREE_MESSAGE_LIMIT = 15;

interface GoalData {
  goalId: string;
  title: string;
  smart: {
    specific: string;
    measurable: string;
    achievable: string;
    relevant: string;
    timeBound: string;
  };
  progress: number;
  status: 'pending' | 'in-progress' | 'completed';
}

interface RoadmapData {
  title: string;
  months: {
    month: number;
    focus: string;
    tasks: string[];
    resources: { label: string; url: string }[];
  }[];
}

interface RIASECData {
  scores: {
    Realistic: number;
    Investigative: number;
    Artistic: number;
    Social: number;
    Enterprising: number;
    Conventional: number;
  };
  summary: string;
}

interface Message {
  role: 'user' | 'model';
  content: string;
  roadmap?: RoadmapData;
  riasec?: RIASECData;
  goal?: GoalData;
  timestamp?: string;
}

const WELCOME_MESSAGE: Message = { 
  role: 'model', 
  content: "Assalam-o-Alaikum! Main hoon Mustaqbil AI. Main aap ka 'Bara Bhai' aur mentor hoon. Career ko le kar koi confusion? Tension mat lo, mil kar solve karenge. Batayein, aap ka dimaag logic mein zyada tez hai ya creativity mein?",
  timestamp: new Date().toISOString()
};

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [isPro, setIsPro] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);
  const [sessionId, setSessionId] = useState<string>(`session_${Date.now()}`);
  const [messages, setMessages] = useState<Message[]>([WELCOME_MESSAGE]);
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [isVoiceEnabled, setIsVoiceEnabled] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [showRoadmap, setShowRoadmap] = useState<RoadmapData | null>(null);
  const [showRiasec, setShowRiasec] = useState<RIASECData | null>(null);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [goals, setGoals] = useState<GoalData[]>([]);
  const [showGoals, setShowGoals] = useState(false);
  const [activeTab, setActiveTab] = useState<'chat' | 'goals'>('chat');
  
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const sttRef = useRef<SpeechRecognitionService | null>(null);

  useEffect(() => {
    sttRef.current = new SpeechRecognitionService();
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (currentUser) {
        // Pre-create or fetch profile
        let profile = await getUserProfile(currentUser.uid);
        if (!profile) {
          await createUserProfile(currentUser);
          profile = { isPro: false };
        }
        setIsPro(profile?.isPro || false);
        setUser(currentUser);

        // Load history
        const lastSession = await getLastSession(currentUser.uid);
        if (lastSession && lastSession.messages) {
          setMessages(lastSession.messages);
          setSessionId(lastSession.sessionId);
        } else {
          setMessages([WELCOME_MESSAGE]);
        }

        // Load Goals
        const userGoals = await getGoals(currentUser.uid);
        setGoals(userGoals as GoalData[]);
      } else {
        setUser(null);
        setIsPro(false);
        setMessages([WELCOME_MESSAGE]);
        setSessionId(`session_${Date.now()}`);
      }
      setAuthLoading(false);
    });
    return () => unsubscribe();
  }, []);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // Persist messages to Firestore
  useEffect(() => {
    if (user && messages.length > 0 && !isTyping) {
      saveChatSession(user.uid, sessionId, messages);
    }
  }, [messages, user, sessionId, isTyping]);

  const toggleListening = () => {
    if (isListening) {
      sttRef.current?.stop();
      setIsListening(false);
    } else {
      setIsListening(true);
      sttRef.current?.start(
        (text) => {
          setInput(text);
          setIsListening(false);
        },
        (err) => {
          console.error(err);
          setIsListening(false);
        }
      );
    }
  };

  const handleSend = async (overrideInput?: string) => {
    const textToSend = overrideInput || input;
    if (!textToSend.trim() || isTyping) return;

    // Freemium Limit Check
    if (!isPro && messages.length > FREE_MESSAGE_LIMIT) {
      setShowUpgradeModal(true);
      return;
    }

    const userMessage: Message = { role: 'user', content: textToSend, timestamp: new Date().toISOString() };
    const updatedMessagesWithUser = [...messages, userMessage];
    setMessages(updatedMessagesWithUser);
    setInput('');
    setIsTyping(true);

    try {
      const responseStream = await chatStream([...messages, userMessage]);
      let fullResponse = "";
      
      setMessages(prev => [...prev, { role: 'model', content: '', timestamp: new Date().toISOString() }]);

      for await (const chunk of responseStream) {
        fullResponse += chunk.text;
        setMessages(prev => {
          const last = prev[prev.length - 1];
          if (last.role === 'model') {
            return [...prev.slice(0, -1), { role: 'model', content: fullResponse, timestamp: last.timestamp }];
          }
          return prev;
        });
      }

      // Check for roadmap JSON (logic remains same)
      const roadmapMatch = fullResponse.match(/```roadmap-json\n([\s\S]*?)\n```/);
      let parsedRoadmap: RoadmapData | undefined;
      if (roadmapMatch) {
         if (!isPro) {
            // Intercept for free users
            setMessages(prev => [...prev.slice(0, -1), { role: 'model', content: "Mafi chahta hoon! Roadmaps sirf Pro users ke liye available hain. Abhi upgrade karein aur apna Career Architect plan unlock karein. ✨", timestamp: new Date().toISOString() }]);
            setShowUpgradeModal(true);
            setIsTyping(false);
            return;
         }
         try { parsedRoadmap = JSON.parse(roadmapMatch[1]); } catch(e) {}
      }

      // Check for RIASEC JSON (logic remains same)
      const riasecMatch = fullResponse.match(/```riasec-json\n([\s\S]*?)\n```/);
      let parsedRiasec: RIASECData | undefined;
      if (riasecMatch) {
        if (!isPro) {
           setMessages(prev => [...prev.slice(0, -1), { role: 'model', content: "Wah! Hum ne aap ki personality ka model tayyar kar liya hai, lekin is visualization ko dekhne ke liye Pro account zaroori hai. Upgrade karein aur apne results dekhein!", timestamp: new Date().toISOString() }]);
           setShowUpgradeModal(true);
           setIsTyping(false);
           return;
        }
        try { parsedRiasec = JSON.parse(riasecMatch[1]); } catch(e) {}
      }

      // Check for Goal JSON
      const goalMatch = fullResponse.match(/```goal-json\n([\s\S]*?)\n```/);
      let parsedGoal: GoalData | undefined;
      if (goalMatch) {
         if (!isPro) {
            setMessages(prev => [...prev.slice(0, -1), { role: 'model', content: "Aap ka SMART goal track karne ke liye Pro account zaroori hai. Upgrade karein aur apna progress monitor karein!", timestamp: new Date().toISOString() }]);
            setShowUpgradeModal(true);
            setIsTyping(false);
            return;
         }
         try { 
           parsedGoal = JSON.parse(goalMatch[1]);
           if (user && parsedGoal) {
             saveGoal(user.uid, parsedGoal);
             setGoals(prev => {
                const existingIndex = prev.findIndex(g => g.goalId === parsedGoal?.goalId);
                if (existingIndex >= 0) {
                  const newGoals = [...prev];
                  newGoals[existingIndex] = parsedGoal!;
                  return newGoals;
                }
                return [parsedGoal!, ...prev];
             });
           }
         } catch(e) {
           console.error("Goal parsing error", e);
         }
      }

      setMessages(prev => {
        const last = prev[prev.length - 1];
        const updated = { ...last, roadmap: parsedRoadmap, riasec: parsedRiasec, goal: parsedGoal };
        if (parsedRoadmap) setShowRoadmap(parsedRoadmap);
        if (parsedRiasec) setShowRiasec(parsedRiasec);
        return [...prev.slice(0, -1), updated];
      });

      // Voice Output
      if (isVoiceEnabled) {
        const cleanText = fullResponse
          .replace(/```roadmap-json[\s\S]*?```/g, '')
          .replace(/```riasec-json[\s\S]*?```/g, '')
          .trim();
        const audioUrl = await textToSpeech(cleanText);
        if (audioUrl) {
          const audio = new Audio(audioUrl);
          audio.play();
        }
      }
    } catch (error) {
      console.error(error);
      setMessages(prev => [...prev, { role: 'model', content: "Mafi chahta hoon, lagta hai koi technical masla aa gaya hai. Dobara try karein?", timestamp: new Date().toISOString() }]);
    } finally {
      setIsTyping(false);
    }
  };

  const triggerAnalysis = () => {
    if (!isPro) {
      setShowUpgradeModal(true);
      return;
    }
    handleSend("Mujhe meri career personality analysis (RIASEC) design kar ke do. Main ne aap ke tamam sawalon ke jawab de diye hain.");
  };

  const confirmUpgrade = async () => {
    if (user) {
      await upgradeToPro(user.uid);
      setIsPro(true);
      setShowUpgradeModal(false);
    }
  };

  if (authLoading) {
    return (
      <div className="h-screen bg-sleek-bg flex items-center justify-center">
        <Loader2 className="w-8 h-8 text-sleek-accent animate-spin" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="h-screen bg-sleek-bg flex items-center justify-center p-6">
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="max-w-md w-full bg-white rounded-2xl shadow-2xl border border-sleek-border p-10 text-center"
        >
          <div className="w-16 h-16 bg-sleek-black text-white rounded-2xl flex items-center justify-center mx-auto mb-8 shadow-xl">
             <GraduationCap size={32} />
          </div>
          <h1 className="text-2xl font-bold text-sleek-black mb-2">Mustaqbil AI</h1>
          <p className="text-sleek-secondary text-sm mb-10">Sign in to start your personalized career journey with your mentor AI.</p>
          
          <button 
            onClick={signInWithGoogle}
            className="w-full flex items-center justify-center gap-3 py-4 border border-sleek-border rounded-xl font-bold text-sleek-black hover:bg-sleek-bg transition-all active:scale-95 shadow-sm"
          >
            <img src="https://www.google.com/favicon.ico" className="w-5 h-5" alt="Google" />
            Continue with Google
          </button>
          
          <p className="mt-8 text-[11px] text-sleek-slate uppercase tracking-widest font-bold">Secure Career Mentorship 2026</p>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-sleek-bg overflow-hidden font-sans">
      {/* Sidebar */}
      <aside className="hidden lg:flex w-[260px] flex-col bg-sleek-black text-white shrink-0 z-20">
        <div className="p-8 font-bold text-xl tracking-tight border-b border-white/10 flex items-center gap-3">
          <GraduationCap className="text-sleek-accent" size={24} />
          MUSTAQBIL
        </div>

        <nav className="flex-1 py-6 space-y-1">
          <SidebarLink 
            icon={<History size={18} />} 
            label="Overview" 
            active={activeTab === 'chat'} 
            onClick={() => setActiveTab('chat')}
          />
          <SidebarLink icon={<Map size={18} />} label="Roadmaps" locked={!isPro} />
          <SidebarLink 
            icon={<Target size={18} />} 
            label="Career Goals" 
            locked={!isPro} 
            active={activeTab === 'goals'}
            onClick={() => setActiveTab('goals')}
          />
          <SidebarLink icon={<Sparkles size={18} />} label="Market Pulse" locked={!isPro} />
        </nav>

        {!isPro && (
          <div className="p-4 mx-4 mb-4 rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 shadow-lg border border-amber-300/30">
            <div className="flex items-center gap-2 mb-2">
              <Crown className="text-white" size={16} />
              <span className="text-[10px] font-bold uppercase tracking-wider text-white">Upgrade to Pro</span>
            </div>
            <p className="text-[11px] text-white/90 mb-4 leading-tight font-medium">Unlock RIASEC analysis, 12-month roadmaps & unlimited messages.</p>
            <button 
              onClick={() => setShowUpgradeModal(true)}
              className="w-full py-2 bg-white text-amber-600 text-[11px] font-bold rounded-lg hover:shadow-xl transition-all active:scale-95"
            >
              Get Pro for Rs. 999
            </button>
          </div>
        )}

        <div className="p-4 mx-4 mb-4 rounded-xl bg-sleek-accent/10 border border-sleek-accent/20">
           <p className="text-[10px] uppercase font-bold text-sleek-accent mb-2 tracking-wider">Quick Action</p>
           <button 
             onClick={triggerAnalysis}
             disabled={(messages.length < 10 && !isPro) || isTyping}
             className="w-full py-2 bg-sleek-accent text-white text-[11px] font-bold rounded-lg disabled:opacity-30 disabled:grayscale transition-all active:scale-95 flex items-center justify-center gap-2"
           >
             <Sparkles size={12} /> {isPro ? 'Deep Personality Analysis' : 'Unlock Analysis (Pro)'}
           </button>
           {!isPro && (
             <div className="mt-2 flex justify-between items-center px-1">
                <p className="text-[9px] text-sleek-slate italic">Remaining Free: {Math.max(0, FREE_MESSAGE_LIMIT - (messages.length - 1))}</p>
                <div className="w-12 h-1 bg-gray-200 rounded-full overflow-hidden">
                   <div 
                    className="h-full bg-sleek-accent" 
                    style={{ width: `${Math.min(100, ((messages.length - 1) / FREE_MESSAGE_LIMIT) * 100)}%` }}
                   />
                </div>
             </div>
           )}
        </div>

        <div className="p-8 border-t border-white/10 space-y-6">
          <button 
            onClick={logout}
            className="flex items-center gap-3 text-sm text-sleek-slate hover:text-white transition-all w-full"
          >
            <LogOut size={18} /> Sign Out
          </button>
          <div className="text-[12px] text-sleek-secondary">
            v1.0.4 Production
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="h-[72px] bg-white border-b border-sleek-border flex items-center justify-between px-6 lg:px-10 z-10 shrink-0">
          <div className="flex items-center gap-4">
            <div className="lg:hidden flex items-center gap-2">
              <GraduationCap className="text-sleek-accent w-6 h-6" />
              <span className="font-bold text-sleek-black">Mustaqbil</span>
            </div>
            <div className="hidden lg:flex items-center gap-2 bg-sleek-muted px-4 py-1.5 rounded-lg border border-sleek-border">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
              <span className="text-[11px] font-semibold text-sleek-secondary uppercase">Gemini Neural Active</span>
            </div>
          </div>
          
          <div className="flex items-center gap-4">
             <div className="text-right hidden sm:block">
               <div className="text-sm font-bold text-sleek-black">{user.displayName}</div>
               <div className="text-[11px] text-sleek-secondary uppercase tracking-wider font-medium">Bara Bhai Profile</div>
             </div>
             {user.photoURL ? (
               <img src={user.photoURL} className="w-9 h-9 rounded-full border border-sleek-border shadow-sm" alt="Profile" />
             ) : (
               <div className="w-9 h-9 rounded-full bg-sleek-accent text-white flex items-center justify-center font-bold text-sm shadow-sm">
                  {user.displayName?.[0] || 'U'}
               </div>
             )}
             <button onClick={logout} className="lg:hidden p-2 text-sleek-secondary"><LogOut size={20} /></button>
          </div>
        </header>

        {/* Content Body based on Active Tab */}
        <div className="flex-1 overflow-hidden flex flex-col relative">
          <AnimatePresence mode="wait">
            {activeTab === 'chat' ? (
              <motion.div 
                key="chat"
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 10 }}
                className="flex-1 flex flex-col overflow-hidden"
              >
                {/* Chat Body */}
                <div className="flex-1 overflow-y-auto p-4 lg:p-10 space-y-8 bg-sleek-bg">
                  <div className="max-w-4xl mx-auto">
                    <AnimatePresence initial={false}>
                      {messages.map((m, i) => (
                        <motion.div
                          key={i}
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          className={`flex gap-3 md:gap-5 mb-8 ${m.role === 'user' ? 'flex-row-reverse' : ''}`}
                        >
                          <div className={`w-8 h-8 md:w-11 md:h-11 rounded-full flex items-center justify-center shrink-0 border shadow-sm ${
                            m.role === 'user' 
                            ? 'bg-slate-50 border-sleek-border text-sleek-black' 
                            : 'bg-sleek-black text-white'
                          }`}>
                            {m.role === 'user' ? <UserIcon size={16} /> : <Bot size={18} />}
                          </div>
                          
                          <div className={`max-w-[90%] md:max-w-[75%] space-y-2 ${m.role === 'user' ? 'items-end' : 'items-start'} flex flex-col`}>
                            <div className={`p-4 md:p-5 rounded-2xl text-[14px] leading-relaxed shadow-sm ${
                              m.role === 'user' 
                              ? 'bg-sleek-accent text-white rounded-tr-none' 
                              : 'bg-white text-sleek-ink border border-sleek-border rounded-tl-none font-medium'
                            }`}>
                              <div className="whitespace-pre-wrap">
                                {m.content
                                  .replace(/```roadmap-json[\s\S]*?```/g, '')
                                  .replace(/```riasec-json[\s\S]*?```/g, '')
                                  .replace(/```goal-json[\s\S]*?```/g, '')
                                  .trim()}
                              </div>
                            </div>
                            {m.riasec && (
                              <button 
                                onClick={() => setShowRiasec(m.riasec!)}
                                className="mt-2 text-xs font-bold text-emerald-600 hover:scale-105 transition-all flex items-center gap-1.5 bg-emerald-50 px-4 py-2 rounded-full border border-emerald-100 shadow-sm"
                              >
                                <Target size={14} /> View Personality Profile
                              </button>
                            )}
                            {m.roadmap && (
                              <button 
                                onClick={() => setShowRoadmap(m.roadmap!)}
                                className="mt-2 text-xs font-bold text-sleek-accent hover:scale-105 transition-all flex items-center gap-1.5 bg-blue-50 px-4 py-2 rounded-full border border-blue-100 shadow-sm"
                              >
                                <Map size={14} /> Explore 12-Month Roadmap
                              </button>
                            )}
                            {m.goal && (
                               <div className="mt-2 p-4 bg-white border border-sleek-border rounded-2xl shadow-sm w-full max-w-[300px]">
                                  <div className="flex items-center gap-2 mb-2">
                                     <Target className="text-sleek-accent" size={16} />
                                     <span className="text-xs font-bold text-sleek-black uppercase tracking-wider">New Goal Set</span>
                                  </div>
                                  <h4 className="text-sm font-bold text-sleek-ink truncate">{m.goal.title}</h4>
                                  <button 
                                    onClick={() => setActiveTab('goals')}
                                    className="mt-3 w-full py-1.5 text-[10px] font-bold bg-sleek-muted text-sleek-secondary rounded-lg hover:bg-sleek-accent hover:text-white transition-all uppercase tracking-widest"
                                  >
                                    View in Dashboard
                                  </button>
                               </div>
                            )}
                          </div>
                        </motion.div>
                      ))}
                    </AnimatePresence>
                    {isTyping && (
                      <div className="flex gap-4">
                        <div className="w-11 h-11 rounded-full bg-sleek-black text-white flex items-center justify-center shrink-0">
                          <Bot size={18} className="animate-pulse" />
                        </div>
                        <div className="p-4 bg-white border border-sleek-border rounded-2xl rounded-tl-none flex items-center gap-3 shadow-sm">
                          <Loader2 className="w-4 h-4 text-sleek-accent animate-spin" />
                          <span className="text-[11px] font-bold text-sleek-secondary uppercase tracking-widest">Mentor is thinking...</span>
                        </div>
                      </div>
                    )}
                    <div ref={messagesEndRef} />
                  </div>
                </div>

                {/* Input Area (Only in Chat Tab) */}
                <div className="p-6 lg:p-10 bg-white border-t border-sleek-border z-10 shrink-0 shadow-[0_-10px_40px_rgba(0,0,0,0.02)]">
                  <div className="max-w-4xl mx-auto">
                    <div className="relative group bg-white p-2 rounded-2xl border-2 border-sleek-border/40 focus-within:border-sleek-accent transition-all flex items-end shadow-sm">
                      <div className="p-3 text-sleek-slate">
                        <UserIcon size={24} />
                      </div>
                      <textarea 
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            handleSend();
                          }
                        }}
                        placeholder="Talk to your 'Bara Bhai' mentor..."
                        className="flex-1 bg-transparent border-none focus:ring-0 text-[15px] font-medium text-sleek-ink py-4 resize-none max-h-40 placeholder:text-sleek-slate"
                        rows={1}
                      />
                      <div className="flex gap-2 p-1">
                        <button 
                          onClick={toggleListening}
                          className={`p-3 rounded-xl transition-all ${isListening ? 'bg-red-500 text-white shadow-lg shadow-red-200' : 'text-sleek-secondary hover:text-sleek-accent hover:bg-blue-50'}`}
                        >
                          {isListening ? <MicOff size={22} /> : <Mic size={22} />}
                        </button>
                        <button 
                          onClick={() => handleSend()}
                          disabled={!input.trim() || isTyping}
                          className="bg-sleek-accent text-white p-3 rounded-xl disabled:opacity-40 shadow-xl hover:translate-y-[-2px] hover:shadow-blue-200 transition-all active:translate-y-0"
                        >
                          <Send size={22} />
                        </button>
                      </div>
                    </div>
                    <div className="flex justify-between items-center px-2 mt-4 text-[10px] text-sleek-secondary font-bold uppercase tracking-[0.1em]">
                      <span>Mustaqbil AI Mentor Platform</span>
                      <span>v1.0.4 • 2026 Stable</span>
                    </div>
                  </div>
                </div>
              </motion.div>
            ) : (
              <motion.div 
                key="goals"
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                className="flex-1 overflow-y-auto p-4 lg:p-10 bg-sleek-bg"
              >
                <div className="max-w-5xl mx-auto space-y-10 pb-20">
                   <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                      <div>
                         <h2 className="text-3xl font-bold text-sleek-black tracking-tight">Your Career Goals</h2>
                         <p className="text-sleek-secondary mt-1 font-medium italic">"Bara Bhai" is tracking your progress. Updates automatically.</p>
                      </div>
                      <button 
                        onClick={() => setActiveTab('chat')}
                        className="bg-sleek-black text-white px-6 py-3 rounded-2xl font-bold text-xs uppercase tracking-widest shadow-xl hover:translate-y-[-2px] transition-all"
                      >
                         Define New SMART Goal
                      </button>
                   </div>

                   <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                      {goals.length > 0 ? goals.map((goal, idx) => (
                        <div key={idx} className="bg-white rounded-[32px] border border-sleek-border shadow-sm p-8 flex flex-col hover:border-sleek-accent/40 transition-all group">
                           <div className="flex items-start justify-between mb-8">
                              <div className="p-4 bg-sleek-muted rounded-2xl group-hover:bg-sleek-accent/10 transition-colors">
                                 <Target className="text-sleek-accent" size={24} />
                              </div>
                              <div className={`px-4 py-1 rounded-full text-[10px] font-bold uppercase tracking-widest border ${
                                goal.status === 'completed' ? 'bg-emerald-50 text-emerald-600 border-emerald-100' : 
                                goal.status === 'in-progress' ? 'bg-blue-50 text-blue-600 border-blue-100' : 
                                'bg-slate-50 text-slate-500 border-slate-100'
                              }`}>
                                 {goal.status}
                              </div>
                           </div>

                           <h3 className="text-xl font-bold text-sleek-ink mb-2">{goal.title}</h3>
                           
                           <div className="mt-6 space-y-6 flex-1">
                              <div>
                                 <div className="flex justify-between items-end mb-2">
                                    <span className="text-[11px] font-bold text-sleek-secondary uppercase tracking-widest">Progress</span>
                                    <span className="text-sm font-black text-sleek-accent">{goal.progress}%</span>
                                 </div>
                                 <div className="h-2.5 bg-sleek-muted rounded-full overflow-hidden border border-sleek-border/50">
                                    <motion.div 
                                      initial={{ width: 0 }}
                                      animate={{ width: `${goal.progress}%` }}
                                      className="h-full bg-sleek-accent shadow-[0_0_15px_rgba(37,99,235,0.2)] rounded-full"
                                    />
                                 </div>
                              </div>

                              <div className="grid grid-cols-1 gap-1">
                                 <SMARTDetail label="Specific" value={goal.smart.specific} />
                                 <SMARTDetail label="Measurable" value={goal.smart.measurable} />
                                 <SMARTDetail label="Achievable" value={goal.smart.achievable} />
                                 <SMARTDetail label="Relevant" value={goal.smart.relevant} />
                                 <SMARTDetail label="Time-bound" value={goal.smart.timeBound} />
                              </div>
                           </div>

                           <div className="mt-10 pt-6 border-t border-sleek-border flex items-center justify-between">
                              <button 
                                onClick={() => {
                                  setInput(`Bara bhai, check my progress on "${goal.title}". I've reached ${Math.min(100, goal.progress + 10)}% because...`);
                                  setActiveTab('chat');
                                }}
                                className="text-[11px] font-bold text-sleek-accent hover:underline uppercase tracking-widest"
                              >
                                Update Progress
                              </button>
                              <div className="text-[10px] text-sleek-slate font-medium italic">Target: {goal.smart.timeBound}</div>
                           </div>
                        </div>
                      )) : (
                        <div className="col-span-full py-20 text-center bg-white rounded-[40px] border-2 border-dashed border-sleek-border">
                           <Target size={48} className="text-sleek-slate mx-auto mb-4 opacity-30" />
                           <h4 className="text-xl font-bold text-sleek-ink">No goals defined yet.</h4>
                           <p className="text-sleek-secondary max-w-sm mx-auto mt-2 text-sm">Ask Bara Bhai to help you set a SMART goal to kickstart your career tracking.</p>
                           <button 
                              onClick={() => setActiveTab('chat')}
                              className="mt-8 px-8 py-3 bg-sleek-accent text-white rounded-2xl font-bold text-xs uppercase tracking-widest shadow-xl hover:translate-y-[-2px] transition-all"
                           >
                              Start Goal Conversation
                           </button>
                        </div>
                      )}
                   </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </main>

      {/* Personality (RIASEC) Overlay */}
      <AnimatePresence>
        {showRiasec && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-sleek-black/40 backdrop-blur-md"
          >
            <motion.div 
              initial={{ scale: 0.95, y: 10 }}
              animate={{ scale: 1, y: 0 }}
              className="w-full max-w-3xl bg-white rounded-3xl shadow-2xl flex flex-col overflow-hidden border border-sleek-border"
            >
              <div className="p-8 border-b border-sleek-border flex items-center justify-between">
                <div>
                  <h2 className="text-2xl font-bold text-sleek-black tracking-tight">Psychometric Personality Profile</h2>
                  <p className="text-xs text-emerald-600 uppercase font-bold tracking-widest mt-1">Holland Generalized Occupational Code (RIASEC)</p>
                </div>
                <button onClick={() => setShowRiasec(null)} className="p-2 hover:bg-sleek-muted rounded-full transition-all text-sleek-secondary"><X size={24} /></button>
              </div>

              <div className="p-8 space-y-10">
                <div className="grid grid-cols-1 gap-6">
                   {Object.entries(showRiasec.scores).map(([label, score]) => (
                     <div key={label} className="space-y-2">
                        <div className="flex justify-between items-end">
                           <span className="text-sm font-bold text-sleek-ink">{label}</span>
                           <span className="text-xs font-bold text-sleek-accent">{Number(score)}/10</span>
                        </div>
                        <div className="h-3 bg-sleek-muted rounded-full overflow-hidden border border-sleek-border/50">
                           <motion.div 
                             initial={{ width: 0 }}
                             animate={{ width: `${Number(score) * 10}%` }}
                             className={`h-full rounded-full ${
                               Number(score) > 8 ? 'bg-emerald-500 shadow-[0_0_10px_rgba(16,185,129,0.3)]' :
                               Number(score) > 5 ? 'bg-sleek-accent' :
                               'bg-sleek-slate'
                             }`}
                           />
                        </div>
                     </div>
                   ))}
                </div>

                <div className="p-6 bg-emerald-50 rounded-2xl border border-emerald-100 flex gap-4">
                   <div className="p-3 bg-white rounded-xl shadow-sm text-emerald-600 shrink-0 h-fit">
                      <Target size={24} />
                   </div>
                   <div>
                      <h4 className="font-bold text-emerald-900 mb-1 leading-none uppercase text-[10px] tracking-widest">Bara Bhai's Conclusion</h4>
                      <p className="text-[14px] text-emerald-800 font-medium leading-relaxed italic">"{showRiasec.summary}"</p>
                   </div>
                </div>
              </div>

              <div className="p-8 border-t border-sleek-border bg-slate-50 flex items-center justify-between">
                 <p className="text-xs text-sleek-secondary font-medium">This profile is generated based on your lateral thinking patterns.</p>
                 <button 
                   onClick={() => handleSend("Ab mujhe is analysis ke mutabiq aik 12-month career roadmap bana kar do.")}
                   className="px-6 py-3 bg-sleek-black text-white rounded-xl font-bold text-xs shadow-xl active:scale-95 transition-all"
                 >
                   Generate Roadmap Based on This Profile
                 </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Roadmap Overlay */}
      <AnimatePresence>
        {showRoadmap && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-sleek-black/40 backdrop-blur-sm"
          >
            <motion.div 
              initial={{ scale: 0.95, y: 10 }}
              animate={{ scale: 1, y: 0 }}
              className="w-full max-w-6xl h-full max-h-[85vh] bg-white rounded-3xl shadow-2xl flex flex-col overflow-hidden border border-sleek-border"
            >
              <div className="p-8 border-b border-sleek-border flex items-center justify-between bg-white shrink-0">
                <div>
                  <h2 className="text-2xl font-bold text-sleek-black tracking-tight">{showRoadmap.title}</h2>
                  <p className="text-xs text-sleek-secondary uppercase font-bold tracking-widest mt-1">Strategic Roadmap Implementation (2026-2027)</p>
                </div>
                <button onClick={() => setShowRoadmap(null)} className="p-2 hover:bg-sleek-muted rounded-full transition-all text-sleek-secondary"><X size={24} /></button>
              </div>

              <div className="flex-1 overflow-y-auto p-6 lg:p-10 bg-sleek-bg/30">
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
                  {showRoadmap.months.map((m, i) => (
                    <div key={i} className="bg-white border border-sleek-border rounded-2xl p-7 shadow-sm hover:border-sleek-accent/40 transition-all group">
                      <div className="flex items-center justify-between mb-5">
                        <span className="text-3xl font-black text-slate-100 group-hover:text-sleek-accent/10 transition-colors">0{m.month > 9 ? m.month : `0${m.month}`.slice(-2)}</span>
                        <span className="text-[10px] font-bold text-sleek-accent bg-blue-50 px-3 py-1 rounded-full border border-blue-100 uppercase tracking-widest">Phase {Math.ceil(m.month / 3)}</span>
                      </div>
                      <h4 className="font-bold text-sleek-black mb-4 text-base">{m.focus}</h4>
                      <ul className="space-y-2.5 mb-8">
                        {m.tasks.map((t, ti) => (
                          <li key={ti} className="text-xs text-sleek-secondary flex gap-3 leading-relaxed">
                             <span className="w-1.5 h-1.5 rounded-full bg-sleek-accent/30 mt-1.5 shrink-0"></span>
                             {t}
                          </li>
                        ))}
                      </ul>
                      {m.resources && m.resources.length > 0 && (
                        <div className="pt-5 border-t border-sleek-muted flex flex-wrap gap-2">
                           {m.resources.map((r, ri) => (
                             <a key={ri} href={r.url} target="_blank" rel="noreferrer" className="text-[10px] flex items-center gap-1.5 font-bold text-sleek-accent bg-white border border-sleek-border px-3 py-1.5 rounded-lg hover:bg-sleek-accent hover:text-white hover:border-sleek-accent transition-all shadow-sm">
                               {r.label} <ExternalLink size={10} />
                             </a>
                           ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
              
              <div className="p-8 border-t border-sleek-border bg-white flex flex-col md:flex-row items-center justify-between gap-4 shrink-0">
                 <div className="text-xs font-semibold text-sleek-secondary flex items-center gap-2">
                   <div className="w-8 h-8 rounded-full bg-yellow-50 flex items-center justify-center text-yellow-600">
                      <Sparkles size={16} />
                   </div>
                   Targeted skill acquisition for the 2026 job market.
                 </div>
                 <div className="flex gap-3">
                    <button className="px-6 py-3 text-xs font-bold border border-sleek-border rounded-xl hover:bg-sleek-muted transition-all">Export as PDF</button>
                    <button className="px-6 py-3 text-xs font-bold bg-sleek-accent text-white rounded-xl shadow-xl hover:shadow-blue-200 transition-all">Save to Portfolio</button>
                 </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      {/* Upgrade Modal */}
      <AnimatePresence>
        {showUpgradeModal && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] flex items-center justify-center p-6 bg-sleek-black/60 backdrop-blur-md"
          >
            <motion.div 
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              className="w-full max-w-lg bg-white rounded-[32px] overflow-hidden shadow-2xl border border-sleek-border relative"
            >
              <button 
                onClick={() => setShowUpgradeModal(false)}
                className="absolute top-6 right-6 p-2 hover:bg-sleek-muted rounded-full text-sleek-secondary transition-all"
              >
                <X size={20} />
              </button>

              <div className="bg-gradient-to-br from-sleek-black to-slate-800 p-10 text-white text-center">
                <Crown size={48} className="text-amber-400 mx-auto mb-6 drop-shadow-[0_0_15px_rgba(251,191,36,0.5)]" />
                <h3 className="text-3xl font-bold tracking-tight mb-2">Mustaqbil Pro</h3>
                <p className="text-sleek-slate text-sm font-medium">Bara Bhai's full expertise at your fingertips.</p>
                <div className="mt-6 inline-flex items-center gap-2 px-4 py-2 bg-white/10 rounded-full border border-white/10 backdrop-blur-sm">
                   <span className="text-xl font-bold">Rs. 999</span>
                   <span className="text-xs text-sleek-slate">/ lifetime</span>
                </div>
              </div>

              <div className="p-8 space-y-8">
                <div className="space-y-4">
                   <p className="text-[11px] font-bold text-sleek-secondary uppercase tracking-widest text-center">Pakistan Local Payment Integration</p>
                   <div className="grid grid-cols-1 gap-3">
                      <PaymentOption 
                        icon={<SmartphoneNfc className="text-emerald-500" size={20} />} 
                        label="EasyPaisa / JazzCash" 
                        sub="Instant Activation via Wallet"
                      />
                      <PaymentOption 
                        icon={<Building2 className="text-blue-500" size={20} />} 
                        label="Bank Transfer" 
                        sub="HBL, Alfalah, Meezan & more"
                      />
                      <PaymentOption 
                        icon={<CreditCard className="text-indigo-500" size={20} />} 
                        label="Debit/Credit Card" 
                        sub="Visa, Mastercard via Paymob"
                      />
                   </div>
                </div>

                <div className="bg-emerald-50 border border-emerald-100 p-4 rounded-xl flex items-start gap-4">
                  <div className="p-2 bg-emerald-500 rounded-lg text-white">
                    <CheckCircle2 size={16} />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-emerald-900">100% Secure Transfer</h4>
                    <p className="text-xs text-emerald-700 leading-relaxed mt-0.5">Your payment is processed through encrypted Pakistani banking channels. No hidden fees.</p>
                  </div>
                </div>

                <button 
                  onClick={confirmUpgrade}
                  className="w-full py-4 bg-sleek-black text-white rounded-2xl font-bold text-sm hover:bg-slate-800 transition-all flex items-center justify-center gap-3 shadow-xl active:scale-[0.98]"
                >
                  Pay Now & Upgrade <ChevronRight size={18} />
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function SidebarLink({ icon, label, active = false, locked = false, onClick }: { icon: React.ReactNode, label: string, active?: boolean, locked?: boolean, onClick?: () => void }) {
  return (
    <div 
      onClick={!locked ? onClick : undefined}
      className={`px-8 py-3.5 flex items-center gap-3 text-sm transition-all border-l-4 relative group ${
      active 
      ? 'border-sleek-accent bg-white/5 text-white' 
      : 'border-transparent text-sleek-slate hover:text-white hover:bg-white/5 font-medium cursor-pointer'
    }`}>
      {icon}
      <span>{label}</span>
      {locked && (
        <div className="ml-auto flex items-center gap-2">
           <Lock size={12} className="text-sleek-slate group-hover:text-amber-400 transition-colors" />
        </div>
      )}
      {!locked && active && <ChevronRight size={14} className="ml-auto opacity-50" />}
    </div>
  );
}

function SMARTDetail({ label, value }: { label: string, value: string }) {
  return (
    <div className="flex flex-col py-2 border-b border-sleek-border/30 last:border-0 hover:bg-sleek-bg/50 px-2 rounded-lg transition-colors">
       <span className="text-[10px] font-black text-sleek-accent uppercase tracking-[0.1em]">{label}</span>
       <span className="text-[13px] text-sleek-ink font-medium leading-relaxed">{value}</span>
    </div>
  );
}

function PaymentOption({ icon, label, sub }: { icon: React.ReactNode, label: string, sub: string }) {
  return (
    <div className="flex items-center gap-4 p-4 border border-sleek-border rounded-2xl hover:border-sleek-accent/40 hover:bg-sleek-bg transition-all cursor-pointer group">
      <div className="p-2.5 bg-sleek-muted rounded-xl group-hover:bg-white transition-colors">
        {icon}
      </div>
      <div>
        <h4 className="text-sm font-bold text-sleek-ink">{label}</h4>
        <p className="text-[10px] text-sleek-secondary">{sub}</p>
      </div>
      <div className="ml-auto w-4 h-4 rounded-full border-2 border-sleek-border group-hover:border-sleek-accent transition-colors" />
    </div>
  );
}

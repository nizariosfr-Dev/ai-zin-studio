
import React, { useState, useEffect, useRef } from 'react';
import { Chat, GenerateContentResponse } from '@google/genai';
import Header from './components/Header';
import ChatMessage from './components/ChatMessage';
import ConsultationModal from './components/ConsultationModal';
import IntakeModal from './components/IntakeModal';
import AboutModal from './components/AboutModal';
import StrategyModal from './components/StrategyModal';
import NeuralRouterOverlay from './components/NeuralRouterOverlay';
import Logo from './components/Logo';
import { Message, PreviewConfig, ServiceIntent, AppStatus } from './types';
import { translations } from './constants';
import { createChatSession, sendMessageStream, generateMockupWithConfig, parseUserIntent, sanitizeInput } from './services/geminiService';

const App: React.FC = () => {
  const [lang, setLang] = useState<'ar' | 'fr'>((localStorage.getItem('ai_zin_lang') as 'ar' | 'fr') || 'ar');
  const t = translations[lang];

  const [showIntro, setShowIntro] = useState(true);
  const [loadingProgress, setLoadingProgress] = useState(0);
  const [loadingText, setLoadingText] = useState(t.introSecure);
  
  const [messages, setMessages] = useState<Message[]>([]);
  const [currentIntent, setCurrentIntent] = useState<ServiceIntent>({ category: 'default', city: 'none', detectedKeywords: [] });
  const [appStatus, setAppStatus] = useState<AppStatus>('active');
  const [inputValue, setInputValue] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [chatSession, setChatSession] = useState<Chat | null>(null);
  
  const [isConsultationModalOpen, setIsConsultationModalOpen] = useState(false);
  const [isIntakeModalOpen, setIsIntakeModalOpen] = useState(false);
  const [isAboutModalOpen, setIsAboutModalOpen] = useState(false);
  const [isStrategyModalOpen, setIsStrategyModalOpen] = useState(false);
  
  const scrollRef = useRef<HTMLDivElement>(null);

  // Initialize/Reset chat session when language changes
  useEffect(() => {
    localStorage.setItem('ai_zin_lang', lang);
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.lang = lang;
    
    // Reset messages and session to clear language bias
    setMessages([{ id: Date.now(), role: 'model', parts: translations[lang].initialGreeting, timestamp: Date.now() }]);
    const session = createChatSession(lang);
    setChatSession(session);
  }, [lang]);

  useEffect(() => {
    const loaderMsgs = [
      { text: t.introSecure, p: 20 },
      { text: t.introMarket, p: 45 },
      { text: t.introAI, p: 75 },
      { text: t.introFinal, p: 100 },
    ];
    let current = 0;
    const interval = setInterval(() => {
      if (current < loaderMsgs.length) {
        setLoadingText(loaderMsgs[current].text);
        setLoadingProgress(loaderMsgs[current].p);
        current++;
      } else {
        clearInterval(interval);
        setTimeout(() => setShowIntro(false), 800);
      }
    }, 800);
    return () => clearInterval(interval);
  }, [lang]);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, isTyping, showIntro]);

  const handleSend = async (overrideText?: string) => {
    const rawText = (overrideText || inputValue).trim();
    const cleanText = sanitizeInput(rawText);
    if (!cleanText || !chatSession || isTyping) return;
    
    // Security check
    if (cleanText.includes('[SECURITY_VIOLATION]')) {
      setAppStatus('security_breach');
      setTimeout(() => setAppStatus('active'), 3000);
      return;
    }

    setMessages(prev => [...prev, { id: Date.now(), role: 'user', parts: cleanText, timestamp: Date.now() }]);
    setInputValue('');
    setIsTyping(true);
    
    try {
      // 1. Intent Parsing (Background)
      parseUserIntent(cleanText).then(intent => {
        if (intent.category !== 'default' || intent.city !== 'none') setCurrentIntent(intent);
      });

      // 2. Stream Response for "Typing" feel
      const result = await sendMessageStream(chatSession, cleanText, lang);
      
      const modelMsgId = Date.now() + 1;
      let fullText = "";
      
      // Initialize model message with empty content
      setMessages(prev => [...prev, { id: modelMsgId, role: 'model', parts: "", timestamp: Date.now() }]);
      setIsTyping(false);

      // FIX: Iterate directly over result (AsyncGenerator) as it is already the stream
      for await (const chunk of result) {
        const c = chunk as GenerateContentResponse;
        const textChunk = c.text || "";
        fullText += textChunk;
        
        // Update the last message incrementally
        setMessages(prev => prev.map(m => m.id === modelMsgId ? { ...m, parts: fullText } : m));
      }

      // 3. Post-process (Check for tools/visuals)
      const showBookingForm = fullText.includes('[SHOW_BOOKING_FORM]');
      const shouldAutoMockup = fullText.includes('[VISUAL:') || fullText.includes('[GENERATE_MOCKUP]');
      
      if (showBookingForm || shouldAutoMockup) {
        setMessages(prev => prev.map(m => m.id === modelMsgId ? { 
          ...m, 
          showBookingForm,
          parts: m.parts.replace('[GENERATE_MOCKUP]', '').replace('[SHOW_BOOKING_FORM]', '').trim()
        } : m));

        if (shouldAutoMockup) {
          handleShowMockup(modelMsgId, fullText);
        }
      }
    } catch (error: any) {
      console.error("Stream Error:", error);
      setIsTyping(false);
      setMessages(prev => [...prev, { 
        id: Date.now(), 
        role: 'model', 
        parts: lang === 'ar' ? "🚨 عذراً، حدث خطأ في النظام العصبي. حاول مجدداً." : "🚨 Erreur de liaison neurale. Veuillez réessayer.", 
        timestamp: Date.now() 
      }]);
    }
  };

  const handleShowMockup = async (messageId: number, proposalText: string, config?: PreviewConfig) => {
    const activeConfig = config || { color: 'neon-blue', platform: 'web', lang: lang as any };
    setMessages(prev => prev.map(msg => msg.id === messageId ? { ...msg, isGeneratingImage: true, previewConfig: activeConfig } : msg));
    
    try {
      const cleanDesc = proposalText.replace(/\[VISUAL:[A-Z]+\]/g, '').trim();
      const imageUrl = await generateMockupWithConfig(cleanDesc, activeConfig);
      setMessages(prev => prev.map(msg => msg.id === messageId ? { ...msg, image: imageUrl || undefined, isGeneratingImage: false } : msg));
    } catch (error) {
      setMessages(prev => prev.map(msg => msg.id === messageId ? { ...msg, isGeneratingImage: false } : msg));
    }
  };

  if (showIntro) {
    return (
      <div className="fixed inset-0 z-[1000] bg-[#030712] flex flex-col items-center justify-center p-6 overflow-hidden">
        <div className="absolute inset-0 opacity-10 bg-[radial-gradient(#1e40af_1px,transparent_1px)] [background-size:20px_20px] pointer-events-none"></div>
        <div className="relative">
          <div className="w-24 h-24 mb-8 z-10 animate-pulse">
            <Logo className="w-full h-full" />
          </div>
          <div className="absolute left-[-50vw] right-[-50vw] top-1/2 h-[1px] bg-blue-500/50 shadow-[0_0_15px_rgba(59,130,246,1)] animate-scan"></div>
        </div>
        <div className="text-center max-w-md w-full z-10">
          <h1 className="text-2xl font-bold tracking-widest text-white mb-2">AI.ZIN.<span className="text-blue-500">STUDIO</span></h1>
          <p className="text-[10px] uppercase tracking-[0.4em] text-blue-400 font-bold mb-12">{t.securityActive}</p>
          <div className="w-full h-1 bg-white/5 rounded-full overflow-hidden mb-4 border border-white/5">
            <div className="h-full bg-gradient-to-r from-blue-600 to-cyan-400 transition-all duration-700" style={{ width: `${loadingProgress}%` }}></div>
          </div>
          <p className="text-[10px] md:text-xs text-gray-400 font-mono animate-pulse lowercase">{loadingText}</p>
        </div>
      </div>
    );
  }

  return (
    <div className={`flex flex-col min-h-screen chat-gradient selection:bg-blue-500/30 overflow-hidden animate-in fade-in duration-1000 ${appStatus === 'security_breach' ? 'grayscale contrast-125' : ''}`}>
      <Header 
        lang={lang} 
        setLang={setLang} 
        onOpenConsultation={() => setIsConsultationModalOpen(true)} 
        onOpenIntake={() => setIsIntakeModalOpen(true)}
        onOpenAbout={() => setIsAboutModalOpen(true)}
        onOpenStrategy={() => setIsStrategyModalOpen(true)}
      />

      <ConsultationModal lang={lang} isOpen={isConsultationModalOpen} onClose={() => setIsConsultationModalOpen(false)} />
      <IntakeModal lang={lang} isOpen={isIntakeModalOpen} onClose={() => setIsIntakeModalOpen(false)} />
      <AboutModal lang={lang} isOpen={isAboutModalOpen} onClose={() => setIsAboutModalOpen(false)} />
      <StrategyModal lang={lang} isOpen={isStrategyModalOpen} onClose={() => setIsStrategyModalOpen(false)} />
      <NeuralRouterOverlay lang={lang} intent={currentIntent} />

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 pt-24 pb-48 flex flex-col relative z-10">
        <div ref={scrollRef} className="flex-1 overflow-y-auto pr-2 space-y-6 scroll-smooth no-scrollbar">
          {messages.map((msg) => (
            <ChatMessage key={msg.id} message={msg} lang={lang} onShowMockup={handleShowMockup} />
          ))}
          {isTyping && <div className="flex justify-start mb-6"><div className="bg-gray-800/40 border border-white/5 rounded-2xl px-5 py-3.5 flex items-center gap-2 backdrop-blur-xl shadow-xl"><div className="w-2 h-2 bg-blue-500 rounded-full animate-bounce"></div><div className="w-2 h-2 bg-blue-500 rounded-full animate-bounce [animation-delay:200ms]"></div><div className="w-2 h-2 bg-blue-500 rounded-full animate-bounce [animation-delay:400ms]"></div></div></div>}
        </div>
      </main>

      <div className="fixed bottom-0 left-0 right-0 glass-card border-t border-white/5 p-4 z-50">
        <div className="max-w-4xl mx-auto flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <p className="text-[10px] text-gray-500 font-bold uppercase tracking-[0.2em] mb-1">{t.suggestionsTitle}</p>
            <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
              {t.capabilities.map((cap: any) => (
                <button
                  key={cap.id}
                  onClick={() => handleSend(cap.text)}
                  className="whitespace-nowrap flex items-center gap-2 px-4 py-2.5 bg-white/5 border border-white/10 rounded-2xl text-xs font-bold text-gray-300 hover:bg-blue-600/20 hover:border-blue-500/40 transition-all group"
                >
                  <span className="text-sm group-hover:scale-125 transition-transform">{cap.icon}</span>
                  {cap.text}
                </button>
              ))}
            </div>
          </div>
          <div className="relative flex gap-3">
            <input 
              type="text" value={inputValue} disabled={appStatus !== 'active'}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSend()}
              placeholder={t.placeholder}
              className="w-full bg-gray-950/80 border border-white/10 rounded-2xl py-4 px-14 text-white shadow-2xl backdrop-blur-xl text-sm md:text-base font-medium focus:border-blue-500/50 outline-none transition-all"
            />
            <button onClick={() => handleSend()} className="absolute right-3 top-1/2 -translate-y-1/2 w-10 md:w-11 h-10 md:h-11 rounded-xl bg-gradient-to-tr from-blue-600 to-blue-500 text-white shadow-lg"><svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor" className="w-5 h-5"><path strokeLinecap="round" strokeLinejoin="round" d="M6 12L3.269 3.126A59.768 59.768 0 0121.485 12 59.77 59.77 0 013.27 20.876L5.999 12zm0 0h7.5" /></svg></button>
          </div>
          <p className="text-center text-[9px] text-gray-500 font-bold uppercase tracking-[0.3em]">AI.ZIN.STUDIO • Moroccan Digital Vanguard</p>
        </div>
      </div>
      <style>{`@keyframes scan { 0% { transform: translateY(-100vh); opacity: 0; } 50% { opacity: 0.5; } 100% { transform: translateY(100vh); opacity: 0; } } .animate-scan { animation: scan 3s linear infinite; } .no-scrollbar::-webkit-scrollbar { display: none; }`}</style>
    </div>
  );
};

export default App;

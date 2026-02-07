
export interface Message {
  id: number;
  role: 'user' | 'model';
  parts: string;
  timestamp: number;
  image?: string;
  isGeneratingImage?: boolean;
  showBookingForm?: boolean;
  previewConfig?: PreviewConfig;
}

export interface PreviewConfig {
  color?: 'neon-blue' | 'moroccan-purple' | 'sahara-green';
  platform?: 'web' | 'whatsapp' | 'mobile';
  lang?: 'ar' | 'fr' | 'en';
}

export type ServiceCategory = 'automation' | 'chatbot' | 'analytics' | 'ecommerce' | 'industrial' | 'default';
export type MoroccanCity = 'casablanca' | 'rabat' | 'tangier' | 'marrakech' | 'agadir' | 'none';
export type AppStatus = 'active' | 'standby' | 'error' | 'security_breach';

export interface LeadData {
  name: string;
  city: string;
  serviceType: string;
  problemDescription: string;
  budget?: string;
}

export interface ServiceIntent {
  category: ServiceCategory;
  city: MoroccanCity;
  detectedKeywords: string[];
}

export interface ConversationState {
  messages: Message[];
  isTyping: boolean;
  status: AppStatus;
  intent: ServiceIntent;
}

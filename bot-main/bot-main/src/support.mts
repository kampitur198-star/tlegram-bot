export interface SupportQuestion {
  id: string;
  userId: number;
  username: string;
  displayName: string;
  question: string;
  receivedAt: string;
  status: "open" | "sending" | "answered";
  answer?: string;
  repliedAt?: string;
}

export interface SupportStore {
  setWaiting(userId: number): Promise<void>;
  setPaymentWaiting(userId: number): Promise<void>;
  clearWaiting(userId: number): Promise<void>;
  clearPaymentWaiting(userId: number): Promise<void>;
  isWaiting(userId: number): Promise<boolean>;
  isPaymentWaiting(userId: number): Promise<boolean>;
  addQuestion(question: SupportQuestion): Promise<boolean>;
  getQuestion(id: string): Promise<SupportQuestion | null>;
  listQuestions(): Promise<SupportQuestion[]>;
  claimQuestion(id: string, answer: string): Promise<SupportQuestion | null>;
  releaseQuestion(id: string, answer: string): Promise<void>;
  completeQuestion(id: string): Promise<boolean>;
}

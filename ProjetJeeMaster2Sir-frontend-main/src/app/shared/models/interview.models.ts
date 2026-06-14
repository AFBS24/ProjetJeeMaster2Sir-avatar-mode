export type InterviewMode = 'avatar' | 'voice' | 'chat';
export type InterviewStatus = 'pending' | 'in-progress' | 'completed';

export interface Question {
  id: number;
  text: string;
  durationSeconds: number;
  category: string;
}

export interface Answer {
  questionId: number;
  text: string;
  audioUrl?: string;
  durationMs: number;
  timestamp: Date;
}

export interface FeedbackScore {
  label: string;
  score: number;        // 0–100
  type: 'good' | 'neutral' | 'improve';
}

export interface InterviewSession {
  id: string;
  mode: InterviewMode;
  status: InterviewStatus;
  questions: Question[];
  answers: Answer[];
  startedAt?: Date;
  endedAt?: Date;
  globalScore?: number;
  feedbacks?: FeedbackScore[];
}

import { Injectable, NgZone } from '@angular/core';
import { BehaviorSubject, Subject } from 'rxjs';

export interface VoiceMessage {
  type: 'question' | 'feedback' | 'end';
  text: string;
  audioUrl?: string;
}

@Injectable({ providedIn: 'root' })
export class VoiceService {

  private ws: WebSocket | null = null;
  private mediaRecorder: MediaRecorder | null = null;
  private audioChunks: Blob[] = [];

  /** Messages reçus du serveur */
  private messageSubject = new Subject<VoiceMessage>();
  public message$ = this.messageSubject.asObservable();

  /** Transcription en temps réel */
  private transcriptSubject = new BehaviorSubject<string>('');
  public transcript$ = this.transcriptSubject.asObservable();

  /** L'avatar parle actuellement ? */
  private speakingSubject = new BehaviorSubject<boolean>(false);
  public speaking$ = this.speakingSubject.asObservable();

  /** Enregistrement actif ? */
  private recordingSubject = new BehaviorSubject<boolean>(false);
  public recording$ = this.recordingSubject.asObservable();

  private currentUtterance: SpeechSynthesisUtterance | null = null;

  constructor(private ngZone: NgZone) {}

  // ── WebSocket ────────────────────────────────────────────────────────────

  connect(host: string = 'localhost:8080'): void {
    if (this.ws?.readyState === WebSocket.OPEN) return;

    this.ws = new WebSocket(`ws://${host}/voice`);
    this.ws.binaryType = 'arraybuffer';

    this.ws.onopen = () => console.log('[VoiceService] WebSocket connecté');

    this.ws.onmessage = (event) => {
      this.ngZone.run(() => {
        // Message texte JSON (question / feedback)
        if (typeof event.data === 'string') {
          try {
            const msg: VoiceMessage = JSON.parse(event.data);
            this.messageSubject.next(msg);
            if (msg.text) this.speak(msg.text);
          } catch (e) {
            console.error('[VoiceService] JSON invalide :', e);
          }
        }
        // Flux audio binaire (ElevenLabs TTS)
        if (event.data instanceof ArrayBuffer) {
          this.playAudioBuffer(event.data);
        }
      });
    };

    this.ws.onclose = () => {
      console.warn('[VoiceService] WebSocket fermé');
      setTimeout(() => this.connect(host), 3000);
    };
  }

  disconnect(): void {
    this.stopRecording();
    this.ws?.close();
    this.ws = null;
  }

  // ── SpeechSynthesis (voix native, gratuite) ──────────────────────────────

  speak(text: string): void {
    if (!('speechSynthesis' in window)) {
      console.warn('[VoiceService] SpeechSynthesis non supporté');
      return;
    }

    window.speechSynthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang  = 'fr-FR';
    utterance.rate  = 0.92;
    utterance.pitch = 1.05;

    // Choisir une voix française si disponible
    const voices = window.speechSynthesis.getVoices();
    const frVoice = voices.find(v => v.lang.startsWith('fr'));
    if (frVoice) utterance.voice = frVoice;

    utterance.onstart = () => this.ngZone.run(() => this.speakingSubject.next(true));
    utterance.onend   = () => this.ngZone.run(() => this.speakingSubject.next(false));
    utterance.onerror = (e) => {
      console.error('[VoiceService] Erreur TTS :', e);
      this.speakingSubject.next(false);
    };

    this.currentUtterance = utterance;
    window.speechSynthesis.speak(utterance);
  }

  stopSpeaking(): void {
    window.speechSynthesis?.cancel();
    this.speakingSubject.next(false);
  }

  // ── Enregistrement micro ─────────────────────────────────────────────────

  async startRecording(): Promise<void> {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      this.audioChunks = [];
      this.mediaRecorder = new MediaRecorder(stream, { mimeType: 'audio/webm' });

      this.mediaRecorder.ondataavailable = (e) => {
        this.audioChunks.push(e.data);
        // Envoyer chunk en streaming si WS ouvert
        if (this.ws?.readyState === WebSocket.OPEN) {
          this.ws.send(e.data);
        }
      };

      this.mediaRecorder.onstop = () => {
        stream.getTracks().forEach(t => t.stop());
        this.recordingSubject.next(false);
      };

      this.mediaRecorder.start(250); // chunk toutes les 250ms
      this.recordingSubject.next(true);
    } catch (err) {
      console.error('[VoiceService] Accès micro refusé :', err);
      throw err;
    }
  }

  stopRecording(): void {
    if (this.mediaRecorder?.state !== 'inactive') {
      this.mediaRecorder?.stop();
    }
    this.recordingSubject.next(false);
  }

  getAudioBlob(): Blob {
    return new Blob(this.audioChunks, { type: 'audio/webm' });
  }

  // ── Audio binaire (ElevenLabs) ───────────────────────────────────────────

  private async playAudioBuffer(buffer: ArrayBuffer): Promise<void> {
    try {
      const ctx  = new AudioContext();
      const decoded = await ctx.decodeAudioData(buffer);
      const source   = ctx.createBufferSource();
      source.buffer  = decoded;
      source.connect(ctx.destination);

      this.speakingSubject.next(true);
      source.onended = () => {
        this.ngZone.run(() => this.speakingSubject.next(false));
      };
      source.start();
    } catch (e) {
      console.error('[VoiceService] Erreur lecture audio :', e);
      this.speakingSubject.next(false);
    }
  }

  updateTranscript(text: string): void {
    this.transcriptSubject.next(text);
  }
}

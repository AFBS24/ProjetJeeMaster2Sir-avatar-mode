import { Component, OnInit, OnDestroy } from '@angular/core';
import { Subscription } from 'rxjs';
import { VoiceService } from '../../../core/services/voice.service';

type OrbState = 'idle' | 'listening' | 'speaking' | 'thinking';

@Component({
  selector: 'app-voice-mode',
  templateUrl: './voice-mode.component.html',
  styleUrls: ['./voice-mode.component.scss']
})
export class VoiceModeComponent implements OnInit, OnDestroy {

  orbState: OrbState = 'idle';
  aiText  = 'Appuyez sur l\'orbe pour commencer l\'entretien vocal.';
  userText = '';
  statusLabel = 'Appuyez pour parler';
  hintLabel   = 'Mode vocal — 100% audio, sans avatar';

  private subs = new Subscription();
  private questionIndex = 0;

  private readonly questions = [
    'Présentez-vous en moins de 2 minutes.',
    'Décrivez un projet technique dont vous êtes le plus fier.',
    'Comment gérez-vous les délais serrés et la pression ?',
    'Où vous voyez-vous dans 3 ans ?',
  ];
  private readonly aiReplies = [
    'Merci. Passons à la question suivante.',
    'Excellent ! Continuons.',
    'Bonne gestion. Dernière question.',
    'Merci pour cet entretien. Votre rapport est en cours de génération.',
  ];

  constructor(private voiceSvc: VoiceService) {}

  ngOnInit(): void {
    this.voiceSvc.connect();

    this.subs.add(
      this.voiceSvc.speaking$.subscribe(s => {
        if (s) {
          this.orbState    = 'speaking';
          this.statusLabel = 'Alex répond…';
        } else if (this.orbState === 'speaking') {
          this.orbState    = 'idle';
          this.statusLabel = 'Appuyez pour parler';
          this.hintLabel   = `Question ${Math.min(this.questionIndex + 1, 4)} / 4`;
        }
      })
    );

    this.subs.add(
      this.voiceSvc.transcript$.subscribe(t => { if (t) this.userText = `"${t}"`; })
    );
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
    this.voiceSvc.stopSpeaking();
    this.voiceSvc.disconnect();
  }

  async toggleOrb(): Promise<void> {
    if (this.orbState === 'listening') {
      // Arrêt enregistrement
      this.voiceSvc.stopRecording();
      this.orbState    = 'thinking';
      this.statusLabel = 'Analyse en cours…';

      // Simuler la réponse IA (en prod → WebSocket)
      setTimeout(() => {
        const reply = this.aiReplies[this.questionIndex] ?? 'Merci pour votre réponse.';
        this.aiText  = reply;
        this.voiceSvc.speak(reply);
        this.questionIndex++;
      }, 800);

    } else if (this.orbState === 'idle') {
      // Démarrer écoute
      try {
        await this.voiceSvc.startRecording();
        this.orbState    = 'listening';
        this.statusLabel = 'Écoute en cours…';
        this.hintLabel   = 'Parlez maintenant';
        this.userText    = '';
        const q = this.questions[this.questionIndex] ?? 'Entretien terminé.';
        this.aiText = q;
        this.voiceSvc.speak(q);
      } catch {
        alert('Accès micro refusé. Vérifiez les permissions de votre navigateur.');
      }
    }
  }

  get orbIcon(): string {
    if (this.orbState === 'listening') return '🔴';
    if (this.orbState === 'speaking')  return '🔊';
    if (this.orbState === 'thinking')  return '💭';
    return '🎙️';
  }
}

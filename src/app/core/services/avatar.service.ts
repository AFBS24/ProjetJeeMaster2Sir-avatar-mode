import { Injectable, NgZone } from '@angular/core';
import { BehaviorSubject, Subject } from 'rxjs';

export type AvatarState = 'idle' | 'speaking' | 'listening' | 'thinking';

export interface AvatarAction {
  action: 'speak' | 'listen' | 'idle' | 'blink' | 'nod';
  payload?: string;
}

@Injectable({ providedIn: 'root' })
export class AvatarService {

  private ws: WebSocket | null = null;
  private reconnectDelay = 3000;

  /** État courant de l'avatar */
  private stateSubject = new BehaviorSubject<AvatarState>('idle');
  public state$ = this.stateSubject.asObservable();

  /** Actions reçues via WebSocket */
  private actionSubject = new Subject<AvatarAction>();
  public action$ = this.actionSubject.asObservable();

  /** Connexion WebSocket établie ? */
  private connectedSubject = new BehaviorSubject<boolean>(false);
  public connected$ = this.connectedSubject.asObservable();

  constructor(private ngZone: NgZone) {}

  // ── WebSocket ────────────────────────────────────────────────────────────

  connect(host: string = 'localhost:8080'): void {
    if (this.ws?.readyState === WebSocket.OPEN) return;

    this.ws = new WebSocket(`ws://${host}/avatar`);

    this.ws.onopen = () => {
      this.ngZone.run(() => {
        this.connectedSubject.next(true);
        console.log('[AvatarService] WebSocket connecté');
      });
    };

    this.ws.onmessage = (event) => {
      this.ngZone.run(() => {
        try {
          const data: AvatarAction = JSON.parse(event.data);
          this.actionSubject.next(data);
          this.handleAction(data);
        } catch (e) {
          console.error('[AvatarService] Message invalide :', e);
        }
      });
    };

    this.ws.onerror = (err) => {
      console.error('[AvatarService] Erreur WS :', err);
    };

    this.ws.onclose = () => {
      this.ngZone.run(() => {
        this.connectedSubject.next(false);
        console.warn('[AvatarService] WebSocket fermé — reconnexion dans', this.reconnectDelay, 'ms');
        setTimeout(() => this.connect(host), this.reconnectDelay);
      });
    };
  }

  disconnect(): void {
    this.ws?.close();
    this.ws = null;
  }

  sendAction(action: AvatarAction): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(action));
    }
  }

  // ── Gestion des actions ──────────────────────────────────────────────────

  private handleAction(action: AvatarAction): void {
    switch (action.action) {
      case 'speak':    this.setState('speaking');  break;
      case 'listen':   this.setState('listening'); break;
      case 'idle':     this.setState('idle');       break;
      case 'nod':
      case 'blink':
        /* animations ponctuelles gérées dans le composant */ break;
    }
  }

  setState(state: AvatarState): void {
    this.stateSubject.next(state);
  }

  get currentState(): AvatarState {
    return this.stateSubject.getValue();
  }
}

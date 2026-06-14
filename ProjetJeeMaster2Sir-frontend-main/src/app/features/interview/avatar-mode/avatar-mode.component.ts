import {
  Component, OnInit, OnDestroy, ElementRef,
  ViewChild, AfterViewInit, NgZone
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';

// Three.js
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader';
import { AnimationMixer } from 'three';

import { AvatarService, AvatarState } from '../../../core/services/avatar.service';
import { VoiceService } from '../../../core/services/voice.service';
import { Question, Answer } from '../../../shared/models/interview.models';

@Component({
  selector: 'app-avatar-mode',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './avatar-mode.component.html',
  styleUrls: ['./avatar-mode.component.scss']
})
export class AvatarModeComponent implements OnInit, AfterViewInit, OnDestroy {

  @ViewChild('avatarCanvas', { static: false })
  canvasRef!: ElementRef<HTMLCanvasElement>;

  // ── Three.js ──────────────────────────────────────────
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private renderer!: THREE.WebGLRenderer;
  private mixer!: AnimationMixer;
  private clock = new THREE.Clock();
  private animFrameId!: number;

  // Références morph targets pour lip sync
  private headMesh: THREE.SkinnedMesh | null = null;
  private jawBone: THREE.Bone | null = null;

  // ── État UI ───────────────────────────────────────────
  avatarState: AvatarState = 'idle';
  isStarted = false;
  isRecording = false;
  isSpeaking = false;
  userInput = '';
  currentQuestion: Question | null = null;
  questionIndex = 0;
  timerDisplay = '02:00';
  timerSeconds = 120;
  private timerInterval: any;
  progress = 0;

  transcript: Array<{ role: 'ai' | 'user'; text: string; feedback?: any }> = [];

  // Questions de démo (rendues publiques)
  questions: Question[] = [
    { id: 1, text: 'Présentez-vous en moins de 2 minutes.', durationSeconds: 120, category: 'Introduction' },
    { id: 2, text: 'Décrivez un projet technique dont vous êtes le plus fier.', durationSeconds: 120, category: 'Technique' },
    { id: 3, text: 'Comment gérez-vous les délais serrés et la pression ?', durationSeconds: 90, category: 'Soft Skills' },
    { id: 4, text: 'Où vous voyez-vous dans 3 ans ?', durationSeconds: 90, category: 'Ambitions' },
  ];

  private subs = new Subscription();

  constructor(
    private avatarSvc: AvatarService,
    private voiceSvc: VoiceService,
    private ngZone: NgZone
  ) {}

  // ── Lifecycle ─────────────────────────────────────────

  ngOnInit(): void {
    this.subs.add(
      this.avatarSvc.state$.subscribe(s => this.avatarState = s)
    );
    this.subs.add(
      this.voiceSvc.speaking$.subscribe(s => {
        this.isSpeaking = s;
        this.updateJawAnimation(s);
      })
    );
    this.avatarSvc.connect();
    this.voiceSvc.connect();
  }

  ngAfterViewInit(): void {
    this.initThreeJS();
    this.loadAvatarModel();
    this.startRenderLoop();
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
    this.stopTimer();
    cancelAnimationFrame(this.animFrameId);
    this.renderer?.dispose();
    this.avatarSvc.disconnect();
    this.voiceSvc.disconnect();
  }

  // ── Three.js ──────────────────────────────────────────

  private initThreeJS(): void {
    const canvas = this.canvasRef.nativeElement;
    const W = canvas.clientWidth;
    const H = canvas.clientHeight;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0F172A);

    this.camera = new THREE.PerspectiveCamera(40, W / H, 0.1, 100);
    this.camera.position.set(0, 1.4, 2.0);
    this.camera.lookAt(0, 1.4, 0);

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setSize(W, H);
    this.renderer.setPixelRatio(window.devicePixelRatio);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;

    const ambient = new THREE.AmbientLight(0xffffff, 0.6);
    this.scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.2);
    keyLight.position.set(2, 3, 2);
    keyLight.castShadow = true;
    this.scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0x14B8A6, 0.4);
    fillLight.position.set(-2, 1, 1);
    this.scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0x2563EB, 0.3);
    rimLight.position.set(0, 2, -3);
    this.scene.add(rimLight);
  }

  private loadAvatarModel(): void {
    const AVATAR_URL = 'https://models.readyplayer.me/TON_AVATAR_ID.glb?morphTargets=ARKit&textureAtlas=1024';

    const loader = new GLTFLoader();
    loader.load(
      AVATAR_URL,
      (gltf) => {
        const model = gltf.scene;
        model.position.set(0, 0, 0);
        model.scale.set(1, 1, 1);
        this.scene.add(model);

        model.traverse((node) => {
          if ((node as THREE.SkinnedMesh).isSkinnedMesh) {
            const mesh = node as THREE.SkinnedMesh;
            if (mesh.morphTargetDictionary && 'jawOpen' in mesh.morphTargetDictionary) {
              this.headMesh = mesh;
            }
          }
          if (node instanceof THREE.Bone && node.name.toLowerCase().includes('jaw')) {
            this.jawBone = node;
          }
        });

        if (gltf.animations.length > 0) {
          this.mixer = new AnimationMixer(model);
          const idleClip = gltf.animations.find(a => a.name.toLowerCase().includes('idle'));
          if (idleClip) {
            const action = this.mixer.clipAction(idleClip);
            action.play();
          }
        }

        console.log('[AvatarMode] Modèle chargé avec succès');
      },
      (xhr) => console.log(`[AvatarMode] Chargement : ${(xhr.loaded / xhr.total * 100).toFixed(0)}%`),
      (err) => console.error('[AvatarMode] Erreur chargement GLB :', err)
    );
  }

  private startRenderLoop(): void {
    this.ngZone.runOutsideAngular(() => {
      const animate = () => {
        this.animFrameId = requestAnimationFrame(animate);
        const delta = this.clock.getDelta();
        this.mixer?.update(delta);
        this.animateIdle(delta);
        this.renderer.render(this.scene, this.camera);
      };
      animate();
    });
  }

  // ── Animations ────────────────────────────────────────

  private idleTime = 0;
  private blinkTime = 0;

  private animateIdle(delta: number): void {
    this.idleTime  += delta;
    this.blinkTime += delta;

    if (this.headMesh) {
      this.headMesh.rotation.y = Math.sin(this.idleTime * 0.5) * 0.04;
      this.headMesh.rotation.x = Math.sin(this.idleTime * 0.3) * 0.02;
    }

    const blinkInterval = 3.5 + Math.random() * 1.5;
    if (this.blinkTime > blinkInterval) {
      this.triggerBlink();
      this.blinkTime = 0;
    }
  }

  private triggerBlink(): void {
    if (!this.headMesh?.morphTargetDictionary) return;
    const idx = this.headMesh.morphTargetDictionary['eyeBlinkLeft'];
    const idxR = this.headMesh.morphTargetDictionary['eyeBlinkRight'];
    if (idx === undefined) return;

    this.headMesh.morphTargetInfluences![idx]  = 1;
    if (idxR !== undefined) this.headMesh.morphTargetInfluences![idxR] = 1;
    setTimeout(() => {
      if (!this.headMesh) return;
      this.headMesh.morphTargetInfluences![idx]  = 0;
      if (idxR !== undefined) this.headMesh.morphTargetInfluences![idxR] = 0;
    }, 120);
  }

  private updateJawAnimation(speaking: boolean): void {
    if (!this.headMesh?.morphTargetDictionary) return;
    const idx = this.headMesh.morphTargetDictionary['jawOpen'];
    if (idx === undefined) return;

    if (speaking) {
      const animJaw = () => {
        if (!this.isSpeaking || !this.headMesh) return;
        const val = 0.1 + Math.abs(Math.sin(Date.now() * 0.015)) * 0.4;
        this.headMesh.morphTargetInfluences![idx] = val;
        requestAnimationFrame(animJaw);
      };
      animJaw();
    } else {
      this.headMesh.morphTargetInfluences![idx] = 0;
    }
  }

  // ── Entretien ─────────────────────────────────────────

  startInterview(): void {
    this.isStarted = true;
    this.questionIndex = 0;
    this.askQuestion(0);
  }

  private askQuestion(index: number): void {
    if (index >= this.questions.length) { this.endInterview(); return; }

    this.currentQuestion = this.questions[index];
    this.progress = Math.round(((index + 1) / this.questions.length) * 100);

    setTimeout(() => {
      const text = `Question ${index + 1} : ${this.currentQuestion!.text}`;
      this.transcript.push({ role: 'ai', text });
      this.voiceSvc.speak(text);
      this.avatarSvc.setState('speaking');
      this.startTimer(this.currentQuestion!.durationSeconds);
    }, 1000);
  }

  sendAnswer(): void {
    if (!this.userInput.trim()) return;
    this.stopTimer();

    const answer = this.userInput.trim();
    this.transcript.push({ role: 'user', text: answer });
    this.userInput = '';

    const nextIndex = this.questionIndex + 1;
    this.questionIndex = nextIndex;

    setTimeout(() => {
      const aiReply = 'Merci pour votre réponse. Continuons.';
      this.transcript.push({ role: 'ai', text: aiReply });
      this.voiceSvc.speak(aiReply);
      setTimeout(() => this.askQuestion(nextIndex), 1500);
    }, 1200);
  }

  private endInterview(): void {
    this.stopTimer();
    this.avatarSvc.setState('idle');
    this.currentQuestion = null;
    this.progress = 100;
    const msg = 'Entretien terminé ! Votre rapport est en cours de génération.';
    this.transcript.push({ role: 'ai', text: msg });
    this.voiceSvc.speak(msg);
  }

  // ── Timer ─────────────────────────────────────────────

  private startTimer(seconds: number): void {
    this.timerSeconds = seconds;
    this.updateTimerDisplay();
    clearInterval(this.timerInterval);
    this.timerInterval = setInterval(() => {
      this.timerSeconds--;
      this.updateTimerDisplay();
      if (this.timerSeconds <= 0) { this.stopTimer(); this.sendAnswer(); }
    }, 1000);
  }

  private stopTimer(): void { clearInterval(this.timerInterval); }

  private updateTimerDisplay(): void {
    const m = String(Math.floor(this.timerSeconds / 60)).padStart(2, '0');
    const s = String(this.timerSeconds % 60).padStart(2, '0');
    this.timerDisplay = `${m}:${s}`;
  }

  get timerDanger(): boolean { return this.timerSeconds <= 30; }

  // ── Micro ─────────────────────────────────────────────

  async toggleMic(): Promise<void> {
    if (this.isRecording) {
      this.voiceSvc.stopRecording();
      this.isRecording = false;
    } else {
      try {
        await this.voiceSvc.startRecording();
        this.isRecording = true;
      } catch (e) {
        alert('Accès au microphone refusé. Veuillez taper votre réponse.');
      }
    }
  }

  // ── Nouvelle méthode pour gérer keydown ──────────────
  // Dans avatar-mode.component.ts, à la fin du fichier, ajoutez :
handleKeydown(event: any): void {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    this.sendAnswer();
  }
}
}
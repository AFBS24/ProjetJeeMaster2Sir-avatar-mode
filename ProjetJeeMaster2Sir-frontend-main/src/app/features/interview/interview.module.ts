import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule, Routes } from '@angular/router';

import { AvatarModeComponent } from './avatar-mode/avatar-mode.component';
import { VoiceModeComponent  } from './voice-mode/voice-mode.component';

const routes: Routes = [
  { path: 'avatar', component: AvatarModeComponent },
  { path: 'voice',  component: VoiceModeComponent  },
  { path: '',       redirectTo: 'avatar', pathMatch: 'full' },
];

@NgModule({
  declarations: [
    AvatarModeComponent,
    VoiceModeComponent,
  ],
  imports: [
    CommonModule,
    FormsModule,
    RouterModule.forChild(routes),
  ],
})
export class InterviewModule {}

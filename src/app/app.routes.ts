import { Routes } from '@angular/router';
import { LoginComponent } from './features/auth/login/login.component';
import { RegisterComponent } from './features/auth/register/register.component';
import { DashboardComponent } from './features/dashboard/dashboard.component';
import { ProfileComponent } from './features/profile/profile.component';

<<<<<<< HEAD
// AJOUTEZ CET IMPORT :
import { AvatarModeComponent } from './features/interview/avatar-mode/avatar-mode.component';

=======
>>>>>>> 46f83b2f7b777efb78ee9d39600da4e8e91ca51a
export const routes: Routes = [
  { path: 'login', component: LoginComponent },
  { path: 'register', component: RegisterComponent },
  { path: 'dashboard', component: DashboardComponent },
  { path: 'profile', component: ProfileComponent },
<<<<<<< HEAD
  
  // AJOUTEZ CETTE ROUTE :
  { path: 'avatar', component: AvatarModeComponent },
  
=======
>>>>>>> 46f83b2f7b777efb78ee9d39600da4e8e91ca51a
  { path: '', redirectTo: '/login', pathMatch: 'full' },
  { path: '**', redirectTo: '/login' }
];
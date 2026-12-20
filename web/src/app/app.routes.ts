import { Routes } from '@angular/router';
import { homeRedirectGuard, signedInGuard, signedOutGuard } from './core/guards';

export const routes: Routes = [
  { path: '', pathMatch: 'full', canActivate: [homeRedirectGuard], children: [] },
  {
    path: 'sign-in',
    title: 'Sign in · PantryPlan',
    canActivate: [signedOutGuard],
    loadComponent: () => import('./pages/sign-in/sign-in').then((m) => m.SignInPage),
  },
  {
    path: 'welcome',
    title: 'Set up your home · PantryPlan',
    canActivate: [signedInGuard],
    loadComponent: () => import('./pages/welcome/welcome').then((m) => m.WelcomePage),
  },
  {
    path: 'h/:householdId',
    canActivate: [signedInGuard],
    loadComponent: () => import('./pages/household/shell').then((m) => m.HouseholdShell),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'today' },
      {
        path: 'today',
        title: 'Today · PantryPlan',
        loadComponent: () => import('./pages/household/today-page').then((m) => m.TodayPage),
      },
      {
        path: 'list',
        title: 'Grocery list · PantryPlan',
        loadComponent: () => import('./pages/household/list-page').then((m) => m.ListPage),
      },
      {
        path: 'shop',
        title: 'Shopping · PantryPlan',
        loadComponent: () => import('./pages/household/shop-page').then((m) => m.ShopPage),
      },
      { path: 'meals', redirectTo: 'plan' },
      {
        path: 'plan',
        title: 'Meal plan · PantryPlan',
        loadComponent: () => import('./pages/household/meals-page').then((m) => m.MealsPage),
      },
      {
        path: 'fridge',
        title: 'Fridge · PantryPlan',
        loadComponent: () => import('./pages/household/fridge-page').then((m) => m.FridgePage),
      },
      {
        path: 'money',
        title: 'House money · PantryPlan',
        loadComponent: () => import('./pages/household/money-page').then((m) => m.MoneyPage),
      },
      {
        path: 'house',
        title: 'Household · PantryPlan',
        loadComponent: () => import('./pages/household/house-page').then((m) => m.HousePage),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];

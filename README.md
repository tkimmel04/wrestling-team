# Wrestling Team

Expo SDK 58 + React Native + TypeScript mobile app for iOS and Android. This first feature adds email accounts, coach/wrestler/parent roles, team creation, and joining a team with an invite code. Supabase provides authentication and a Postgres database with Row Level Security.

## Connect Supabase

1. Create a project at [supabase.com/dashboard](https://supabase.com/dashboard).
2. Open its **SQL Editor**. Paste the entire contents of `supabase/schema.sql` and run it once in a **new** project. It creates the profiles, teams, memberships, signup trigger, access policies, and team actions.
3. In the Supabase **Connect** dialog, copy the **Project URL** and **publishable key**. Do not use a secret or service role key in a mobile app.
4. Copy `.env.example` to `.env` in the project root and replace its two placeholders. The `.env` file is ignored by Git.
5. Restart Expo after changing `.env`.

Supabase email confirmation is normally enabled. After creating an account, follow the confirmation link in your email, then return to the app and sign in. The app will not create a team until that account is signed in.

## Run

Requires Node.js 22.13 or newer and npm. On Windows PowerShell use the `.cmd` forms:

```powershell
npm.cmd ci
npx.cmd expo start --clear
```

Scan the QR code with Expo Go. On a physical iPhone, sign in to the same Expo account in Expo Go and Expo CLI (`npx.cmd expo login`). If your phone cannot reach your computer on the same Wi-Fi, run `npx.cmd expo start --tunnel` instead.

## First flow

- Create an account as a coach, wrestler, or parent. A separate profile row captures the selected role at signup.
- A coach creates a team and sees its 16-character invite code on the home screen.
- Another account uses that code to join the team. Members see their joined teams.
- Signing out and reopening the app retains or clears the session as expected.

The team calendar, roster details, weight history, and parent-to-wrestler linking are next. **Do not invite children under 13 to create accounts yet**; this first beta flow has no parent-managed enrollment or consent process. The role selection is self-reported and is intended for a controlled pilot with known teams. Exact weight records are not collected in this version.

## Structure

- `src/app`: Expo Router screens and route guards.
- `src/lib`: Supabase client and session/profile state.
- `src/components`: shared mobile UI.
- `supabase/schema.sql`: database schema, Row Level Security, and team RPCs.

`EXPO_PUBLIC_` values are visible in the compiled app. The publishable key is designed for this; access restrictions belong in the database policies and functions.

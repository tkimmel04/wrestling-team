# WrestleOff

Expo SDK 58 + React Native + TypeScript mobile app for iOS and Android. This first feature adds email accounts, team-specific roles, team creation, and joining a team with an invite code. Supabase provides authentication and a Postgres database with Row Level Security.

## Upgrade an existing project

Run `supabase/migrations/001_team_roles.sql` once in the Supabase SQL Editor before using the updated app. Existing clients must update too. Owners become admins. Existing wrestlers keep their memberships. Review legacy parents and non-owner coaches with `select * from public.team_members where role = 'member'`. They keep ordinary team access. Fresh projects skip this migration.

After migration 001, run `supabase/migrations/002_team_logos.sql` once for existing projects. Fresh projects use schema.sql alone. Owners can select an image on the team card. Members can read the resized PNG (192 pixels maximum per side). Test with an owner and a wrestler on the same team, then confirm a nonmember cannot read the logo.

## Team calendar

Existing projects run supabase/migrations/003_team_events.sql once after the earlier migrations. Fresh projects use schema.sql alone. Owners add events from a selected date. Use Add weigh-in on an existing event to link it. Calendar shows all joined teams by default. Team cards open a filtered schedule. For practices, turn on Repeat weekly, choose weekdays and 1 to 52 weeks, then review or skip dates. Each week starts on the selected date. Saved occurrences are independent events in local time. All team members can read the schedule. Keep individual weights out of comments.

To verify, create a practice and linked weigh-in as owner, refresh as a wrestler and confirm both appear without creation controls. Check that another team cannot read them and a wrestler cannot insert events.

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

- Create one account. You can coach one team and wrestle for another.
- Any signed-in user can create a team, become its admin, and see its 16-character invite code on the home screen.
- Another account uses that code to join the team as a wrestler. Members see their joined teams.
- Signing out and reopening the app retains or clears the session as expected.

Roster details, weight history, and parent-to-wrestler linking are next. **Do not invite children under 13 to create accounts yet**; this first beta flow has no parent-managed enrollment or consent process. Exact weight records are not collected in this version.

## Structure

- `src/app`: Expo Router screens and route guards.
- `src/lib`: Supabase client and session/profile state.
- `src/components`: shared mobile UI.
- `supabase/schema.sql`: database schema, Row Level Security, and team RPCs.

`EXPO_PUBLIC_` values are visible in the compiled app. The publishable key is designed for this; access restrictions belong in the database policies and functions.

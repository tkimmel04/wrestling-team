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

## Messages

Existing Supabase projects run migrations/004_chats.sql and then migrations/005_chat_alerts.sql from the supabase directory, after 001-003. New projects run supabase/schema.sql once. This uses Supabase Storage, Realtime and pg_net. The private chat-files bucket is created by 004. The app uses only the existing publishable key. Never ship a service role key.

See Chat safety and activity below for migration 006 and posting restrictions. Team chat includes all current members, including legacy members, and exposes earlier team messages to new members. Direct and named rooms require both current membership and a participant match. Attachments use a short-lived 60-second download link. Treat links like private data. A file already downloaded cannot be recalled. Limit 10 MB per file. Use the + button to select a file. Messages and uploads currently have no automatic retention period.

### Phone alerts

1. Link the app to your own Expo project with npx eas-cli@latest init if it is not already linked. Confirm extra.eas.projectId in app.json. Choose your own unique Android package and iOS bundle identifier.
2. Configure [Expo push credentials](https://docs.expo.dev/push-notifications/push-notifications-setup/) for your target platforms. Android needs the matching Firebase configuration and FCM v1 credentials. iOS needs APNs credentials. The database sends to the standard Expo push endpoint. Projects with Expo enhanced push security enabled need server-side authorization added before delivery.
3. Use npx eas-cli@latest build:configure and build a new phone binary with npx eas-cli@latest build --profile preview --platform android or ios. Expo Go and web do not register for push.
4. On two signed-in phones, enable Settings > Chat notifications. Send a team message, a DM and a file. Verify the intended recipient sees a generic alert, the sender gets none, and disabling the switch stops alerts. Test a third account outside the private conversation. Sign-out ends registration for the session. Re-enable after signing in again.
5. Delivery is best effort. Check pg_net responses for Expo errors. No receipt processing or automated retries yet.

### Local SQL test

Run node tests/chat-sql.cjs with the absolute path to a PGlite 0.6.4 dist/index.cjs as its argument. This runs in memory, stubs Supabase auth, storage metadata and the outbound HTTP queue and sends no notifications. It does not validate live service configuration.

## Chat safety and activity

Existing projects apply supabase/migrations/006_chat_safety.sql once after 005. New projects use schema.sql only. Update all clients before the pilot. The migration adds no age records or external reporting service.

### Pilot rules

- Private messaging starts locked. A trusted operator verifies accounts outside the app. The signup checkbox, team ownership and self-selected roles do not establish age. Never ask for identity documents in chat.
- Direct messages allow two verified adults or two verified youth non-admin teammates. Two eligible posters in a team room follow the same rule. Existing participants retain readable history for reporting, subject to blocks and moderation.
- Named groups require three or more eligible participants and either two verified adults or entirely verified youth non-admin teammates. Team-wide rooms with three or more eligible posters stay open without verification. These rules cannot ensure someone else actually observes a conversation.
- Message Options lets a recipient report a message or block the sender globally. Report before blocking. Both directions lose visibility of each other's messages, reactions and attachments, and receive no alerts from each other. Other people in shared rooms can still see messages. Existing signed links can last 60 seconds. Downloaded copies cannot be revoked.
- Messages > Safety and moderation lets a team owner review reported text, filenames and reasons without reporter IDs, hide or dismiss posts, and suspend or restore posting on that team. Suspensions do not revoke reading. A user can unblock from Chat safety.
- The operator must monitor owner reports manually. There is no automated escalation. Assign someone independent of the teams to review the queue before inviting youth. Keep database administration restricted to trusted operators.

### Operator SQL

Use the Supabase SQL Editor with privileged access. After independently checking age, substitute the account UUID, verified band (adult or youth) and last valid date. For youth set the date no later than the day before their 18th birthday. Delete the verification row to revoke it. Expired rows grant no eligibility.

```sql
insert into public.chat_verification(user_id, band, valid_until)
values ('<account UUID>', '<verified band>', '<YYYY-MM-DD>')
on conflict (user_id) do update
set band = excluded.band, valid_until = excluded.valid_until;
```

Review unresolved reports about team owners. Never forward report details to an accused owner.

```sql
select a.id, a.created_at, a.reason, t.id as team_id, m.sender_id, m.id as message_id,
       m.body, m.file_name
from public.chat_reports a
join public.chat_messages m on m.id = a.message_id
join public.chat_rooms r on r.id = m.room_id
join public.teams t on t.id = r.team_id
where m.sender_id = t.owner_id and a.resolved_at is null
order by a.created_at;
```

After review, record the disposition in your restricted operations process. For a violation, hide the post and suspend the owner from posting if warranted. Resolve the report after review. For a dismissal use only the final update.

```sql
update public.chat_messages set hidden = true where id = '<message UUID>';
insert into public.chat_mutes(team_id, target) values ('<team UUID>', '<sender UUID>') on conflict do nothing;
update public.chat_reports set resolved_at = now() where id = '<report UUID>';
```

### Device checks

With two verified adults and a third teammate, check room and tab badges, foreground read state, typing expiry, reaction toggles, preview downloads, block and unblock, reports and moderation. Check a restricted pair cannot post text, react or upload files. Typing and reaction updates poll only the open foreground room every 2.5 seconds. Typing expires after five seconds. The app sends a typing flag only. Existing history starts unread until the latest visible message is opened.

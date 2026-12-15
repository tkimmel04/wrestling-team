# Wrestling Team

Mobile foundation for a wrestling team management app. Built with Expo SDK 58, React Native, TypeScript, and Expo Router for iOS and Android.

## Run locally

Requires Node.js and npm.

```bash
npm install
npx expo start
```

Scan the QR code with Expo Go on a phone, or use the Android emulator. From the Expo terminal, press `w` to preview the screen in a browser. Expo Go is suitable for this initial screen; native modules added later may require a development build.

## Project layout

- `src/app/_layout.tsx`: root navigation stack.
- `src/app/index.tsx`: initial screen.
- `app.json`: mobile app identity and native configuration.

## Planned first release

- Accounts for coaches, wrestlers, and linked parents.
- Team creation and invitations.
- Practices with weekly recurrence and per-date edits.
- Meets and duals on the team calendar.
- Roster with weight class and restricted exact weight history.

The initial screen is a placeholder. Account, calendar, roster, and weight functionality are not implemented yet. Authorization for exact weights must be enforced in the future backend, not just hidden in the app interface.

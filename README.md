# Sajel Nharek

Sajel Nharek is a dark-mode, offline-first personal tracker for daily notes, strength training, and nutrition. It is built with React Native and Expo and runs on Android, iOS, and the web.

## What the app does

### Calendar

- Browse months and years and see each month laid out Monday through Sunday.
- Tap a day to cycle its status between empty, completed, and failed.
- Long-press a day to open its note editor.
- Review monthly completion totals and percentage.

### Workout

- Organize exercises under built-in or custom muscle groups.
- Add, edit, and delete exercises; track exercise notes, reps, and working weight.
- Tap an exercise or set to open the full exercise editor.
- Use the weight controls to adjust weight by 2.5 kg, or by 4 kg for the configured muscle groups and exercises.
- Long-press and drag an exercise to reorder it within its muscle group.

### Nutrition

- Log weigh-ins and view a graph of the latest seven entries. Delete weigh-ins from the history.
- Save foods as reusable quick-add buttons with a name, carbs in grams, and optional calories; tap a button to log that food for today.
- Tap a food in today's entries to edit its name, carbs, or calories. Empty calorie values are excluded from the calorie total.
- See today's carb and calorie totals and the current week's carb total.
- Set a daily carb goal. Tap the centered green goal value to edit it and see whether today's total has reached or exceeded it.
- Delete today's food entries; totals update when an entry is removed.

## Data and privacy

The calendar, workout, and nutrition screens store their data locally on the device with AsyncStorage. The project does not configure user accounts or cloud synchronization, so saved entries are not shared between devices automatically.

## Project structure

```text
src/
  app/
    _layout.tsx       Expo Router stack and app-wide providers
    index.tsx         Calendar and day-note screen (/)
    workout.tsx       Exercise tracking screen (/workout)
    nutrition.tsx     Weight and food tracking screen (/nutrition)
    explore.tsx       Expo starter/demo screen
  components/
    app-bottom-nav.tsx Shared Calendar, Workout, and Nutrition navigation
assets/
  images/             App and platform icons
app.json              Expo app configuration
eas.json              EAS Build profiles
```

Each main screen owns its data model and local storage key. The root layout sets up Expo Router, the status bar, and gesture handling; the shared bottom navigation links the three main screens.

## Run the app

Install dependencies and start Expo:

```bash
npm install
npx expo start
```

Scan the QR code with Expo Go to open the app on a phone. Press `w` in the Expo terminal to run the web version, or use `npm run android` / `npm run ios` with the corresponding development environment installed.

## Build

Android and iOS cloud builds are configured in `eas.json`. For example, to create the production Android build:

```bash
npx eas build --platform android --profile production
```

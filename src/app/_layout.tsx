import * as Notifications from 'expo-notifications';
import { router, Stack } from 'expo-router';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import {
  getIgnoreActionIdentifier,
  ignoreDayReminder,
  syncDailyReminders,
} from '@/lib/day-reminders';

const BACKGROUND_COLOR = '#08090B';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export default function TabLayout() {
  useEffect(() => {
    if (Platform.OS === 'web') return;

    const handleResponse = async (response: Notifications.NotificationResponse) => {
      const data = response.notification.request.content.data;
      if (!data || (data.kind !== 'day-reminder' && data.kind !== 'test-reminder')) return;

      if (
        data.kind === 'day-reminder' &&
        response.actionIdentifier === getIgnoreActionIdentifier() &&
        typeof data.dayKey === 'string'
      ) {
        await ignoreDayReminder(data.dayKey);
      } else {
        router.replace('/');
      }
      await Notifications.clearLastNotificationResponseAsync();
    };

    const reportError = (error: unknown) => {
      console.error('Could not process a daily reminder notification.', error);
    };

    void syncDailyReminders().catch(reportError);
    void Notifications.getLastNotificationResponseAsync()
      .then((response) => (response ? handleResponse(response) : undefined))
      .catch(reportError);

    const responseSubscription = Notifications.addNotificationResponseReceivedListener((response) => {
      void handleResponse(response).catch(reportError);
    });
    const appStateSubscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void syncDailyReminders().catch(reportError);
    });

    return () => {
      responseSubscription.remove();
      appStateSubscription.remove();
    };
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: BACKGROUND_COLOR }}>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: BACKGROUND_COLOR },
        }}
      />
    </GestureHandlerRootView>
  );
}

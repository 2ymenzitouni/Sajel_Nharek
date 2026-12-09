import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

const BACKGROUND_COLOR = '#08090B';

export default function TabLayout() {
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

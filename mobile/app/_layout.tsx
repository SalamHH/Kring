import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from '@expo-google-fonts/inter';
import { SpaceGrotesk_600SemiBold, SpaceGrotesk_700Bold } from '@expo-google-fonts/space-grotesk';
import Feather from '@expo/vector-icons/Feather';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { useIntroPassed } from '@/lib/intro';
import { introStore } from '@/lib/introFile';
import { configureForegroundNotifications } from '@/lib/push';
import { usePushLinks } from '@/lib/pushLinks';
import { color } from '@/theme/tokens';

SplashScreen.preventAutoHideAsync();
configureForegroundNotifications();

export default function RootLayout() {
  // The keys are the font family names used in theme/tokens.ts.
  const [loaded, error] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    SpaceGrotesk_600SemiBold,
    SpaceGrotesk_700Bold,
    ...Feather.font,
    ...Ionicons.font,
  });

  useEffect(() => {
    if (error) console.warn('fonts failed to load; using system fonts', error);
    if (loaded || error) SplashScreen.hideAsync();
  }, [loaded, error]);

  // Until «Kom i gang», only the intro is reachable, so nothing calls the API (D5).
  const introPassed = useIntroPassed(introStore);

  // A tapped push opens Hendelse, once the stack below is rendered.
  usePushLinks(loaded || !!error);

  if (!loaded && !error) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.bg } }}>
        <Stack.Protected guard={!introPassed}>
          <Stack.Screen name="intro" />
        </Stack.Protected>
        <Stack.Protected guard={introPassed}>
          <Stack.Screen name="index" />
          {/* Every screen is a pushed card, so a swipe from the left edge goes back (#56). On Nytt sted
              and Rediger sted that drops unsaved changes, as «Avbryt» does. */}
          <Stack.Screen name="place/new" />
          <Stack.Screen name="place/[id]" />
          <Stack.Screen name="place/[id]/events" />
          <Stack.Screen name="event/[id]" />
          <Stack.Screen name="map" options={{ presentation: 'fullScreenModal', gestureEnabled: false }} />
          <Stack.Screen name="digest" />
          <Stack.Screen name="settings/index" />
          <Stack.Screen name="settings/licenses" />
          <Stack.Screen name="settings/delete" />
        </Stack.Protected>
      </Stack>
    </GestureHandlerRootView>
  );
}

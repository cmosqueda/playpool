import { Ionicons } from '@expo/vector-icons';
import { Stack, type ErrorBoundaryProps } from 'expo-router';
import { SQLiteProvider, type SQLiteDatabase } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { CatalogProvider } from '@/components/catalog-provider';
import { holdNativeSplash, SplashOverlay } from '@/components/splash';
import { ToastViewport } from '@/components/toast';
import { initializeLibrary } from '@/db/connection';
import { opalColors, ThemeProvider, useTheme } from '@/theme';

holdNativeSplash();

/** Rendered outside the theme provider, so it uses the static Opal palette. */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: opalColors.bg }}>
      <View style={{ padding: 24, gap: 14 }}>
        <Text accessibilityRole="header" style={{ color: opalColors.text, fontSize: 26, fontWeight: '700' }}>Could not open PlayPool</Text>
        <Text style={{ color: opalColors.red, fontSize: 15, lineHeight: 21 }}>{error.message}</Text>
        <Pressable
          accessibilityRole="button"
          onPress={retry}
          style={{ alignSelf: 'flex-start', backgroundColor: opalColors.primary, borderRadius: 999, paddingHorizontal: 20, paddingVertical: 12 }}
        >
          <Text style={{ color: opalColors.onPrimary, fontWeight: '600' }}>Try again</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

function Shell() {
  const { colors, motion } = useTheme();
  const [dbReady, setDbReady] = useState(false);
  const [fontsReady, setFontsReady] = useState(false);

  useEffect(() => {
    Ionicons.loadFont().catch(() => {}).finally(() => setFontsReady(true));
  }, []);

  const onInit = useCallback(async (database: SQLiteDatabase) => {
    await initializeLibrary(database);
    setDbReady(true);
  }, []);

  const slide = motion.enabled ? 'slide_from_right' : 'none';
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <CatalogProvider>
        <SQLiteProvider databaseName="playpool.db" onInit={onInit}>
          <StatusBar style={colors.dark ? 'light' : 'dark'} />
          <Stack
            screenOptions={{
              contentStyle: { backgroundColor: colors.bg },
              headerStyle: { backgroundColor: colors.bg },
              headerTintColor: colors.text,
              headerShadowVisible: false,
              animation: slide,
            }}
          >
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen name="media/[type]/[id]" options={{ title: '', animation: motion.enabled ? 'fade_from_bottom' : 'none' }} />
            <Stack.Screen name="watch" options={{ title: 'Watch', animation: motion.enabled ? 'slide_from_bottom' : 'none' }} />
          </Stack>
        </SQLiteProvider>
      </CatalogProvider>
      <ToastViewport />
      <SplashOverlay ready={dbReady && fontsReady} />
    </View>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <Shell />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

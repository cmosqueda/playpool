import { Stack, type ErrorBoundaryProps } from 'expo-router';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CatalogProvider } from '@/components/catalog-provider';
import { Action, styles } from '@/components/library-ui';
import { initializeLibrary } from '@/db/connection';
import { colors } from '@/theme';

export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.content}>
        <Text accessibilityRole="header" style={styles.heading}>Could not open PlayPool</Text>
        <Text style={styles.error}>{error.message}</Text>
        <View style={styles.actions}><Action label="Try again" onPress={retry} /></View>
      </View>
    </SafeAreaView>
  );
}

export default function RootLayout() {
  return (
    <CatalogProvider>
      <SQLiteProvider databaseName="playpool.db" onInit={initializeLibrary}>
        <StatusBar style="light" />
        <Stack
          screenOptions={{
            contentStyle: { backgroundColor: colors.bg },
            headerStyle: { backgroundColor: colors.bg },
            headerTintColor: colors.text,
            headerShadowVisible: false,
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="media/[type]/[id]" options={{ title: '' }} />
          <Stack.Screen name="watch" options={{ title: 'Watch' }} />
          <Stack.Screen name="playback-check" options={{ title: 'Playback check' }} />
        </Stack>
      </SQLiteProvider>
    </CatalogProvider>
  );
}

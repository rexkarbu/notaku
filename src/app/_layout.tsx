import {
  PlusJakartaSans_500Medium,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/plus-jakarta-sans';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { SQLiteProvider, type SQLiteDatabase } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { Colors, Radius, Sizes, Spacing, Typography } from '@/constants/theme';
import { DATABASE_NAME, migrateDatabase, seedSampleProducts } from '@/db';
import { formatFriendlyError } from '@/utils/feedback';

void SplashScreen.preventAutoHideAsync();

async function initializeDatabase(db: SQLiteDatabase): Promise<void> {
  await migrateDatabase(db);
  await seedSampleProducts(db);
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    PlusJakartaSans_500Medium,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  });

  const [dbError, setDbError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion);
    const subscription = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      setReduceMotion
    );
    return () => {
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (fontsLoaded || fontError) {
      void SplashScreen.hideAsync();
    }
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) {
    return null;
  }

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      {dbError ? (
        <View style={styles.errorContainer}>
          <Text style={styles.errorTitle}>Database tidak dapat dibuka</Text>
          <Text style={styles.errorMessage}>{dbError}</Text>
          <Pressable
            style={({ pressed }) => [
              styles.retryButton,
              pressed && styles.retryButtonPressed,
            ]}
            onPress={() => {
              setDbError(null);
              setRetryKey((prev) => prev + 1);
            }}
            accessibilityRole="button"
            accessibilityLabel="Coba muat ulang database"
          >
            <Text style={styles.retryButtonText}>Coba Lagi</Text>
          </Pressable>
        </View>
      ) : (
        <SQLiteProvider
          key={retryKey}
          databaseName={DATABASE_NAME}
          onInit={initializeDatabase}
          onError={(error) =>
            setDbError(
              formatFriendlyError(
                error,
                'Gagal menyiapkan database lokal. Coba buka ulang aplikasi.'
              )
            )
          }
        >
          <Stack
            screenOptions={{
              headerShown: false,
              animation: reduceMotion ? 'none' : 'default',
              contentStyle: { backgroundColor: Colors.kertas },
            }}
          />
        </SQLiteProvider>
      )}
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  errorContainer: {
    flex: 1,
    backgroundColor: Colors.kertas,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.xl,
    gap: Spacing.md,
  },
  errorTitle: {
    ...Typography.screenTitle,
    color: Colors.arang,
    textAlign: 'center',
  },
  errorMessage: {
    ...Typography.body,
    color: Colors.abu,
    textAlign: 'center',
  },
  retryButton: {
    minHeight: Sizes.primaryButtonHeight,
    paddingHorizontal: Spacing.xl,
    borderRadius: Radius.button,
    backgroundColor: Colors.tinta,
    justifyContent: 'center',
    alignItems: 'center',
  },
  retryButtonPressed: {
    backgroundColor: Colors.tintaPressed,
  },
  retryButtonText: {
    ...Typography.bodyBold,
    color: Colors.putih,
  },
});

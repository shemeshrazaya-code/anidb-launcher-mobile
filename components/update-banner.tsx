import * as Linking from 'expo-linking';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Brand } from '@/constants/theme';
import { useAppUpdate } from '@/src/services/app-update';

export function UpdateBanner() {
  const { bannerVisible, offer, dismiss } = useAppUpdate();
  if (!bannerVisible || !offer) return null;

  return (
    <View style={styles.banner}>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={`Update available, version ${offer.version}`}
        onPress={() => {
          Linking.openURL(offer.url).catch(() => {});
        }}
        style={styles.copy}>
        <ThemedText style={styles.title}>Update available · v{offer.version}</ThemedText>
        <ThemedText style={styles.action}>Download</ThemedText>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Dismiss update"
        hitSlop={8}
        onPress={() => {
          dismiss().catch(() => {});
        }}
        style={styles.dismiss}>
        <ThemedText style={styles.dismissText}>×</ThemedText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    marginBottom: 8,
    paddingLeft: 14,
    paddingRight: 6,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(139,92,246,0.45)',
    backgroundColor: 'rgba(139,92,246,0.16)',
    gap: 8,
  },
  copy: { flex: 1, gap: 2 },
  title: { fontSize: 14, fontWeight: '700' },
  action: { fontSize: 12, color: Brand.primaryLight, fontWeight: '700' },
  dismiss: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dismissText: { fontSize: 22, lineHeight: 24, fontWeight: '600', opacity: 0.8 },
});

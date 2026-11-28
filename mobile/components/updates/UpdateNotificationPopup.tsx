import React, { useSyncExternalStore } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { createThemedStyles, useTheme } from '../../services/theme';
import {
  applyDownloadedUpdate,
  dismissUpdateNotification,
  getAppUpdateState,
  subscribeAppUpdate,
  updateNotificationCopy,
} from '../../services/appUpdates';
import { Radius, Space } from '../../utils/theme';

export function UpdateNotificationPopup({ blocked = false }: { blocked?: boolean }) {
  const state = useSyncExternalStore(subscribeAppUpdate, getAppUpdateState, getAppUpdateState);
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const { colors } = theme;
  const styles = useStyles(theme);

  if (blocked || !state.visible) {
    return null;
  }

  const copy = updateNotificationCopy(state.phase);
  if (!copy) {
    return null;
  }

  const isReady = state.phase === 'ready';
  const isBusy = state.phase === 'downloading' || state.phase === 'restarting';

  return (
    <View
      pointerEvents="box-none"
      style={[styles.overlay, { top: Math.max(insets.top, Space.sm) + Space.xs }]}
    >
      <View
        style={styles.card}
        accessibilityLiveRegion="polite"
        accessibilityRole="alert"
      >
        <View style={styles.row}>
          <View style={[styles.badge, isReady ? styles.badgeReady : styles.badgeBusy]}>
            <Ionicons
              name={isReady ? 'checkmark-circle-outline' : 'cloud-download-outline'}
              size={18}
              color={isReady ? colors.income : colors.ink}
            />
          </View>
          <View style={styles.copy}>
            <Text style={styles.title} numberOfLines={1}>
              {copy.title}
            </Text>
            <Text style={styles.subtitle} numberOfLines={2}>
              {copy.subtitle}
            </Text>
          </View>
          {isBusy ? (
            <ActivityIndicator size="small" color={colors.inkMuted} style={styles.spinner} />
          ) : null}
        </View>

        {isReady ? (
          <View style={styles.actions}>
            <Pressable
              disabled={false}
              onPress={dismissUpdateNotification}
              accessibilityRole="button"
              accessibilityLabel="Nanti"
              style={({ pressed }) => [
                styles.button,
                styles.laterButton,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.laterLabel}>Nanti</Text>
            </Pressable>
            <Pressable
              disabled={false}
              onPress={() => applyDownloadedUpdate()}
              accessibilityRole="button"
              accessibilityLabel="Terapkan"
              style={({ pressed }) => [
                styles.button,
                styles.applyButton,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.applyLabel}>Terapkan</Text>
            </Pressable>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const useStyles = createThemedStyles(({ colors, type }) =>
  StyleSheet.create({
    overlay: {
      position: 'absolute',
      left: Space.md,
      right: Space.md,
      zIndex: 90,
      alignItems: 'center',
    },
    card: {
      width: '100%',
      maxWidth: 480,
      backgroundColor: colors.surface,
      borderColor: colors.lineStrong,
      borderWidth: 1,
      borderRadius: Radius.block,
      padding: Space.md,
      gap: Space.sm,
      shadowColor: colors.shadowRaised,
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.16,
      shadowRadius: 14,
      elevation: 6,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Space.sm,
    },
    badge: {
      width: 34,
      height: 34,
      borderRadius: Radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
    },
    badgeBusy: {
      backgroundColor: colors.inkTint,
    },
    badgeReady: {
      backgroundColor: colors.incomeTint,
    },
    copy: {
      flex: 1,
      gap: 2,
    },
    title: {
      ...type.bodyStrong,
      fontSize: 14,
      lineHeight: 19,
    },
    subtitle: {
      ...type.caption,
      color: colors.inkSoft,
    },
    spinner: {
      marginLeft: Space.xs,
    },
    actions: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      gap: Space.sm,
      paddingTop: Space.xs,
      borderTopWidth: 1,
      borderTopColor: colors.line,
    },
    button: {
      minHeight: 36,
      paddingHorizontal: Space.lg,
      borderRadius: Radius.control,
      alignItems: 'center',
      justifyContent: 'center',
    },
    laterButton: {
      backgroundColor: colors.surfaceAlt,
      borderWidth: 1,
      borderColor: colors.lineStrong,
    },
    applyButton: {
      backgroundColor: colors.ink,
    },
    laterLabel: {
      ...type.caption,
      color: colors.ink,
      fontSize: 13,
    },
    applyLabel: {
      ...type.caption,
      color: colors.onInk,
      fontSize: 13,
    },
    pressed: {
      opacity: 0.78,
    },
  })
);

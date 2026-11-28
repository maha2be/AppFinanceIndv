import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ShoppingListItem } from '../../types';
import { createThemedStyles, useTheme } from '../../services/theme';
import { formatRupiah } from '../../utils/formatRupiah';
import { Fonts, Space } from '../../utils/theme';
import { Card } from '../ui/Card';

interface ShoppingListGroupCardProps {
  groupName: string;
  subtotal: number;
  items: ShoppingListItem[];
  togglingId: number | null;
  onToggleItem: (item: ShoppingListItem) => void;
  onEditItem: (item: ShoppingListItem) => void;
}

export function ShoppingListGroupCard({
  groupName,
  subtotal,
  items,
  togglingId,
  onToggleItem,
  onEditItem,
}: ShoppingListGroupCardProps) {
  const theme = useTheme();
  const { colors } = theme;
  const styles = useStyles(theme);

  return (
    <View style={styles.groupSection}>
      <View style={styles.groupHeader}>
        <Text style={styles.groupTitle}>{groupName}</Text>
        <Text style={styles.groupSubtotal}>{formatRupiah(subtotal)}</Text>
      </View>
      <Card style={styles.groupCard} padded={false}>
        {items.map((item, idx) => {
          const isLast = idx === items.length - 1;
          const busy = togglingId === item.id;
          return (
            <View key={item.id} style={[styles.itemRow, isLast && styles.lastRow]}>
              <Pressable
                onPress={() => onToggleItem(item)}
                disabled={busy}
                style={styles.checkHit}
                accessibilityRole="checkbox"
                accessibilityLabel={`Centang ${item.name}`}
                accessibilityState={{ checked: item.is_checked, busy }}
              >
                <View style={[styles.checkBox, item.is_checked && styles.checkBoxChecked]}>
                  {busy ? (
                    <ActivityIndicator
                      size="small"
                      color={item.is_checked ? colors.onInk : colors.inkMuted}
                    />
                  ) : item.is_checked ? (
                    <Ionicons name="checkmark" size={14} color={colors.onInk} />
                  ) : null}
                </View>
              </Pressable>

              <Pressable
                onPress={() => onEditItem(item)}
                style={styles.itemBody}
                accessibilityRole="button"
                accessibilityLabel={`Edit ${item.name}`}
              >
                <View style={styles.itemNameCol}>
                  <Text
                    style={[styles.itemName, item.is_checked && styles.itemNameChecked]}
                    numberOfLines={2}
                  >
                    {item.name}
                  </Text>
                  {item.transaction_id !== null && item.transaction_id !== undefined ? (
                    <Text style={styles.itemBadge}>Tercatat</Text>
                  ) : null}
                </View>
                <Text style={[styles.itemPrice, item.price == null && styles.itemPriceMuted]}>
                  {item.price != null ? formatRupiah(item.price) : 'Rp -'}
                </Text>
              </Pressable>
            </View>
          );
        })}
      </Card>
    </View>
  );
}

const useStyles = createThemedStyles(({ colors, type }) =>
  StyleSheet.create({
    groupSection: {
      marginBottom: Space.lg,
    },
    groupHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: Space.xs,
    },
    groupTitle: {
      ...type.caption,
      fontFamily: Fonts.semibold,
      color: colors.ink,
    },
    groupSubtotal: {
      fontFamily: Fonts.semibold,
      fontSize: 12,
      lineHeight: 16,
      color: colors.inkSoft,
      fontVariant: ['tabular-nums'],
    },
    groupCard: {
      overflow: 'hidden',
    },
    itemRow: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 52,
      paddingRight: Space.md,
      borderBottomWidth: 1,
      borderBottomColor: colors.line,
    },
    lastRow: {
      borderBottomWidth: 0,
    },
    checkHit: {
      width: 48,
      height: 52,
      alignItems: 'center',
      justifyContent: 'center',
    },
    checkBox: {
      width: 22,
      height: 22,
      borderRadius: 6,
      borderWidth: 1.5,
      borderColor: colors.lineStrong,
      alignItems: 'center',
      justifyContent: 'center',
    },
    checkBoxChecked: {
      backgroundColor: colors.ink,
      borderColor: colors.ink,
    },
    itemBody: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: Space.sm,
      paddingVertical: Space.sm,
    },
    itemNameCol: {
      flex: 1,
      minWidth: 0,
      gap: 2,
    },
    itemName: {
      ...type.body,
    },
    itemNameChecked: {
      textDecorationLine: 'line-through',
      color: colors.inkMuted,
    },
    itemBadge: {
      ...type.micro,
      color: colors.income,
    },
    itemPrice: {
      ...type.bodyStrong,
      fontVariant: ['tabular-nums'],
    },
    itemPriceMuted: {
      color: colors.inkMuted,
      fontFamily: Fonts.regular,
    },
  })
);

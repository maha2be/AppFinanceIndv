import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { TransactionSort } from '../../types';
import { SORT_OPTIONS } from '../../utils/transactionBrowser';
import { createThemedStyles, useTheme } from '../../services/theme';
import { Fonts, Radius, Space } from '../../utils/theme';
import { Sheet } from '../ui/Sheet';

interface TransactionSortSheetProps {
  visible: boolean;
  sort: TransactionSort;
  onSelect: (nextSort: TransactionSort) => void;
  onClose: () => void;
}

export function TransactionSortSheet({
  visible,
  sort,
  onSelect,
  onClose,
}: TransactionSortSheetProps) {
  const theme = useTheme();
  const { colors } = theme;
  const styles = useStyles(theme);

  if (!visible) return null;

  return (
    <Sheet visible={visible} onClose={onClose} title="Urutkan transaksi">
      <View style={styles.sortList}>
        {SORT_OPTIONS.map((option) => {
          const selected = sort === option.key;
          return (
            <Pressable
              key={option.key}
              testID={`sort-${option.key}`}
              onPress={() => onSelect(option.key)}
              disabled={false}
              accessibilityRole="button"
              accessibilityLabel={option.label}
              accessibilityState={{ selected }}
              style={({ pressed }) => [
                styles.sortOption,
                selected && styles.sortOptionSelected,
                pressed ? styles.pressed : null,
              ]}
            >
              <Text
                style={[
                  styles.sortOptionText,
                  selected && styles.sortOptionTextSelected,
                ]}
              >
                {option.label}
              </Text>
              {selected ? <Ionicons name="checkmark" size={18} color={colors.ink} /> : null}
            </Pressable>
          );
        })}
      </View>
    </Sheet>
  );
}

const useStyles = createThemedStyles(({ colors }) => StyleSheet.create({
  sortList: {
    paddingVertical: Space.xs,
  },
  sortOption: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Space.sm,
    paddingHorizontal: Space.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  sortOptionSelected: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: Radius.control,
  },
  sortOptionText: {
    fontFamily: Fonts.regular,
    fontSize: 15,
    lineHeight: 21,
    color: colors.ink,
  },
  sortOptionTextSelected: {
    fontFamily: Fonts.semibold,
  },
  pressed: {
    opacity: 0.75,
  },
}));

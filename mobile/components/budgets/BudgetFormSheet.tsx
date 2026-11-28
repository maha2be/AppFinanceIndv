import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { BudgetOverview, Category } from '../../types';
import { createThemedStyles, useTheme } from '../../services/theme';
import { Fonts, Space } from '../../utils/theme';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { Input } from '../ui/Input';
import { Sheet } from '../ui/Sheet';

const THRESHOLD_OPTIONS = [75, 80, 90] as const;

interface BudgetFormSheetProps {
  visible: boolean;
  editingId: number | null;
  selectedCategoryId: number | null;
  amountInput: string;
  threshold: number;
  formError: string | null;
  saving: boolean;
  categories: Category[];
  overview: BudgetOverview | null;
  onSelectCategory: (categoryId: number | null) => void;
  onChangeAmount: (value: string) => void;
  onSelectThreshold: (pct: number) => void;
  onSave: () => void;
  onDelete: () => void;
  onClose: () => void;
}

export function BudgetFormSheet({
  visible,
  editingId,
  selectedCategoryId,
  amountInput,
  threshold,
  formError,
  saving,
  categories,
  onSelectCategory,
  onChangeAmount,
  onSelectThreshold,
  onSave,
  onDelete,
  onClose,
}: BudgetFormSheetProps) {
  const theme = useTheme();
  const styles = useStyles(theme);

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={editingId !== null ? 'Ubah anggaran' : 'Atur anggaran'}
      footer={
        <>
          <Button title="Simpan" loading={saving} onPress={onSave} size="lg" />
          {editingId !== null ? (
            <Button
              title="Hapus anggaran"
              variant="danger"
              onPress={onDelete}
              disabled={saving}
            />
          ) : null}
          <Button title="Batal" variant="ghost" onPress={onClose} disabled={saving} />
        </>
      }
    >
      <ScrollView
        style={styles.sheetScroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {formError ? (
          <Text style={styles.formError} accessibilityLiveRegion="polite">
            {formError}
          </Text>
        ) : null}

        <Text style={styles.fieldLabel}>Target anggaran</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chips}
          keyboardShouldPersistTaps="handled"
        >
          <Chip
            label="Total bulanan"
            selected={selectedCategoryId === null}
            onPress={() => onSelectCategory(null)}
          />
          {categories.map((cat) => (
            <Chip
              key={cat.id}
              label={cat.name}
              selected={selectedCategoryId === cat.id}
              onPress={() => onSelectCategory(cat.id)}
            />
          ))}
        </ScrollView>

        <Input
          label="Batas bulanan"
          placeholder="1500000"
          value={amountInput}
          onChangeText={onChangeAmount}
          keyboardType="numeric"
          leading="Rp"
          editable={!saving}
          accessibilityLabel="Nominal batas anggaran"
        />

        <Text style={styles.fieldLabel}>Peringatkan saat pemakaian mencapai</Text>
        <View style={styles.thresholdRow}>
          {THRESHOLD_OPTIONS.map((pct) => (
            <Chip
              key={pct}
              label={`${pct}%`}
              selected={threshold === pct}
              onPress={() => onSelectThreshold(pct)}
            />
          ))}
        </View>
      </ScrollView>
    </Sheet>
  );
}

const useStyles = createThemedStyles(({ colors, type }) =>
  StyleSheet.create({
    sheetScroll: {
      flexGrow: 0,
      flexShrink: 1,
    },
    formError: {
      ...type.caption,
      color: colors.danger,
      marginBottom: Space.md,
    },
    fieldLabel: {
      fontFamily: Fonts.medium,
      fontSize: 12,
      lineHeight: 16,
      color: colors.inkSoft,
      marginBottom: Space.xs,
    },
    chips: {
      flexDirection: 'row',
      gap: Space.sm,
      paddingBottom: Space.md,
    },
    thresholdRow: {
      flexDirection: 'row',
      gap: Space.sm,
      paddingBottom: Space.sm,
    },
  })
);

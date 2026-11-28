import React from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { createThemedStyles, useTheme } from '../../services/theme';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { Input } from '../ui/Input';
import { Sheet } from '../ui/Sheet';
import { Fonts, Space } from '../../utils/theme';

interface ShoppingListItemSheetProps {
  visible: boolean;
  isEditing: boolean;
  itemGroup: string;
  itemName: string;
  itemPrice: string;
  itemError: string | null;
  saving: boolean;
  groupSuggestions: string[];
  onChangeGroup: (value: string) => void;
  onChangeName: (value: string) => void;
  onChangePrice: (value: string) => void;
  onSave: () => void;
  onDelete: () => void;
  onClose: () => void;
}

export function ShoppingListItemSheet({
  visible,
  isEditing,
  itemGroup,
  itemName,
  itemPrice,
  itemError,
  saving,
  groupSuggestions,
  onChangeGroup,
  onChangeName,
  onChangePrice,
  onSave,
  onDelete,
  onClose,
}: ShoppingListItemSheetProps) {
  const theme = useTheme();
  const styles = useStyles(theme);

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={isEditing ? 'Edit item' : 'Tambah item'}
      footer={
        <>
          <Button title="Simpan" loading={saving} onPress={onSave} size="lg" />
          {isEditing ? (
            <Button
              title="Hapus item"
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
        {itemError ? (
          <Text style={styles.formError} accessibilityLiveRegion="polite">
            {itemError}
          </Text>
        ) : null}

        <Text style={styles.chipLabel}>Grup kebutuhan</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chips}
          keyboardShouldPersistTaps="handled"
        >
          {groupSuggestions.map((g) => (
            <Chip
              key={g}
              label={g}
              selected={itemGroup.trim() === g}
              onPress={() => onChangeGroup(g)}
            />
          ))}
        </ScrollView>

        <Input
          label="Nama grup"
          placeholder="Misalnya: Kebutuhan Dapur"
          value={itemGroup}
          onChangeText={onChangeGroup}
          maxLength={60}
          editable={!saving}
          accessibilityLabel="Nama grup item"
        />
        <Input
          label="Nama item & takaran"
          placeholder="Misalnya: Beras 10 kg"
          value={itemName}
          onChangeText={onChangeName}
          maxLength={120}
          editable={!saving}
          accessibilityLabel="Nama item belanja"
        />
        <Input
          label="Harga perkiraan / aktual (opsional)"
          placeholder="Kosongkan jika belum ada harga"
          value={itemPrice}
          onChangeText={onChangePrice}
          keyboardType="numeric"
          leading="Rp"
          editable={!saving}
          accessibilityLabel="Harga item belanja"
        />
      </ScrollView>
    </Sheet>
  );
}

interface ShoppingListMetaSheetProps {
  visible: boolean;
  title: string;
  budget: string;
  notes: string;
  error: string | null;
  saving: boolean;
  onChangeTitle: (value: string) => void;
  onChangeBudget: (value: string) => void;
  onChangeNotes: (value: string) => void;
  onSave: () => void;
  onClose: () => void;
}

export function ShoppingListMetaSheet({
  visible,
  title,
  budget,
  notes,
  error,
  saving,
  onChangeTitle,
  onChangeBudget,
  onChangeNotes,
  onSave,
  onClose,
}: ShoppingListMetaSheetProps) {
  const theme = useTheme();
  const styles = useStyles(theme);

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Edit daftar belanja"
      footer={
        <>
          <Button title="Simpan" loading={saving} onPress={onSave} size="lg" />
          <Button title="Batal" variant="ghost" onPress={onClose} disabled={saving} />
        </>
      }
    >
      <ScrollView
        style={styles.sheetScroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {error ? (
          <Text style={styles.formError} accessibilityLiveRegion="polite">
            {error}
          </Text>
        ) : null}

        <Input
          label="Judul"
          value={title}
          onChangeText={onChangeTitle}
          maxLength={100}
          editable={!saving}
          accessibilityLabel="Edit judul daftar"
        />
        <Input
          label="Target budget (opsional)"
          placeholder="500000"
          value={budget}
          onChangeText={onChangeBudget}
          keyboardType="numeric"
          leading="Rp"
          editable={!saving}
          accessibilityLabel="Edit target budget"
        />
        <Input
          label="Catatan stok / pengingat"
          placeholder="Masih ada: deodorant, tisu..."
          value={notes}
          onChangeText={onChangeNotes}
          multiline
          maxLength={1000}
          editable={!saving}
          accessibilityLabel="Edit catatan daftar"
        />
      </ScrollView>
    </Sheet>
  );
}

const useStyles = createThemedStyles(({ colors, type }) => StyleSheet.create({
  sheetScroll: {
    maxHeight: 420,
  },
  formError: {
    fontFamily: Fonts.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.danger,
    marginBottom: Space.md,
  },
  chipLabel: {
    ...type.caption,
    marginBottom: Space.xs,
  },
  chips: {
    gap: Space.xs,
    paddingBottom: Space.md,
  },
}));
